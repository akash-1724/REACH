// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

import { AuthenticatedDashboard } from "./authenticated-dashboard"

const volunteer = {
  id: "32015a10-7d53-4a44-97b9-edcfe3d45db0",
  username: "test-volunteer",
  role: "volunteer",
  permissions: ["account:read-self"],
}

function Location() {
  return <output data-testid="location">{useLocation().pathname}</output>
}

function start(path = "/dashboard/deep-link") {
  return render(<MemoryRouter initialEntries={[path]}><AuthenticatedDashboard /><Location /></MemoryRouter>)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("redirects an unauthenticated deep link without protected content", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })))
  start()
  await screen.findByRole("heading", { name: "Sign in" })
  expect(screen.getByTestId("location").textContent).toBe("/login")
  expect(screen.queryByText("Signed-in account")).toBeNull()
})

it("fails closed on session-check errors and rechecks only on retry", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response(JSON.stringify(volunteer), { status: 200 }))
  vi.stubGlobal("fetch", fetch)
  start()
  await screen.findByRole("heading", { name: "REACH sign-in unavailable" })
  expect(screen.queryByText("Signed-in account")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  await screen.findByText(volunteer.username)
  expect(screen.queryByText("Administrator access check")).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it("hides administrator navigation and rejects its deep link without the current grant", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(volunteer), { status: 200 })))
  start("/dashboard/users")
  await screen.findByText("Signed-in account")
  expect(screen.getByTestId("location").textContent).toBe("/dashboard")
  expect(screen.queryByRole("link", { name: "Users" })).toBeNull()
  expect(screen.getByRole("link", { name: "My profile" })).toBeTruthy()
  expect(screen.queryByText(/incident queue/i)).toBeNull()
})

it("shows users navigation when the server grants directory access", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...volunteer, permissions: [...volunteer.permissions, "account:list-users"] }), { status: 200 })))
  start("/dashboard")
  expect(await screen.findByRole("link", { name: "Users" })).toBeTruthy()
})

it("does not claim logout success on service failure", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(volunteer), { status: 200 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal("fetch", fetch)
  start("/dashboard")
  fireEvent.click(await screen.findByRole("button", { name: "Sign out" }))
  expect((await screen.findByRole("alert")).textContent).toContain("Could not sign out")
  expect(screen.getByText(volunteer.username)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }))
  await screen.findByRole("heading", { name: "Sign in" })
  expect(screen.queryByText(volunteer.username)).toBeNull()
  expect(fetch).toHaveBeenLastCalledWith("/api/v1/auth/logout", expect.objectContaining({ method: "POST" }))
})
