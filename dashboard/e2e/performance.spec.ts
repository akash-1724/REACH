import { randomUUID } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { performance } from "node:perf_hooks"
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from "@playwright/test"

const directory = "/coordinator/incidents"
const incidents = "/api/v1/incidents"
const login = "/api/v1/auth/login"
const categories = ["medical_assistance", "evacuation", "other"] as const
const users = 5
const caseCount = 100
const rounds = 3
const pageSize = 25
const deadlineMs = 2000
const renderTimeout = 5000
const statuses = [
  "Synthetic",
  "Delivery: Received",
  "Verification: Pending",
  "Assignment: Unassigned",
  "Rescue: Pending",
  "Case: Unknown",
]

type Credentials = { username: string; password: string }
type Fixture = {
  id: string
  description: string
  category: (typeof categories)[number]
}
const phases = [
  "filter",
  "combined",
  "status",
  "verification",
  "alerts",
] as const
type Phase = (typeof phases)[number]

// The live intake service derives scope and writes receipt, revision and history.
async function createCase(
  request: APIRequestContext,
  origin: string,
  index: number
): Promise<Fixture> {
  const category = categories[(index - 1) % categories.length]
  const description = `Synthetic benchmark incident ${index}`
  const response = await request.post("/api/v1/sos/synthetic/messages", {
    headers: { Origin: origin },
    data: {
      schema_version: 2,
      message_id: randomUUID(),
      report_id: randomUUID(),
      report_version: 1,
      created_at: new Date().toISOString(),
      payload: {
        description,
        categories: [category],
        people_count: index,
        location: { latitude: 0, longitude: 0, confirmed: true },
        metadata: {
          reporter_type: "individual",
          source: "Benchmark fixture",
          emergency_type: "Benchmark drill",
          locality: "Benchmark district",
        },
      },
    },
  })
  expect(response.status(), `Synthetic fixture ${index} must be accepted`).toBe(
    201
  )
  const { case_id: id } = (await response.json()) as { case_id: string }
  expect(id).toMatch(/^[\da-f-]{36}$/)
  return { id, category, description }
}

async function signIn(page: Page, account: Credentials) {
  await page.goto("/login")
  await page.getByLabel("Username", { exact: true }).fill(account.username)
  await page.getByLabel("Password", { exact: true }).fill(account.password)
  const response = page.waitForResponse(
    (res) => new URL(res.url()).pathname === login
  )
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  expect(
    (await response).status(),
    `Browser login for ${account.username}`
  ).toBe(204)
  const me = await page.request.get("/api/v1/auth/me", { timeout: 10000 })
  expect(me.status()).toBe(200)
  expect(await me.json()).toMatchObject({ username: account.username })
}

