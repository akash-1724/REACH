import { expect, test, type Page } from "@playwright/test"
import { reviewLayout } from "./review-layout"

const actionPath = "/api/v1/verification/actions"
const cases = "/api/v1/incidents"

async function confirm(page: Page, reason: string, policy = false) {
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel(/Reason|Clarification question/i).fill(reason)
  await dialog
    .getByRole("button", {
      name: policy ? "Preview policy impact" : "Review action",
    })
    .click()
  const result = page.waitForResponse(
    (res) => new URL(res.url()).pathname === actionPath
  )
  await dialog.getByRole("button", { name: "Confirm action" }).click()
  const response = await result
  expect(response.ok(), await response.text()).toBeTruthy()
  await expect(dialog).toBeHidden()
  return response.json()
}

test("review evidence, reverse an association, and follow up an escalated case", async ({
  page,
}) => {
  test.setTimeout(180000)
  page.setDefaultTimeout(10000)
  const [first, second, third] = JSON.parse(
    process.env.REACH_E2E_REVIEW_IDS!
  ) as string[]
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const detail = async (id: string) => {
    const result = await page.request.get(`${cases}/${id}`)
    expect(result.status()).toBe(200)
    return result.json()
  }
  await page.goto("/login")
  await page.getByLabel("Username", { exact: true }).fill("synthetic-reviewer")
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.REACH_E2E_REVIEWER_PASSWORD!)
  await button("Sign in").click()
  await page
    .getByRole("link", { name: "Verification", exact: true })
    .press("Enter")
  await expect(page.getByRole("group", { name: "Page context" })).toHaveText(
    "Verification"
  )
  await button(`Open case ${first}`).press("Enter")
  await expect(
    page.getByRole("heading", { name: "Report evidence" })
  ).toBeVisible()
  await button("Defer verification").press("Enter")
  await button("Review action").press("Enter")
  await expect(button("Confirm action")).toHaveCount(0)
  await button("Cancel").click()
  await expect(button("Defer verification")).toBeFocused()
  await button("Request clarification").click()
  const question = page.getByLabel("Clarification question")
  const draft = "Private training question about the entrance"
  await question.fill(draft)
  const here = page.url()
  const prompt = page.waitForEvent("dialog").then(async (message) => {
    expect(message.type()).toBe("confirm")
    await message.dismiss()
  })
  await Promise.all([prompt, page.evaluate(() => history.back())])
  await expect(page).toHaveURL(here)
  await expect(question).toHaveValue(draft)
  expect(decodeURIComponent(page.url())).not.toContain(draft)
  expect(
    await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  ).not.toContain(draft)
  await confirm(page, "Is the east entrance accessible on foot?")
  await button("Confirm reported needs").click()
  await confirm(page, "Second call confirms evacuation")
  expect((await detail(first)).verified_needs).toEqual(["evacuation"])
  const compare = async () => {
    await page.getByLabel("Comparison case ID").fill(second)
    await button("Compare cases").click()
  }
  await compare()
  await expect(button("Flag possible duplicate")).toBeVisible()
  await reviewLayout(page, "comparison")
  await button("Flag possible duplicate").click()
  await confirm(page, "Both households report the same road closure")
  if (!(await button("Link cases").isVisible())) await compare()
  await button("Link cases").click()
  await page.getByLabel("Shared case anchor").selectOption(first)
  await confirm(
    page,
    "Both households confirmed the same flood at the east gate"
  )
  expect((await detail(second)).coordination.anchor_id).toBe(first)
  await page.goto("/coordinator/incidents")
  await expect(page.getByText("Page 1 · 2 results")).toBeVisible()
  await expect(
    page.getByText(/2 distinct cases across 3 matching reports/)
  ).toBeVisible()
  await page.getByLabel("Search incidents").fill(first)
  await page.getByRole("link", { name: first, exact: true }).click()
  await page.getByRole("link", { name: "Review information" }).click()
  await expect(
    page.getByRole("heading", { name: "Report evidence" })
  ).toBeVisible()
  if (!(await button("Reverse link").isVisible())) await compare()
  await button("Reverse link").click()
  await confirm(page, "Updated access survey distinguishes the two entrances")
  expect((await detail(second)).coordination.anchor_id).toBe(second)
  await page
    .getByRole("link", { name: "Priority & Alerts", exact: true })
    .click()
  await expect(
    page.getByRole("heading", { name: "Priority & Alerts" })
  ).toBeVisible()
  await button("Edit policy").click()
  await page.getByLabel("Stale interval (minutes)").fill("60")
  await page.getByLabel("Level name 1").fill("Routine")
  await page.getByLabel("Follow-up minutes 1").fill("10")
  await page.getByLabel("Escalation minutes 1").fill("5")
  const policy = await confirm(page, "Training intervals for this exercise", true)
  const setUrgency = async (id: string) => {
    await button(`Open case ${id}`).click()
    await button("Confirm urgency").click()
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .selectOption({ label: "Routine" })
    await confirm(page, "Confirmed by the coordinator during the drill")
  }
  await setUrgency(first)
  await expect
    .poll(async () => (await detail(first)).coordination.escalated, {
      timeout: 45000,
    })
    .toBe(true)
  await button("Refresh queue").click()
  await button(`Open case ${first}`).click()
  await expect(button("Acknowledge alert")).toBeVisible()
  await expect(page.getByText(policy.action_id, {exact:true}).first()).toBeVisible()
  await reviewLayout(page, "priority")
  const before = (await detail(first)).coordination
  await button("Acknowledge alert").click()
  await confirm(page, "Review accepted; callback still due")
  expect((await detail(first)).coordination).toMatchObject({
    alert_id: before.alert_id,
    acknowledged: true,
    escalated: true,
    urgency: "Routine",
  })
  await page.goto("/coordinator/incidents?urgency=Routine")
  await button("Overdue 1").click()
  await expect(
    page.getByText("Page 1 · 1 result", { exact: true })
  ).toBeVisible()
  await page.getByRole("link", { name: first, exact: true }).click()
  await page.getByRole("tab", { name: "History" }).click()
  await expect(
    page.getByText("Review accepted; callback still due", { exact: true })
  ).toBeVisible()
  await page
    .locator("main")
    .getByRole("link", { name: "Priority & alerts", exact: true })
    .click()
  await button("Record follow-up").click()
  await confirm(page, "Callback completed; next check scheduled")
  const after = await detail(first)
  expect(after.coordination).toMatchObject({
    alert_id: null,
    waiting_since: before.waiting_since,
    urgency: "Routine",
  })
  expect(Date.parse(after.coordination.due_at)).toBeGreaterThan(
    Date.parse(before.due_at)
  )
  expect(after).toMatchObject({
    rescue_progress: "not_started",
    delivery_status: "received",
    team_acceptance_status: "not_assigned",
  })
  await page.goto("/coordinator/alerts")
  await setUrgency(third)
  await button("Move queue position").click()
  await page.getByRole("dialog").getByRole("spinbutton").fill("1")
  await confirm(page, "Access team is available at the north entrance")
  expect((await detail(third)).coordination).toMatchObject({
    rank: 2,
    effective_rank: 1,
  })
  await button("Withdraw override").click()
  await confirm(page, "Return to calculated order")
  expect((await detail(third)).coordination.effective_rank).toBe(2)
  await button("Move queue position").click()
  await page.getByRole("dialog").getByRole("spinbutton").fill("1")
  await confirm(page,"Short access window")
  await button("Edit policy").click()
  await page.getByLabel("Follow-up minutes 1").fill("15")
  await confirm(page,"Updated exercise follow-up interval",true)
  expect((await detail(third)).coordination).toMatchObject({override_position:null,effective_rank:2})
})

