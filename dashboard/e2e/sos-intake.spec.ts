import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"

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

test("synthetic SOS reaches the live directory, with scoped reads and conflict history", async ({ page, playwright, request, baseURL }, testInfo) => {
  if (!baseURL) throw new Error("Loopback origin missing")
  const headers = { Origin: baseURL }
  const description = `Synthetic request ${randomUUID().slice(0, 8)}`
  const other = await playwright.request.newContext({ baseURL })
  const admin = await playwright.request.newContext({ baseURL })
  try {
    expect((await request.get(cases)).status()).toBe(401)
    expect((await admin.post(auth, { headers, data: { username: "synthetic-admin", password: password("REACH_E2E_ADMIN_PASSWORD") } })).status()).toBe(204)
    expect((await admin.get(cases)).status()).toBe(403)
    await page.goto("/login")
    await page.getByLabel("Username", { exact: true }).fill("synthetic-coordinator")
    await page.getByLabel("Password", { exact: true }).fill(password("REACH_E2E_COORDINATOR_PASSWORD"))
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await page.getByRole("link", { name: "Incidents", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Incidents", exact: true })).toBeVisible()
    const syntheticLink = page.getByRole("link", { name: "Synthetic SOS", exact: true })
    await expect(syntheticLink).toBeVisible()
    if (process.env.REACH_E2E_SOS_SCREENSHOTS === "1") await page.screenshot({ path: testInfo.outputPath("directory-before.png"), fullPage: true })
    await syntheticLink.click()
    await page.getByLabel("Distress description", { exact: true }).fill(description)
    await page.getByLabel("People count", { exact: true }).fill("2")
    await page.getByLabel("Latitude", { exact: true }).fill("9.97")
    await page.getByLabel("Longitude", { exact: true }).fill("76.28")
    await page.getByLabel("Medical assistance", { exact: true }).check()
    await page.getByLabel("Confirm location", { exact: true }).check()
    if (process.env.REACH_E2E_SOS_SCREENSHOTS === "1") await page.screenshot({ path: testInfo.outputPath("synthetic-intake.png"), fullPage: true })
    const response = page.waitForResponse((res) => new URL(res.url()).pathname === intake && res.request().method() === "POST")
    await page.getByRole("button", { name: "Submit synthetic SOS", exact: true }).click()
    const accepted = await response
    expect(accepted.status()).toBe(201)
    const original = accepted.request().postDataJSON() as Envelope
    const receipt = await accepted.json() as Receipt
    expect(receipt).toMatchObject({ message_id: original.message_id, report_id: original.report_id, case_version: 1 })
    await expect(page.getByRole("heading", { name: "Receipt confirmed" })).toBeVisible()
    const path = `${cases}/${receipt.case_id}`
    const listing = await page.request.get(cases, { params: { search: receipt.case_id, category: "medical_assistance" } })
    expect(await listing.json()).toMatchObject({ total: 1, items: [{ id: receipt.case_id, synthetic: true }] })
    expect((await other.post(auth, { headers, data: { username: "synthetic-coordinator-other", password: password("REACH_E2E_OTHER_COORDINATOR_PASSWORD") } })).status()).toBe(204)
    expect(await (await other.get(cases, { params: { search: receipt.case_id } })).json()).toMatchObject({ total: 0, items: [] })
    expect((await other.get(path)).status()).toBe(404)

    const edit = { ...original, message_id: randomUUID(), report_version: 2, expected_case_version: receipt.case_version,
      payload: { ...original.payload, description: "Updated synthetic need" } }
    expect((await page.request.post(intake, { headers, data: edit })).status()).toBe(201)
    const stale = { ...edit, message_id: randomUUID(), payload: { ...edit.payload, description: "Stale synthetic need" } }
    expect((await page.request.post(intake, { headers, data: stale })).status()).toBe(409)
    const current = await page.request.get(path)
    expect(await current.json()).toMatchObject({ id: receipt.case_id, delivery_status: "received", team_acceptance_status: "not_assigned", rescue_progress: "not_started",
      original: { payload: { description } }, current: { payload: { description: "Updated synthetic need" } },
      history: expect.arrayContaining([expect.objectContaining({ reason: expect.any(String) })]) })
    await page.goto(`/dashboard/incidents/${receipt.case_id}`)
    await expect(page.getByText("Description: Updated synthetic need", { exact: true })).toBeVisible()
    await expect(page.getByText("Description: Stale synthetic need", { exact: true })).toHaveCount(0)
    if (process.env.REACH_E2E_SOS_SCREENSHOTS === "1") await page.screenshot({ path: testInfo.outputPath("case-after.png"), fullPage: true })
  } finally {
    await other.dispose()
    await admin.dispose()
  }
})
