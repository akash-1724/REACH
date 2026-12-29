import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { checkNestedHeader } from "./narrow-header"

async function capture(page: Page, name: string) {
  if (process.env.REACH_E2E_SOS_SCREENSHOTS !== "1") return
  const original = page.viewportSize()!
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 1024, 360]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 800 })
    for (const theme of ["light", "dark"]) {
      await page.evaluate((mode) => document.documentElement.classList.toggle("dark", mode === "dark"), theme)
      await page.mouse.move(0, 0)
      await page.evaluate(() => window.scrollTo(0, 0))
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.screenshot({
        path: `playwright-report/qa/${name}-${width}-${theme}.png`,
        animations: "disabled",
        fullPage: true,
      })
    }
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"))
  await page.setViewportSize(original)
}

const cases = "/api/v1/incidents"
const intake = "/api/v1/sos/synthetic/messages"
const auth = "/api/v1/auth/login"

function password(key: string): string {
  const value = process.env[key]
  if (!value) throw new Error(`Missing synthetic fixture: ${key}`)
  return value
}

interface Envelope {
  message_id: string
  report_id: string
  report_version: number
  expected_case_version?: number | null
  payload: { description: string }
}

interface Receipt {
  case_id: string
  case_version: number
  message_id: string
  report_id: string
}