test("a live session ending during a comparison clears evidence and private drafts",async({page,baseURL})=>{
  const [first,second]=JSON.parse(process.env.REACH_E2E_REVIEW_IDS!) as string[]
  await page.goto("/login")
  await page.getByLabel("Username",{exact:true}).fill("synthetic-reviewer")
  await page.getByLabel("Password",{exact:true}).fill(process.env.REACH_E2E_REVIEWER_PASSWORD!)
  await page.getByRole("button",{name:"Sign in",exact:true}).click()
  await page.getByRole("link",{name:"Verification",exact:true}).click()
  await page.getByRole("button",{name:/Account menu/}).press("Enter")
  await page.getByRole("menuitemradio",{name:"Dark"}).press("Enter")
  await page.reload()
  await expect(page.locator("html")).toHaveClass("dark")
  await page.getByRole("button",{name:`Open case ${first}`}).click()
  await page.getByLabel("Comparison case ID").fill(second)
  await page.getByRole("button",{name:"Compare cases"}).click()
  await page.getByRole("button",{name:"Keep cases separate"}).click()
  const reason="These training calls identify separate locations"
  await page.getByRole("dialog").getByLabel(/Reason/).fill(reason)
  await page.getByRole("button",{name:"Review action"}).click()
  expect((await page.request.post("/api/v1/auth/logout",{headers:{Origin:baseURL!}})).status()).toBe(204)
  await page.getByRole("button",{name:"Confirm action"}).click()
  await expect(page.getByRole("heading",{name:"Sign in"})).toBeVisible()
  await expect(page.locator("body")).not.toContainText(first)
  await expect(page.locator("body")).not.toContainText(second)
  await expect(page.locator("body")).not.toContainText(reason)
})

