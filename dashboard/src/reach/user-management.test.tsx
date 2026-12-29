// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { CreateUserPage, UserDetailPage, UsersPage } from "./user-management"
import { UsersDirectoryProvider } from "./users-directory-provider"

const account = { id: "user-1", username: "synthetic-user", display_name: "Test", role: "volunteer", active: true, version: 1, created_at: null, updated_at: null }
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const renderDirectory = (props: Partial<React.ComponentProps<typeof UsersPage>> = {}) => render(
  <MemoryRouter><UsersPage onUnauthorized={vi.fn()} onCreate={vi.fn()} onSelectUser={vi.fn()} {...props} /></MemoryRouter>,
)

it("sends server filters and shows empty results", async () => {
  const fetch = vi.fn().mockImplementation(async () => json({ items: [], total: 0 }))
  vi.stubGlobal("fetch", fetch)
  renderDirectory()
  await screen.findByText("No users match these filters.")
  expect(screen.getByText("Page 1 · 0 matching users")).toBeTruthy()
  fireEvent.change(screen.getByLabelText("Role"), { target: { value: "volunteer" } })
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining("role=volunteer"), expect.anything()))
})

it("shows loading and error, retries, and sends pagination and sorting to the server", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockImplementation(async () => json({ items: [account], total: 30 }))
  vi.stubGlobal("fetch", fetch)
  renderDirectory()
  expect(screen.getByRole("status").textContent).toContain("Loading")
  await screen.findByRole("alert")
  expect(screen.queryByText(/matching users/)).toBeNull()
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
  renderDirectory({ onUnauthorized: unauthorized })
  await waitFor(() => expect(unauthorized).toHaveBeenCalledWith(403))
})

it("clears creation password after an error", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 409 })))
  render(<CreateUserPage onUnauthorized={vi.fn()} onCancel={vi.fn()} onCreated={vi.fn()} />)
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "test" } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic-password" } })
  fireEvent.click(screen.getByRole("button", { name: "Show password" }))
  fireEvent.click(screen.getByRole("button", { name: "Create account" }))
  await screen.findByRole("alert")
  expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("")
  expect((screen.getByLabelText("Password") as HTMLInputElement).type).toBe("password")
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

it("does not report success if the server protects the last active administrator", async () => {
  const admin = { ...account, role: "administrator" }
  const fetch = vi.fn().mockResolvedValueOnce(json(admin)).mockResolvedValueOnce(new Response(null, { status: 409 })).mockResolvedValueOnce(json({ ...admin, version: 2 }))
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
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ active: false, version: 1 })
  expect(screen.queryByText("Account updated successfully.")).toBeNull()
  expect((screen.getByRole("button", { name: "Deactivate account" }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole("button", { name: "Reload current record" }))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
})

it("restores the filtered page after detail navigation and keeps search text out of the route", async () => {
  const unauthorized = vi.fn()
  const fetch = vi.fn().mockImplementation(async (url: string) => {
    if (url.endsWith(account.id)) return json(account)
    if (url.includes("page_size=1&active=true")) return json({ items: [], total: 50 })
    if (url.includes("page_size=1&active=false")) return new Response(null, { status: 503 })
    if (url.endsWith("page_size=1")) return json({ items: [account], total: 80 })
    return json({ items: [account], total: 30 })
  })
  vi.stubGlobal("fetch", fetch)
  function Workflow() {
    const { search } = useLocation()
    const navigate = useNavigate()
    return <Routes>
      <Route path="/users" element={<UsersPage canManage={false} onUnauthorized={unauthorized} onCreate={vi.fn()} onSelectUser={(id) => navigate({ pathname: `/users/${id}`, search })} />} />
      <Route path="/users/:id" element={<>
        <p data-testid="detail-url">{search}</p>
        <UserDetailPage canManage={false} userId={account.id} onUnauthorized={unauthorized} onBack={() => navigate({ pathname: "/users", search })} />
      </>} />
    </Routes>
  }
  render(<MemoryRouter initialEntries={["/users?role=volunteer&active=true&sort=created_at&direction=desc"]}>
    <UsersDirectoryProvider><Workflow /></UsersDirectoryProvider>
  </MemoryRouter>)
  expect(screen.queryByRole("button", { name: "Create account" })).toBeNull()
  await screen.findByText("80")
  expect(screen.getByText("50")).toBeTruthy()
  expect(screen.getByText("Inactive accounts").nextElementSibling?.textContent).toBe("Unavailable")
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: "private search" } })
  fireEvent.click(await screen.findByRole("button", { name: "Next" }))
  await screen.findByText("Page 2 · 30 matching users")
  fireEvent.click(screen.getByRole("button", { name: account.username }))
  await screen.findByText(account.display_name)
  expect(screen.getByTestId("detail-url").textContent).not.toContain("private")
  expect(screen.queryByRole("button", { name: "Save display name" })).toBeNull()
  expect(screen.queryByText("Account actions")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Back to users" }))
  await screen.findByText("Page 2 · 30 matching users")
  expect((screen.getByLabelText("Search") as HTMLInputElement).value).toBe("private search")
  expect(fetch.mock.calls.map(([url]) => url)).toContain(
    "/api/v1/admin/users?page=2&page_size=25&sort=created_at&direction=desc&search=private+search&role=volunteer&active=true",
  )
})

it("creates accounts and applies only confirmed versioned detail changes", async () => {
  const created = vi.fn()
  const fetch = vi.fn()
    .mockResolvedValueOnce(json(account, 201))
    .mockResolvedValueOnce(json(account))
    .mockResolvedValueOnce(json({ ...account, role: "rescue_team", version: 2 }))
    .mockResolvedValueOnce(json({ ...account, display_name: "Updated", role: "rescue_team", version: 3 }))
  vi.stubGlobal("fetch", fetch)
  render(<CreateUserPage onUnauthorized={vi.fn()} onCancel={vi.fn()} onCreated={created} />)
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: account.username } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic-password" } })
  fireEvent.click(screen.getByRole("button", { name: "Create account" }))
  await waitFor(() => expect(created).toHaveBeenCalledWith(account))
  expect(fetch.mock.calls[0][1].method).toBe("POST")
  cleanup()
  render(<UserDetailPage userId={account.id} onUnauthorized={vi.fn()} onBack={vi.fn()} />)
  fireEvent.change(await screen.findByLabelText("Display name"), { target: { value: "Updated" } })
  fireEvent.click(screen.getByRole("button", { name: "Change role" }))
  fireEvent.change(screen.getByLabelText("Role"), { target: { value: "rescue_team" } })
  expect(fetch).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }))
  await screen.findByText("Version 2")
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ role: "rescue_team", version: 1 })
  expect((screen.getByLabelText("Display name") as HTMLInputElement).value).toBe("Updated")
  fireEvent.click(screen.getByRole("button", { name: "Save display name" }))
  await screen.findByText("Version 3")
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ display_name: "Updated", version: 2 })
})
