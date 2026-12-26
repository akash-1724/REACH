// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ProfilePage } from "./profile"

const profile = { username: "volunteer", display_name: "Old name", role: "volunteer", active: true, created_at: null, updated_at: null, version: 2 }
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
const start = () => {
  const onUnauthorized = vi.fn(), onPasswordChanged = vi.fn()
  render(<ProfilePage onUnauthorized={onUnauthorized} onPasswordChanged={onPasswordChanged} />)
  return { onUnauthorized, onPasswordChanged }
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("saves only the display name with the latest version", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(profile)).mockResolvedValueOnce(json({ ...profile, display_name: "New name", version: 3 })).mockResolvedValueOnce(json({ ...profile, display_name: "Again", version: 4 }))
  vi.stubGlobal("fetch", fetch); start()
  const name = await screen.findByLabelText("Display name")
  fireEvent.change(name, { target: { value: "New name" } }); fireEvent.click(screen.getByText("Save profile"))
  await screen.findByText("Profile saved.")
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ display_name: "New name", version: 2 })
  fireEvent.change(name, { target: { value: "Again" } }); fireEvent.click(screen.getByText("Save profile"))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
  expect(JSON.parse(fetch.mock.calls[2][1].body).version).toBe(3)
  expect(fetch.mock.calls[1][1].credentials).toBe("same-origin")
})

it("preserves edits on conflict until explicit reload", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(profile)).mockResolvedValueOnce(new Response(null, { status: 409 })).mockResolvedValueOnce(json({ ...profile, display_name: "Server", version: 3 }))
  vi.stubGlobal("fetch", fetch); start()
  const name = await screen.findByLabelText("Display name") as HTMLInputElement
  fireEvent.change(name, { target: { value: "Draft" } }); fireEvent.click(screen.getByText("Save profile"))
  await screen.findByRole("alert")
  expect(name.value).toBe("Draft")
  expect((screen.getByText("Save profile") as HTMLButtonElement).disabled).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByText("Reload profile"))
  await waitFor(() => expect(name.value).toBe("Server"))
})

it("clears password fields and requests reauthentication after success", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(profile)).mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal("fetch", fetch); const callbacks = start()
  const current = await screen.findByLabelText("Current password") as HTMLInputElement
  const next = screen.getByLabelText("New password") as HTMLInputElement
  const confirm = screen.getByLabelText("Confirm new password") as HTMLInputElement
  fireEvent.change(current, { target: { value: "old-password" } }); fireEvent.change(next, { target: { value: "new-password-long" } }); fireEvent.change(confirm, { target: { value: "new-password-long" } })
  fireEvent.click(screen.getByText("Change password", { selector: "button" }))
  await waitFor(() => expect(callbacks.onPasswordChanged).toHaveBeenCalledOnce())
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ current_password: "old-password", new_password: "new-password-long" })
  expect([current.value, next.value, confirm.value]).toEqual(["", "", ""])
})

it("handles rejected passwords and unauthorized profile reads", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(profile)).mockResolvedValueOnce(new Response(null, { status: 400 }))
  vi.stubGlobal("fetch", fetch); start()
  fireEvent.change(await screen.findByLabelText("Current password"), { target: { value: "wrong" } })
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-password-long" } })
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new-password-long" } })
  fireEvent.click(screen.getByText("Change password", { selector: "button" }))
  expect((await screen.findByRole("alert")).textContent).toContain("rejected")
  expect((screen.getByLabelText("Current password") as HTMLInputElement).value).toBe("")
  cleanup()
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }))
  const callbacks = start()
  await waitFor(() => expect(callbacks.onUnauthorized).toHaveBeenCalledWith(401))
})
