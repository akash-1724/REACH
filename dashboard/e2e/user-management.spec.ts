import { randomUUID } from "node:crypto"
import { checkNestedHeader } from "./narrow-header"
import { expect, test } from "@playwright/test"

const api = "/api/v1"
const users = `${api}/admin/users`
const auth = `${api}/auth`
const profile = `${api}/account/profile`
const adminPassword = process.env.REACH_E2E_ADMIN_PASSWORD
if (!adminPassword) throw new Error("Synthetic administrator not configured")

interface Account {
  id: string
  username: string
  display_name: string | null
  role: string
  active: boolean
  created_at: string
  updated_at: string
  version: number
}

test("administrator confirms an account status change", async ({ page }) => {
  const username = `e2e-confirm-${randomUUID().slice(0, 12)}`
  await page.goto("/dashboard/users")
  await page.getByLabel("Username").fill("synthetic-admin")
  await page.getByLabel("Password", { exact: true }).fill(adminPassword)
  await page.getByRole("button", { name: "Sign in" }).click()
  await page.getByRole("link", { name: "User Management", exact: true }).click()
  await page.getByRole("button", { name: "Create account" }).click()
  await checkNestedHeader(page)
  await page.getByLabel("Username", { exact: true }).fill(username)
  await page.getByLabel("Display name", { exact: true }).fill("Confirmation target")
  await page.getByLabel("Password", { exact: true }).fill(`initial-${randomUUID()}`)
  const createResponse = page.waitForResponse((response) => new URL(response.url()).pathname === users && response.request().method() === "POST")
  await page.getByRole("button", { name: "Create account" }).click()
  const created = await createResponse
  expect(created.status()).toBe(201)
  const target = await created.json() as Account
  expect(target).toMatchObject({ username, active: true })
  const detail = `${users}/${target.id}`

  await page.getByRole("link", { name: "User Management", exact: true }).click()
  await page.getByLabel("Search").fill(username)
  await page.getByRole("button", { name: username, exact: true }).click()
  const dialog = page.getByRole("dialog", { name: `Deactivate account for ${username}` })
  await page.getByRole("button", { name: "Deactivate account" }).click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()
  expect(await (await page.request.get(detail)).json()).toMatchObject({ id: target.id, active: true, version: target.version })

  await page.getByRole("button", { name: "Deactivate account" }).click()
  await expect(dialog).toBeVisible()
  const statusResponse = page.waitForResponse((response) => new URL(response.url()).pathname === `${detail}/status` && response.request().method() === "PATCH")
  await dialog.getByRole("button", { name: "Confirm" }).click()
  const changed = await statusResponse
  expect(changed.status()).toBe(200)
  expect(await changed.json()).toMatchObject({ id: target.id, active: false })
  await expect(dialog).toBeHidden()
  await expect(page.locator("main").getByRole("status")).toHaveText("Account updated successfully.")
  await expect(page.getByRole("button", { name: "Activate account" })).toBeVisible()
  const persisted = await page.request.get(detail)
  expect(persisted.status()).toBe(200)
  expect(await persisted.json()).toMatchObject({ id: target.id, active: false })
})

