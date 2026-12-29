// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { BrowserRouter, Link, MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { ProfilePage } from "./profile"

const profile = { username: "volunteer", display_name: "Old name", role: "volunteer", active: true, created_at: null, updated_at: null, version: 2 }
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
const mockProfileFetch = (fetch: (url: string, options: unknown) => unknown) =>
  vi.stubGlobal("fetch", (url: string, options: unknown) => url === "/api/v1/auth/google/enrollment"
    ? Promise.resolve(json({ available: false })) : fetch(url, options))
const start = () => {
  const onUnauthorized = vi.fn(), onPasswordChanged = vi.fn()
  render(<MemoryRouter><ProfilePage onUnauthorized={onUnauthorized} onPasswordChanged={onPasswordChanged} /></MemoryRouter>)
  return { onUnauthorized, onPasswordChanged }
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it("saves only the display name with the latest version", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(profile)).mockResolvedValueOnce(json({ ...profile, display_name: "New name", version: 3 })).mockResolvedValueOnce(json({ ...profile, display_name: "Again", version: 4 }))
  mockProfileFetch(fetch); start()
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
  mockProfileFetch(fetch); start()
  const name = await screen.findByLabelText("Display name") as HTMLInputElement
  fireEvent.change(name, { target: { value: "Draft" } }); fireEvent.click(screen.getByText("Save profile"))
  await screen.findByRole("alert")
  expect(name.value).toBe("Draft")
  expect((screen.getByText("Save profile") as HTMLButtonElement).disabled).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(2)
  vi.spyOn(window, "confirm").mockReturnValue(true)
  fireEvent.click(screen.getByText("Reload profile"))
  await waitFor(() => expect(name.value).toBe("Server"))
})

it("clears password fields and requests reauthentication after success", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(profile)).mockResolvedValueOnce(new Response(null, { status: 204 }))
  mockProfileFetch(fetch); const callbacks = start()
  const current = await screen.findByLabelText("Current password") as HTMLInputElement
  const next = screen.getByLabelText("New password") as HTMLInputElement
  const confirm = screen.getByLabelText("Confirm new password") as HTMLInputElement
  expect([current.type, next.type, confirm.type]).toEqual(["password", "password", "password"])
  fireEvent.click(screen.getByRole("button", { name: "Show new password" }))
  expect([current.type, next.type, confirm.type]).toEqual(["password", "text", "password"])
  fireEvent.click(screen.getByRole("button", { name: "Hide new password" }))
  expect(next.type).toBe("password")
  fireEvent.click(screen.getByRole("button", { name: "Show current password" }))
  fireEvent.change(current, { target: { value: "old-password" } }); fireEvent.change(next, { target: { value: "new-password-long" } }); fireEvent.change(confirm, { target: { value: "new-password-long" } })
  fireEvent.click(screen.getByText("Change password", { selector: "button" }))
  await waitFor(() => expect(callbacks.onPasswordChanged).toHaveBeenCalledOnce())
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ current_password: "old-password", new_password: "new-password-long" })
  expect([current.value, next.value, confirm.value]).toEqual(["", "", ""])
  expect(current.type).toBe("password")
})

it("handles rejected passwords and unauthorized profile reads", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(profile)).mockResolvedValueOnce(new Response(null, { status: 400 }))
  mockProfileFetch(fetch); start()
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

it("retains edits after a recoverable failure and guards links, browser Back and unload", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(json(profile))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
  mockProfileFetch(fetch)
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
  window.history.replaceState({ idx: 0 }, "", "/overview")
  window.history.pushState({ idx: 1 }, "", "/profile")
  render(<BrowserRouter>
    <Routes>
      <Route path="/profile" element={<>
        <ProfilePage onUnauthorized={vi.fn()} onPasswordChanged={vi.fn()} />
        <Link to="/overview">Overview</Link>
      </>} />
      <Route path="/overview" element={<h1>Overview</h1>} />
    </Routes>
  </BrowserRouter>)
  const name = await screen.findByLabelText("Display name") as HTMLInputElement
  expect(screen.queryByLabelText("Role")).toBeNull()
  expect(screen.queryByLabelText("Status")).toBeNull()
  fireEvent.change(name, { target: { value: "Still editing" } })
  fireEvent.click(screen.getByRole("button", { name: "Save profile" }))
  await screen.findByText("Could not save your profile. Try again.")
  expect(name.value).toBe("Still editing")
  fireEvent.click(screen.getByRole("link", { name: "Overview" }))
  expect(window.location.pathname).toBe("/profile")
  expect(confirm).toHaveBeenCalledTimes(1)
  const unload = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(unload)
  expect(unload.defaultPrevented).toBe(true)
  window.history.back()
  await waitFor(() => {
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(window.location.pathname).toBe("/profile")
  })
  expect(name.value).toBe("Still editing")
  confirm.mockReturnValue(true)
  fireEvent.click(screen.getByRole("link", { name: "Overview" }))
  await screen.findByRole("heading", { name: "Overview" })
  const cleanUnload = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(cleanUnload)
  expect(cleanUnload.defaultPrevented).toBe(false)
})