test("five coordinators filter 100 unresolved cases and open status details within 2s", async ({
  browser,
  playwright,
  baseURL,
}, testInfo) => {
  test.setTimeout(240000)
  const raw = process.env.REACH_E2E_BENCHMARK_USERS
  if (!baseURL || !raw)
    throw new Error("Run via tests.run_browser --performance")
  const accounts = JSON.parse(raw) as Credentials[]
  expect(accounts).toHaveLength(users + 1)
  expect(new Set(accounts.map(({ username }) => username)).size).toBe(users + 1)

  const options = { baseURL, viewport: { width: 1280, height: 720 } }
  const contexts: BrowserContext[] = []
  const unrelated = await playwright.request.newContext({
    baseURL,
    timeout: 10000,
  })
  const samples: {
    phase: Phase
    round: number
    user: number
    elapsedMs: number
  }[] = []
  try {
    for (let index = 0; index < users; index++)
      contexts.push(await browser.newContext(options))
    const pages = await Promise.all(
      contexts.map((context) => context.newPage())
    )
    for (const page of pages) page.setDefaultTimeout(10000)
    await Promise.all(pages.map((page, index) => signIn(page, accounts[index])))
    const writer = pages[0].request

    expect(
      (
        await unrelated.post(login, {
          headers: { Origin: baseURL },
          data: accounts[users],
        })
      ).status()
    ).toBe(204)
    const decoy = await createCase(unrelated, baseURL, 1)

    const fixtures: Fixture[] = []
    for (let index = 1; index < caseCount; index++) {
      fixtures.push(await createCase(writer, baseURL, index))
    }
    // The harness submitted the 100th case with an earlier service receipt.
    const [overdueId] = JSON.parse(process.env.REACH_E2E_REVIEW_IDS!)
    const source = await (await writer.get(`${incidents}/${overdueId}`)).json()
    fixtures.push({ id: overdueId, category: source.categories[0], description: source.current.payload.description })
    const headers = { Origin: baseURL }
    const scope_id = source.scope_id
    for (const command of [
      { kind: "policy", policy: { levels: [{name:"Training",followup_minutes:10,escalation_minutes:5}], stale_minutes:90 } },
      { kind: "urgency", case_id:overdueId, urgency:"Training" }
    ]) {
      const queue = await writer.post("/api/v1/priority/search",{headers,data:{scope_id}})
      const {version} = await queue.json()
      const data = {scope_id,version,action_id:randomUUID(),reason:"Benchmark drill",...command}
      if (command.kind === "policy") {
        expect((await writer.post("/api/v1/priority/preview",{headers,data})).ok()).toBeTruthy()
      }
      const result = await writer.post("/api/v1/verification/actions", {headers,data})
      expect(result.ok(),await result.text()).toBeTruthy()
    }
    expect(new Set(fixtures.map(({ id }) => id)).size).toBe(caseCount)
    expect((await writer.get(`${incidents}/${decoy.id}`)).status()).toBe(404)
    expect(
      (await unrelated.get(`${incidents}/${fixtures[0].id}`)).status()
    ).toBe(404)
    const workload = await writer.get(incidents, {
      params: { page_size: caseCount },
    })
    expect(workload.status()).toBe(200)
    const { total, items } = (await workload.json()) as {
      total: number
      items: { id: string }[]
    }
    expect(total).toBe(caseCount)
    expect(items.map(({ id }) => id).sort()).toEqual(
      fixtures.map(({ id }) => id).sort()
    )
    for (const item of items) {
      expect(item).toMatchObject({
        synthetic: true,
        delivery_status: "received",
        team_acceptance_status: "not_assigned",
        rescue_progress: "not_started",
      })
    }

    async function runPhase(
      phase: Phase,
      round: number,
      prepare: (page: Page, index: number) => () => Promise<void>
    ) {
      const operations = pages.map(prepare)
      // Each phase starts all five actions together and waits for all five to render.
      await Promise.all(
        operations.map(async (run, index) => {
          const started = performance.now()
          await run()
          const elapsedMs = performance.now() - started
          samples.push({ phase, round, user: index + 1, elapsedMs })
          expect
            .soft(elapsedMs, `${phase} round ${round}, user ${index + 1} (ms)`)
            .toBeLessThanOrEqual(deadlineMs)
        })
      )
    }

    for (let round = 1; round <= rounds; round++) {
      await Promise.all(
        pages.map(async (page) => {
          await page.goto(
            `${directory}?sort=people_count&direction=asc&delivery=received`
          )
          await expect(
            page.getByText("Page 1 · 100 results", { exact: true })
          ).toBeVisible()
        })
      )
      const cohorts = pages.map((_, index) =>
        fixtures.filter(
          ({ category }) =>
            category === categories[(round - 1 + index) % categories.length]
        )
      )
      await runPhase("filter", round, (page, index) => {
        const matches = cohorts[index]
        const category = matches[0].category
        const links = page
          .getByRole("region", { name: "Incident results" })
          .getByRole("link", { name: /^[\da-f-]{36}$/ })
        const count = page.getByText(`Page 1 · ${matches.length} results`, {
          exact: true,
        })
        return async () => {
          const expectedIds = matches.slice(0, pageSize).map(({ id }) => id)
          const filtered = page.waitForResponse(
            (res) =>
              new URL(res.url()).pathname === `${incidents}/search` &&
              res.request().method() === "POST" &&
              res.request().postDataJSON()?.category === category,
            { timeout: renderTimeout }
          )
          const select = page.getByRole("combobox", {
            name: "Category",
            exact: true,
          })
          await Promise.all([
            select.selectOption(category, { timeout: renderTimeout }),
            expect(count).toBeVisible({ timeout: renderTimeout }),
            expect(links).toHaveText(expectedIds, { timeout: renderTimeout }),
            filtered.then((res) => expect(res.status()).toBe(200)),
          ])
        }
      })
      await runPhase("combined", round, (page, index) => async () => {
        const matches = cohorts[index]
        const result = page.waitForResponse((res) => {
          if (new URL(res.url()).pathname !== `${incidents}/search`)
            return false
          const body = res.request().postDataJSON()
          return (
            body.verification === "pending" &&
            body.delivery === "received" &&
            body.category === matches[0].category
          )
        })
        await page
          .getByRole("combobox", { name: "Verification", exact: true })
          .selectOption("pending")
        const response = await result
        expect(response.status()).toBe(200)
        expect((await response.json()).total).toBe(matches.length)
        const region = page.getByRole("region", { name: "Incident results" })
        await expect(
          region.getByRole("link", { name: /^[\da-f-]{36}$/ })
        ).toHaveText(matches.slice(0, pageSize).map((item) => item.id))
        await expect(region.locator('[data-label="Verification"]')).toHaveText(
          Array(pageSize).fill("Pending")
        )
      })
      await runPhase("status", round, (page, index) => {
        const { id, description } = cohorts[index][(round - 1) * users + index]
        const link = page.getByRole("link", { name: id, exact: true })
        let renderedDetail = page
          .locator("section")
          .filter({
            has: page.getByRole("heading", {
              name: "Incident details",
              exact: true,
            }),
          })
          .filter({ has: page.getByText(`Case ${id} · v1`, { exact: true }) })
          .filter({
            has: page.getByText(`Description: ${description}`, { exact: true }),
          })
        for (const status of statuses) {
          renderedDetail = renderedDetail.filter({
            has: page.locator("[data-slot=status-pill]").filter({
              has: page.getByText(status, { exact: true }),
              visible: true,
            }),
          })
        }
        return async () => {
          const detail = page.waitForResponse(
            (res) =>
              new URL(res.url()).pathname === `${incidents}/${id}` &&
              res.request().method() === "GET",
            { timeout: renderTimeout }
          )
          await Promise.all([
            link.click({ timeout: renderTimeout }),
            expect(renderedDetail).toBeVisible({ timeout: renderTimeout }),
            detail.then((res) => expect(res.status()).toBe(200)),
          ])
        }
      })
      for (const phase of ["verification", "alerts"] as const) {
        await runPhase(phase, round, (page) => async () => {
          const endpoint =
            phase === "verification" ? "verification" : "priority"
          const search = page.waitForResponse(
            (res) =>
              new URL(res.url()).pathname === `/api/v1/${endpoint}/search`
          )
          await page
            .getByRole("navigation", { name: "Dashboard navigation" })
            .getByRole("link", {
              name:
                phase === "verification" ? "Verification" : "Priority & Alerts",
              exact: true,
            })
            .click()
          const response = await search
          expect(response.status()).toBe(200)
          const data = (await response.json()) as {
            total: number
            items: Fixture[]
          }
          expect(data.total).toBe(caseCount)
          expect(data.items.length).toBeGreaterThan(0)
          if (phase === "alerts") {
            expect(data.items[0]).toMatchObject({id:overdueId,escalated:true,urgency:"Training"})
            const first = page.getByRole("button",{name:`Open case ${overdueId}`})
            await expect(first).toContainText("Overdue")
            await expect(first).toContainText("Escalation review")
          }
          for (const item of data.items) {
            expect(fixtures.find((f) => f.id === item.id)?.description).toBe(
              item.description
            )
          }
          const rows = page.locator('main button[aria-label^="Open case "]')
          await expect(rows).toHaveCount(data.items.length)
          const displayed = await rows.evaluateAll(nodes => nodes.map(node=>({
            id:node.getAttribute("aria-label")?.slice("Open case ".length),
            text:node.textContent
          })))
          expect(displayed).toEqual(data.items.map(item=>({
            id:item.id,text:expect.stringContaining(item.description)
          })))
        })
      }
    }
    expect(samples).toHaveLength(users * rounds * phases.length)
  } finally {
    for (const phase of phases) {
      const times = samples
        .filter((sample) => sample.phase === phase)
        .map(({ elapsedMs }) => elapsedMs)
        .sort((a, b) => a - b)
      if (times.length)
        console.log(
          `${phase}: n=${times.length}, min=${times[0].toFixed(1)} ms, ` +
            `median=${times[Math.floor(times.length / 2)].toFixed(1)} ms, max=${times.at(-1)!.toFixed(1)} ms`
        )
    }
    await Promise.all([
      unrelated.dispose(),
      ...contexts.map((context) => context.close()),
    ])
    const report = testInfo.outputPath("incident-performance.json")
    await writeFile(
      report,
      JSON.stringify(
        {
          deadlineMs,
          users,
          caseCount,
          rounds,
          viewport: options.viewport,
          chromium: browser.version(),
          samples,
        },
        null,
        2
      )
    )
    console.log(`Per-interaction data: ${report}`)
  }
})
