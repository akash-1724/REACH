import { expect, test } from "@playwright/test"

test("real sign-in, refresh, permissions, and revoked session", async ({ page, context, request }) => {
  await page.goto("/dashboard/deep-link")
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
  await expect(page.getByText("Signed-in account")).toHaveCount(0)
  expect((await page.request.get("/api/v1/account/admin-check")).status()).toBe(401)

  await page.getByLabel("Username").fill("synthetic-volunteer")
  await page.getByLabel("Password", { exact: true }).fill("synthetic invalid password")
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByRole("alert")).toHaveText("The username or password is incorrect.")

  const password = process.env.REACH_E2E_VOLUNTEER_PASSWORD
  if (!password) throw new Error("Synthetic account not configured")
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByText("synthetic-volunteer", { exact: true })).toBeVisible()
  await expect(page.getByText("View your account")).toBeVisible()
  await expect(page.getByText("Administrator access check")).toHaveCount(0)
  expect((await page.request.get("/api/v1/account/admin-check")).status()).toBe(403)

  await page.reload()
  await expect(page.getByText("synthetic-volunteer", { exact: true })).toBeVisible()
  const old = (await context.cookies()).find((cookie) => cookie.name === "reach_session_dev")
  if (!old?.httpOnly) throw new Error("Expected a loopback HttpOnly session cookie")
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/login$/)
  const revoked = await request.get("/api/v1/auth/me", { headers: { Cookie: `${old.name}=${old.value}` } })
  expect(revoked.status()).toBe(401)
})

test("unreachable API is fail-closed and retry resumes a real session check", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) => route.abort("connectionrefused"))
  await page.goto("/dashboard")
  await expect(page.getByRole("heading", { name: "REACH sign-in unavailable" })).toBeVisible()
  await expect(page.getByText("Signed-in account")).toHaveCount(0)
  await page.unroute("**/api/v1/auth/me")
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
})