test("stale confirmation compares the live winning decision before renewed review",async({page,baseURL})=>{
  const [,,id]=JSON.parse(process.env.REACH_E2E_REVIEW_IDS!) as string[]
  await page.goto("/login")
  await page.getByLabel("Username",{exact:true}).fill("synthetic-reviewer")
  await page.getByLabel("Password",{exact:true}).fill(process.env.REACH_E2E_REVIEWER_PASSWORD!)
  await page.getByRole("button",{name:"Sign in",exact:true}).click()
  await page.getByRole("link",{name:"Verification",exact:true}).click()
  await page.getByRole("button",{name:`Open case ${id}`}).click()
  await page.getByRole("button",{name:"Correct verified needs"}).click()
  const dialog=page.getByRole("dialog")
  await dialog.getByLabel(/Verified needs/).fill("")
  const reason="Confirmed clear after a second callback"
  await dialog.getByLabel("Reason").fill(reason)
  await dialog.getByRole("button",{name:"Review action"}).click()
  const headers={Origin:baseURL!}
  const {scope_id}=await (await page.request.get(`${cases}/${id}`)).json()
  const {version}=await (await page.request.post("/api/v1/verification/search",{headers,data:{scope_id}})).json()
  const winner="Training call still requires evacuation"
  const result=await page.request.post(actionPath,{headers,data:{
    scope_id,version,case_id:id,action_id:crypto.randomUUID(),kind:"confirm",reason:winner,
  }})
  expect(result.ok()).toBe(true)
  const stale=page.waitForResponse(res=>new URL(res.url()).pathname===actionPath)
  await dialog.getByRole("button",{name:"Confirm action"}).click()
  const rejected=await stale
  expect(rejected.status()).toBe(409)
  await expect(dialog).toContainText(reason)
  await expect(dialog).toContainText(winner)
  await dialog.getByRole("button",{name:"Review latest evidence"}).click()
  const receipt=await confirm(page,reason)
  expect(receipt.action_id).not.toBe(rejected.request().postDataJSON().action_id)
  const updated=await (await page.request.get(`${cases}/${id}`)).json()
  expect(updated.coordination.verified_needs).toEqual([])
  expect(updated.current.payload.categories).toEqual(["evacuation"])
})

test("recover a lost verification response without duplicating the decision", async ({
  page,
}) => {
  const [, id] = JSON.parse(process.env.REACH_E2E_REVIEW_IDS!) as string[]
  await page.goto("/login")
  await page.getByLabel("Username", { exact: true }).fill("synthetic-reviewer")
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.REACH_E2E_REVIEWER_PASSWORD!)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.getByRole("link", { name: "Verification", exact: true }).click()
  await page.getByRole("button", { name: `Open case ${id}` }).click()
  await page.getByRole("button", { name: "Defer verification" }).click()
  const reason = "Review deferred pending another training call"
  await page
    .getByRole("dialog")
    .getByLabel(/Reason/)
    .fill(reason)
  await page.getByRole("button", { name: "Review action" }).click()
  const writes: string[] = []
  await page.route(`**${actionPath}`, async (route) => {
    writes.push(route.request().postData()!)
    const response = await route.fetch()
    expect(response.ok()).toBeTruthy()
    if (writes.length === 1) await route.abort("connectionreset")
    else await route.fulfill({ response })
  })
  await page.getByRole("button", { name: "Confirm action" }).click()
  const retry = page.getByRole("button", { name: "Retry exact action" })
  await expect(retry).toBeVisible()
  const replay = page.waitForResponse(
    (res) => new URL(res.url()).pathname === actionPath
  )
  await retry.click()
  expect((await replay).ok()).toBeTruthy()
  expect(writes).toHaveLength(2)
  expect(writes[0]).toBe(writes[1])
  const detail = await (await page.request.get(`${cases}/${id}`)).json()
  expect(
    detail.coordination.history.filter(
      (event: { reason: string }) => event.reason === reason
    )
  ).toHaveLength(1)
})