test("synthetic SOS reaches the live directory, with scoped reads and conflict history", async ({
  page,
  playwright,
  request,
  baseURL,
}) => {
  test.setTimeout(90000)
  page.setDefaultTimeout(8000)
  if (!baseURL) throw new Error("Loopback origin missing")
  const headers = { Origin: baseURL }
  const description = `Synthetic request ${randomUUID().slice(0, 8)}`
  const other = await playwright.request.newContext({ baseURL })
  const admin = await playwright.request.newContext({ baseURL })
  try {
    expect((await request.get(cases)).status()).toBe(401)
    expect(
      (
        await admin.post(auth, {
          headers,
          data: { username: "synthetic-admin", password: password("REACH_E2E_ADMIN_PASSWORD") },
        })
      ).status()
    ).toBe(204)
    expect((await admin.get(cases)).status()).toBe(403)
    await page.goto("/login")
    await page.getByLabel("Username", { exact: true }).fill("synthetic-coordinator")
    await page.getByLabel("Password", { exact: true }).fill(password("REACH_E2E_COORDINATOR_PASSWORD"))
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await page.getByRole("link", { name: "SOS & Incidents", exact: true }).click()
    await expect(page.getByRole("heading", { name: "SOS & Incident Management", exact: true })).toBeVisible()
    const syntheticLink = page.getByRole("link", { name: /Add incident.*Synthetic/i })
    await expect(syntheticLink).toBeVisible()
    await capture(page, "directory")
    await syntheticLink.click()
    await page.getByLabel("Reporter type").selectOption("individual")
    await checkNestedHeader(page)
    await page.getByLabel("Reported source").fill("Training call")
    await page.getByLabel("Emergency type").fill("Evacuation")
    await page.getByLabel("Locality").fill("Training zone")
    await page.getByLabel("Distress description", { exact: true }).fill(description)
    expect(
      await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })))
    ).toBe(true)
    const stay = page.waitForEvent("dialog").then((dialog) => dialog.dismiss())
    await Promise.all([stay, page.evaluate(() => history.back())])
    await expect(page).toHaveURL(/incidents\/synthetic$/)
    for (const leave of [
      () => page.getByRole("button", { name: "Sign out", exact: true }).click(),
      () => page.getByRole("link", { name: "Back to SOS & Incidents" }).click(),
      () => page.getByRole("button", { name: "Cancel", exact: true }).click(),
    ]) {
      const prompt = page.waitForEvent("dialog").then((dialog) => dialog.dismiss())
      await Promise.all([leave(), prompt])
      await expect(page.getByLabel("Distress description")).toHaveValue(description)
    }
    await page.getByLabel("People count", { exact: true }).fill("2")
    await page.getByLabel("Latitude", { exact: true }).fill("9.97")
    await page.getByLabel("Longitude", { exact: true }).fill("76.28")
    await page.getByLabel("Medical assistance", { exact: true }).check()
    await page.getByLabel("Confirm location", { exact: true }).check()
    await page.getByRole("button", { name: /Review report/i }).click()
    await expect(page.getByRole("button", { name: /Submit/i })).toBeVisible()
    await capture(page, "review")
    const response = page.waitForResponse(
      (res) => new URL(res.url()).pathname === intake && res.request().method() === "POST"
    )
    await page.getByRole("button", { name: /Submit/i }).click()
    const accepted = await response
    expect(accepted.status()).toBe(201)
    const original = accepted.request().postDataJSON() as Envelope
    const receipt = (await accepted.json()) as Receipt
    expect(receipt).toMatchObject({
      message_id: original.message_id,
      report_id: original.report_id,
      case_version: 1,
    })
    const replay = await page.request.post(intake, { headers, data: original })
    expect(replay.status()).toBe(200)
    expect(await replay.json()).toEqual(receipt)
    await expect(page.getByRole("heading", { name: "Receipt confirmed" })).toBeVisible()
    const path = `${cases}/${receipt.case_id}`
    const listing = await page.request.get(cases, {
      params: { search: receipt.case_id, category: "medical_assistance" },
    })
    expect(await listing.json()).toMatchObject({
      total: 1,
      items: [{ id: receipt.case_id, synthetic: true }],
    })
    expect(
      (
        await other.post(auth, {
          headers,
          data: {
            username: "synthetic-coordinator-other",
            password: password("REACH_E2E_OTHER_COORDINATOR_PASSWORD"),
          },
        })
      ).status()
    ).toBe(204)
    expect(await (await other.get(cases, { params: { search: receipt.case_id } })).json()).toMatchObject({
      total: 0,
      items: [],
    })
    expect((await other.get(path)).status()).toBe(404)

    await page.getByRole("link", { name: "SOS & Incidents", exact: true }).click()
    const search = page.getByLabel("Search incidents")
    await search.fill("Training zone")
    await page.getByRole("combobox", { name: "Category" }).selectOption("medical_assistance")
    await expect(page.getByText(receipt.case_id, { exact: true })).toBeVisible()
    await expect(page).not.toHaveURL(/Training/)
    const selected = page.getByRole("checkbox", { name: `Select ${receipt.case_id}` })
    await selected.check()
    await selected.focus()
    const viewport = page.viewportSize()!
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 360, 390, 640, 680, 768, 820, 1023, 1024, 1100, 1279, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 })
      const clipped = await page.locator("main select").evaluateAll((controls) => {
        const ctx = document.createElement("canvas").getContext("2d")!
        return controls
          .filter((el) => {
            const style = getComputedStyle(el)
            ctx.font = style.font
            return (
              ctx.measureText((el as HTMLSelectElement).selectedOptions[0].text).width +
                parseFloat(style.paddingLeft) +
                24 >
              el.clientWidth
            )
          })
          .map((el) => el.parentElement?.firstChild?.textContent)
      })
      expect(clipped, `Selected controls at ${width}px`).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      const region = page.getByRole("region", { name: "Incident results" })
      expect(
        await region.evaluate((el) => {
          const id = el.querySelector("tbody td")!
          const left = id.getBoundingClientRect().left
          el.scrollLeft = el.scrollWidth
          const stays = Math.abs(id.getBoundingClientRect().left - left) < 1
          const overflow = el.scrollWidth > el.clientWidth
          el.scrollLeft = 0
          return stays && (innerWidth >= 768 || !overflow)
        }),
        `Incident ID remains visible at ${width}px`
      ).toBe(true)
    }
    await page.setViewportSize(viewport)
    await capture(page, "selected")
    for (const goBack of [
      () => page.goBack(),
      () => page.getByRole("link", { name: "Back to SOS & Incidents" }).click(),
      () => page.getByRole("link", { name: "SOS & Incidents", exact: true }).click(),
    ]) {
      await page.getByRole("link", { name: receipt.case_id }).click()
      await expect(page.getByText("Original report", { exact: true })).toBeVisible()
      await goBack()
      await expect(selected).toBeChecked()
      await expect(search).toHaveValue("Training zone")
      await expect(page.getByRole("combobox", { name: "Category" })).toHaveValue("medical_assistance")
    }
    await page.getByRole("link", { name: receipt.case_id }).click()
    await page.getByRole("button", { name: "Correct report" }).click()
    await page.getByLabel("Distress description").fill("Updated synthetic need")
    await page.getByLabel(/reason/i).fill("Clarified by reporter")
    await page.getByLabel("Confirm location", { exact: true }).check()
    await page.getByRole("button", { name: /Review/i }).click()
    const corrected = page.waitForResponse((res) => new URL(res.url()).pathname === intake)
    let corrections = 0
    page.on("request", (req) => {
      if (new URL(req.url()).pathname === intake && req.method() === "POST") corrections++
    })
    await page.route(`**${path}`, (route) => route.fulfill({ status: 503 }), { times: 1 })
    await page.getByRole("button", { name: /Submit|Confirm correction/i }).click()
    const correctedResponse = await corrected
    expect(correctedResponse.status()).toBe(201)
    await expect(page.getByRole("heading", { name: "Receipt confirmed" })).toBeVisible()
    await expect(page.getByText(/Correction saved/)).toBeVisible()
    await expect(page.getByLabel("Synthetic receipt")).toContainText(receipt.case_id)
    await page.getByRole("button", { name: "Retry loading incident" }).click()
    await page.getByRole("button", { name: "View incident" }).click()
    expect(corrections).toBe(1)
    await expect(page.getByText("Description: Updated synthetic need")).toBeVisible()
    const edit = correctedResponse.request().postDataJSON() as Envelope
    expect(edit).toMatchObject({ report_id: original.report_id, report_version: 2, expected_case_version: 1 })
    const stale = {
      ...edit,
      message_id: randomUUID(),
      payload: { ...edit.payload, description: "Stale synthetic need" },
    }
    expect((await page.request.post(intake, { headers, data: stale })).status()).toBe(409)
    const current = await page.request.get(path)
    expect(await current.json()).toMatchObject({
      id: receipt.case_id,
      delivery_status: "received",
      team_acceptance_status: "not_assigned",
      rescue_progress: "not_started",
      original: { payload: { description } },
      current: { payload: { description: "Updated synthetic need" } },
      history: expect.arrayContaining([expect.objectContaining({ reason: expect.any(String) })]),
    })
    await page.goto(`/dashboard/incidents/${receipt.case_id}`)
    await expect(page).toHaveURL(`${baseURL}/coordinator/incidents/${receipt.case_id}`)
    await expect(page.getByText("Description: Updated synthetic need", { exact: true })).toBeVisible()
    await expect(page.getByText("Description: Stale synthetic need", { exact: true })).toHaveCount(0)
    await checkNestedHeader(page)
    for (const label of [
      "Delivery: Received",
      "Verification: Pending",
      "Assignment: Unassigned",
      "Rescue: Pending",
      "Case: Unknown",
      "Synthetic",
    ]) {
      await expect(page.locator("[data-slot=status-pill]").filter({ hasText: label })).toBeVisible()
    }
    await capture(page, "detail")
    await page.getByRole("tab", { name: "History" }).click()
    await expect(page.getByText("Reason: Clarified by reporter")).toBeVisible()
    await expect(page.getByText("Conflict", { exact: true })).toBeVisible()
    await expect(page.getByText(stale.message_id, { exact: true })).toBeVisible()
    await expect(page.getByText("Stale synthetic need")).toHaveCount(0)
  } finally {
    await other.dispose()
    await admin.dispose()
  }
})
