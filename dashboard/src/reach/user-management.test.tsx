// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { CreateUserPage, UserDetailPage, UsersPage } from "./user-management"

const account = { id: "user-1", username: "synthetic-user", display_name: "Test", role: "volunteer", active: true, version: 1, created_at: null, updated_at: null }
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("sends server filters and shows empty results", async () => {
  const fetch = vi.fn().mockResolvedValue(json({ items: [], total: 0 }))
  vi.stubGlobal("fetch", fetch)
  render(<UsersPage onUnauthorized={vi.fn()} onCreate={vi.fn()} onSelectUser={vi.fn()} />)
  await screen.findByText("No users match these filters.")
  fireEvent.change(screen.getByLabelText("Role"), { target: { value: "volunteer" } })
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining("role=volunteer"), expect.anything()))
})

it("shows loading and error, retries, and sends pagination and sorting to the server", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockImplementation(async () => json({ items: [account], total: 30 }))
  vi.stubGlobal("fetch", fetch)
  render(<UsersPage onUnauthorized={vi.fn()} onCreate={vi.fn()} onSelectUser={vi.fn()} />)
  expect(screen.getByRole("status").textContent).toContain("Loading")
  await screen.findByRole("alert")
  fireEvent.click(screen.getByRole("button", { name: "Retry" }))
  await screen.findByRole("button", { name: "synthetic-user" })
  fireEvent.click(screen.getByRole("button", { name: "Next" }))
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining("page=2"), expect.anything()))
  fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "created_at" } })
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.stringMatching(/page=1.*sort=created_at/), expect.anything()))
})

it("blocks invalid account creation before making a request", async () => {
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  render(<CreateUserPage onUnauthorized={vi.fn()} onCancel={vi.fn()} onCreated={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: "Create account" }))
  await screen.findByText("Password must be between 12 and 128 characters.")
  expect(fetch).not.toHaveBeenCalled()
})

it("forwards authorization failures", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })))
  const unauthorized = vi.fn()
  render(<UsersPage onUnauthorized={unauthorized} onCreate={vi.fn()} onSelectUser={vi.fn()} />)
  await waitFor(() => expect(unauthorized).toHaveBeenCalledWith(403))
})

it("clears creation password after an error", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 409 })))
  render(<CreateUserPage onUnauthorized={vi.fn()} onCancel={vi.fn()} onCreated={vi.fn()} />)
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "test" } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic-password" } })
  fireEvent.click(screen.getByRole("button", { name: "Create account" }))
  await screen.findByRole("alert")
  expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("")
})

it("announces pending confirmation and clears a rejected reset password", async () => {
  let respond!: (response: Response) => void
  const fetch = vi.fn().mockResolvedValueOnce(json(account))
    .mockImplementationOnce(() => new Promise<Response>((resolve) => { respond = resolve }))
  vi.stubGlobal("fetch", fetch)
  render(<UserDetailPage userId="user-1" onUnauthorized={vi.fn()} onBack={vi.fn()} />)
  await screen.findByText("synthetic-user")
  fireEvent.click(screen.getByRole("button", { name: "Reset password" }))
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic replacement password" } })
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }))
  expect((screen.getByRole("button", { name: "Applying…" }) as HTMLButtonElement).disabled).toBe(true)
  respond(new Response(null, { status: 422 }))
  await screen.findByRole("alert")
  expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("")
})

it("cancels a named action without a mutation and requires reload after conflict", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(account)).mockResolvedValueOnce(new Response(null, { status: 409 })).mockResolvedValueOnce(json({ ...account, version: 2 }))
  vi.stubGlobal("fetch", fetch)
  render(<UserDetailPage userId="user-1" onUnauthorized={vi.fn()} onBack={vi.fn()} />)
  await screen.findByText("synthetic-user")
  fireEvent.click(screen.getByRole("button", { name: "Deactivate account" }))
  expect(screen.getByRole("dialog").textContent).toContain("synthetic-user")
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
  expect(fetch).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole("button", { name: "Deactivate account" }))
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }))
  await screen.findByRole("button", { name: "Reload current record" })
  expect(fetch).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole("button", { name: "Reload current record" }))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
})
