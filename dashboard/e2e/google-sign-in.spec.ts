import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { expect, test } from "@playwright/test"

test("links, signs in, and revokes a synthetic Google identity through REACH", async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  const provider = "https://accounts.google.com/o/oauth2/v2/auth?**"
  let cancel = true
  await page.route(provider, async route => {
    const authorize = new URL(route.request().url())
    const get = (name: string) => authorize.searchParams.get(name)!
    const callback = new URL(get("redirect_uri"))
    callback.searchParams.set("state", get("state"))
    if (cancel) callback.searchParams.set("error", "access_denied")
    else callback.searchParams.set("code", `${get("nonce")}.${get("code_challenge")}.valid`)
    await route.fulfill({ status: 302, headers: { location: callback.href } })
  })
  const capture = async (name: string) => {
    if (process.env.REACH_E2E_SOS_SCREENSHOTS !== "1") return
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `playwright-report/qa/google-${name}.png`, animations: "disabled" })
  }
  const google = page.getByRole("button", { name: "Continue with Google" })
  const me = "/api/v1/auth/me"
  const password = process.env.REACH_E2E_GOOGLE_PASSWORD!
  async function passwordSignIn() {
    await page.getByLabel("Username", { exact: true }).fill("synthetic-google-coordinator")
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter")
    await expect(page).toHaveURL(/\/coordinator$/)
  }
  async function logout() {
    await page.getByRole("button", { name: "Sign out", exact: true }).first().press("Enter")
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
  }

  await page.goto("/login")
  await expect(google).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await capture("sign-in-390")
  await google.press("Enter")
  await expect(page.getByRole("alert")).toContainText("Google sign-in was cancelled")
  expect((await page.request.get(me)).status()).toBe(401)
  await capture("cancelled-390")

  cancel = false
  await passwordSignIn()
  const original = await (await page.request.get(me)).json()
  const scopesPath = "/api/v1/verification/scopes"
  const initialScopes = await (await page.request.get(scopesPath)).json()
  expect(original.role).toBe("disaster_coordinator")
  expect(initialScopes.items).toHaveLength(1)
  await page.goto("/api/v1/auth/google/callback")
  const enrollment = page.getByRole("region", { name: "Google sign-in" })
  await expect(enrollment.getByRole("alert")).toContainText("Google linking did not finish")
  await enrollment.getByLabel("REACH password").fill(password)
  await enrollment.getByRole("button", { name: "Link Google account" }).press("Enter")
  await expect(enrollment.getByRole("status")).toContainText("Google account linked")
  await enrollment.scrollIntoViewIfNeeded()
  await capture("linked-390")

  await logout()
  await google.press("Enter")
  await expect(page).toHaveURL(/\/coordinator$/)
  expect(await (await page.request.get(me)).json()).toEqual(original)
  expect(await (await page.request.get(scopesPath)).json()).toEqual(initialScopes)
  await logout()
  expect((await page.request.get(me)).status()).toBe(401)
  await google.press("Enter")
  await expect(page).toHaveURL(/\/coordinator$/)

  await promisify(execFile)(process.env.REACH_E2E_PYTHON!, ["-m", "tests.google_provider_fixture", "revoke"], {
    cwd: fileURLToPath(new URL("../../backend/", import.meta.url)),
  })
  expect((await page.request.get(me)).status()).toBe(401)
  await page.goto("/login")
  await google.press("Enter")
  await expect(page.getByRole("alert")).toContainText("Google sign-in did not finish")
  await passwordSignIn()
})