test("real administrator and self-service account lifecycle", async ({ page, browser, request, baseURL }) => {
  if (!baseURL) throw new Error("Loopback Vite origin not configured")
  const headers = { Origin: baseURL }
  const username = `e2e-${randomUUID().slice(0, 12)}`
  const initial = `initial-${randomUUID()}`
  const replacement = `reset-${randomUUID()}`
  const changed = `changed-${randomUUID()}`
  const other = await browser.newContext()
  const me = await other.newPage()
  const targetSignIn = (password: string) => me.request.post(`${auth}/login`, { headers, data: { username, password } })

  try {
    expect((await request.get(users)).status()).toBe(401)
    await page.goto("/dashboard/users")
    await expect(page).toHaveURL(/\/login$/)
    await page.getByLabel("Username").fill("synthetic-admin")
    await page.getByLabel("Password", { exact: true }).fill(adminPassword)
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page.getByRole("link", { name: "User Management", exact: true })).toBeVisible()

    const createBody = { username, display_name: "Synthetic account", password: initial, role: "volunteer" }
    await page.getByRole("link", { name: "User Management", exact: true }).click()
    await page.getByRole("button", { name: "Create account" }).click()
    await expect(page.getByRole("heading", { name: "Create account", exact: true })).toBeVisible()
    await page.getByLabel("Username", { exact: true }).fill(username)
    await page.getByLabel("Display name", { exact: true }).fill(createBody.display_name)
    await page.getByLabel("Password", { exact: true }).fill(initial)
    const createResponse = page.waitForResponse((response) => new URL(response.url()).pathname === users && response.request().method() === "POST")
    await page.getByRole("button", { name: "Create account" }).click()
    const created = await createResponse
    expect(created.status()).toBe(201)
    let target = await created.json() as Account
    const detail = `${users}/${target.id}`
    expect(target).toMatchObject({ username, display_name: "Synthetic account", role: "volunteer", active: true })
    expect(target.created_at).toBeTruthy()
    expect(target.updated_at).toBeTruthy()
    expect(target).not.toHaveProperty("password_hash")
    expect((await page.request.post(users, { headers, data: { ...createBody, username: ` ${username.toUpperCase()} ` } })).status()).toBe(409)

    await page.getByRole("link", { name: "User Management", exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/users$/)
    await expect(page.getByRole("button", { name: username, exact: true })).toBeVisible()
    if (process.env.REACH_E2E_SOS_SCREENSHOTS === "1") await page.screenshot({ path: "playwright-report/qa/users.png", animations: "disabled" })
    const result = await page.request.get(users, { params: { search: username, role: "volunteer", active: "true" } })
    expect(await result.json()).toMatchObject({ total: 1, items: [{ id: target.id }] })

    expect((await targetSignIn(initial)).status()).toBe(204)
    await me.goto("/dashboard/users")
    await expect(me.getByRole("heading", { name: "Access denied" })).toBeVisible()
    await expect(me.getByRole("link", { name: "User Management", exact: true })).toHaveCount(0)
    expect((await me.request.get(users)).status()).toBe(403)
    expect((await me.request.patch(`${detail}/role`, { headers, data: { role: "administrator", version: target.version } })).status()).toBe(403)
    await me.goto("/dashboard/profile")
    await expect(me.getByRole("heading", { name: "My profile", exact: true })).toBeVisible()

    const edit = await page.request.patch(detail, { headers, data: { display_name: "Edited account", version: target.version } })
    expect(edit.status()).toBe(200)
    target = await edit.json()
    expect(target.display_name).toBe("Edited account")
    expect((await me.request.get(`${auth}/me`)).status()).toBe(200)

    const displayName = me.getByLabel("Display name", { exact: true })
    await displayName.fill("Stale profile edit")
    await me.getByRole("button", { name: "Save profile" }).click()
    await expect(me.getByRole("alert")).toContainText("Your profile changed elsewhere")
    me.once("dialog", dialog => dialog.accept())
    await me.getByRole("button", { name: "Reload profile" }).click()
    await expect(displayName).toHaveValue("Edited account")
    await displayName.fill("My profile edit")
    const selfResponse = me.waitForResponse((response) => new URL(response.url()).pathname === profile && response.request().method() === "PATCH")
    await me.getByRole("button", { name: "Save profile" }).click()
    const self = await selfResponse
    expect(self.status()).toBe(200)
    target = await self.json()
    expect(target).toMatchObject({ display_name: "My profile edit", role: "volunteer", active: true })

    const admin = await (await page.request.get(`${auth}/me`)).json() as { id: string }
    const adminAccount = await (await page.request.get(`${users}/${admin.id}`)).json() as Account
    const selfDemote = await page.request.patch(`${users}/${admin.id}/role`, { headers, data: { role: "volunteer", version: adminAccount.version } })
    expect([403, 409]).toContain(selfDemote.status())

    const old = await other.cookies()
    const cookie = old.find((entry) => entry.name === "reach_session_dev")
    if (!cookie) throw new Error("Expected a loopback session cookie")
    const obsolete = { Cookie: `${cookie.name}=${cookie.value}` }
    const role = await page.request.patch(`${detail}/role`, { headers, data: { role: "rescue_team", version: target.version } })
    expect(role.status()).toBe(200)
    target = await role.json()
    expect((await request.get(`${auth}/me`, { headers: obsolete })).status()).toBe(401)
    expect((await targetSignIn(initial)).status()).toBe(204)
    expect(await (await me.request.get(`${auth}/me`)).json()).toMatchObject({ role: "rescue_team" })

    const disable = await page.request.patch(`${detail}/status`, { headers, data: { active: false, version: target.version } })
    expect(disable.status()).toBe(200)
    target = await disable.json()
    expect((await me.request.get(`${auth}/me`)).status()).toBe(401)
    expect((await targetSignIn(initial)).status()).toBe(401)

    const reset = await page.request.post(`${detail}/password-reset`, { headers, data: { password: replacement, version: target.version } })
    expect(reset.status()).toBe(200)
    expect(await reset.text()).not.toContain(replacement)
    target = await reset.json()
    expect(target.active).toBe(false)
    expect((await targetSignIn(replacement)).status()).toBe(401)

    const activate = await page.request.patch(`${detail}/status`, { headers, data: { active: true, version: target.version } })
    expect(activate.status()).toBe(200)
    expect((await request.get(`${auth}/me`, { headers: obsolete })).status()).toBe(401)
    expect((await targetSignIn(initial)).status()).toBe(401)
    expect((await targetSignIn(replacement)).status()).toBe(204)

    await me.goto("/dashboard/profile")
    await me.getByLabel("Current password", { exact: true }).fill(replacement)
    await me.getByLabel("New password", { exact: true }).fill(changed)
    await me.getByLabel("Confirm new password", { exact: true }).fill(changed)
    await me.getByRole("button", { name: "Change password" }).click()
    await expect(me).toHaveURL(/\/login$/)
    expect((await targetSignIn(replacement)).status()).toBe(401)
    expect((await targetSignIn(changed)).status()).toBe(204)
  } finally {
    await other.close()
  }
})
