// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

import { AuthenticatedDashboard } from "./authenticated-dashboard"

const volunteer = {
  id: "32015a10-7d53-4a44-97b9-edcfe3d45db0",
  username: "test-volunteer",
  role: "volunteer",
  permissions: ["account:read-self", "account:edit-self", "account:change-own-password"],
}

function serve(principal = volunteer, request?: (url: string) => Response | undefined) {
  const fetch = vi.fn(async (url: string) => {
    const response = request?.(url)
    if (response) return response
    if (url === "/api/v1/auth/me") return Response.json(principal)
    if (url === "/api/v1/health/ready") return Response.json({ status: "ready" })
    if (url === "/api/v1/account/profile") return Response.json({
      ...principal, display_name: null, active: true, created_at: null, updated_at: null, version: 1,
    })
    return Response.json({ items: [], total: 0, page: 1, page_size: 25 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

function Location() {
  const { pathname, search, hash } = useLocation()
  return <output data-testid="location">{pathname}{search}{hash}</output>
}

function start(path = "/dashboard/deep-link") {
  return render(<MemoryRouter initialEntries={[path]}><AuthenticatedDashboard /><Location /></MemoryRouter>)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("redirects an unauthenticated deep link without protected content", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })))
  start()
  await screen.findByRole("heading", { name: "Sign in" })
  expect(screen.getByTestId("location").textContent).toBe("/login")
  expect(screen.queryByText("Signed-in account")).toBeNull()
})

it("fails closed on session-check errors and rechecks only on retry", async () => {
  const fetch = serve()
  fetch.mockRejectedValueOnce(new Error("offline"))
  start()
  await screen.findByRole("heading", { name: "REACH sign-in unavailable" })
  expect(screen.queryByText("Signed-in account")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  await screen.findByLabelText("Display name")
  expect(screen.queryByText("Administrator access check")).toBeNull()
  expect(fetch.mock.calls.filter(([url]) => url === "/api/v1/auth/me")).toHaveLength(2)
})

it("hides administrator navigation and rejects its deep link without the current grant", async () => {
  const fetch = serve()
  start("/dashboard/users")
  await screen.findByRole("heading", { name: "Access denied" })
  expect(screen.getByTestId("location").textContent).toBe("/admin/users")
  expect(fetch.mock.calls.some(([url]) => url.startsWith("/api/v1/admin"))).toBe(false)
  expect(screen.queryByRole("link", { name: "User Management" })).toBeNull()
  expect(screen.getByRole("link", { name: "My profile" })).toBeTruthy()
  expect(screen.queryByText(/incident queue/i)).toBeNull()
})

it.each(["verification", "alerts"])("protects the %s alias even with directory access", async route => {
  const fetch = serve({...volunteer, permissions:[...volunteer.permissions,"incident:read"]})
  start(`/dashboard/${route}?filter=pending`)
  await screen.findByRole("heading",{name:"Access denied"})
  expect(screen.getByTestId("location").textContent).toBe(`/coordinator/${route}?filter=pending`)
  expect(screen.queryByRole("link",{name:/Verification|Priority & Alerts/})).toBeNull()
  expect(fetch.mock.calls.some(([url])=>/\/(verification|priority)\//.test(url))).toBe(false)
})

it.each([
  ["alerts", "incident:alert-manage"],
  ["alerts", "incident:priority-change"],
  ["alerts", "incident:priority-policy"],
  ["verification", "incident:associate"],
  ["verification", "incident:verify"],
])("opens the authenticated %s deep link with read and %s", async (route, grant) => {
  serve({ ...volunteer, role: "disaster_coordinator", permissions: ["incident:read", grant] }, url => {
    if (url.endsWith("/verification/scopes")) return Response.json({ items: [{ id: volunteer.id, name: "Training district" }] })
    if (url.endsWith(route === "alerts" ? "/priority/search" : "/verification/search")) return Response.json({
      items: [], total: 0, page: 1, page_size: 25, version: "1", observed_at: "2026-12-28T10:45:00Z",
      policy: null, last_sweep: null, policy_history: [],
    })
  })
  start(`/coordinator/${route}`)
  await screen.findByText(/No cases match this queue/)
  expect(screen.getByRole("heading", { name: route === "alerts" ? "Priority & Alerts" : "Information Verification" })).toBeTruthy()
  expect(Boolean(screen.queryByRole("button", { name: "Edit policy" }))).toBe(grant === "incident:priority-policy")
})

it("shows users navigation when the server grants directory access", async () => {
  serve({ ...volunteer, permissions: [...volunteer.permissions, "account:list-users"] })
  start("/dashboard")
  expect(await screen.findByRole("link", { name: "User Management" })).toBeTruthy()
  expect(screen.getByTestId("location").textContent).toBe("/admin/users")
  expect(screen.queryByRole("button", { name: "Create account" })).toBeNull()
})

it("does not claim logout success on service failure", async () => {
  let attempts = 0
  const fetch = serve(volunteer, url => url === "/api/v1/auth/logout"
    ? new Response(null, { status: ++attempts === 1 ? 503 : 204 }) : undefined)
  start("/dashboard")
  const confirm = vi.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValue(true)
  fireEvent.change(await screen.findByLabelText("Display name"),{target:{value:"Draft"}})
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}))
  expect(attempts).toBe(0)
  expect(confirm).toHaveBeenCalledTimes(1)
  fireEvent.click(await screen.findByRole("button", { name: "Sign out" }))
  expect((await screen.findByRole("alert")).textContent).toContain("Could not sign out")
  expect(screen.getByDisplayValue("Draft")).toBeTruthy()
  expect(screen.getByRole("button", { name: `Account menu for ${volunteer.username}` })).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }))
  await screen.findByRole("heading", { name: "Sign in" })
  expect(confirm).toHaveBeenCalledTimes(3)
  expect(screen.queryByText(volunteer.username)).toBeNull()
  expect(fetch).toHaveBeenCalledWith("/api/v1/auth/logout", expect.objectContaining({ method: "POST" }))
})

it.each(["","/synthetic","/case-7"])("keeps legacy incident route %s with query and fragment",async suffix=>{
  serve({...volunteer,permissions:["incident:read","sos:synthetic"]},url=>url.includes("incidents")?new Response(null,{status:404}):undefined)
  start(`/dashboard/incidents${suffix}?category=other#history`)
  await waitFor(()=>expect(screen.getByTestId("location").textContent).toBe(`/coordinator/incidents${suffix}?category=other#history`))
})

it("rechecks grants after denial and clears search for the next principal",async()=>{
  let denied=false
  const principal={...volunteer,permissions:["incident:read"]}
  serve(principal,url=>{
    if(denied && url.endsWith("/me")) return Response.json({...principal,id:"c8b32190-a745-437f-bfea-cdbcc980c599",username:"new-reader"})
    if(denied && url.includes("/incidents")) {denied=false; return Response.json({items:[],total:0,page:1,page_size:25})}
  })
  start("/coordinator/incidents")
  const input=await screen.findByLabelText("Search incidents")
  const previous=globalThis.fetch
  vi.stubGlobal("fetch",vi.fn(async(url:string,options?:RequestInit)=>{
    if(!denied&&url.includes("/incidents")) {denied=true;return new Response(null,{status:403})}
    return previous(url,options)
  }))
  fireEvent.change(input,{target:{value:"private"}})
  await screen.findByRole("heading",{name:"Access denied"})
  expect(screen.getByText("new-reader")).toBeTruthy()
  fireEvent.click(screen.getByRole("link",{name:"SOS & Incidents"}))
  expect((await screen.findByLabelText("Search incidents") as HTMLInputElement).value).toBe("")
})

it("offers only staff entry on the public page", async () => {
  const fetch = serve(volunteer, () => new Response(null, { status: 401 }))
  start("/")
  fireEvent.click(await screen.findByRole("link", { name: "Staff sign-in" }))
  await screen.findByRole("heading", { name: "Sign in" })
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/api/v1/auth/me", "/api/v1/auth/google/availability"])
})

it.each(["/", "/login"])("restores a coordinator session from %s before other grants", async path => {
  serve({ ...volunteer, role: "disaster_coordinator", permissions: [...volunteer.permissions, "account:list-users", "incident:read"] })
  start(path)
  await screen.findByText("Signed-in account")
  expect(screen.getByTestId("location").textContent).toBe("/coordinator")
  expect(screen.queryByText(/Total Incidents|Pending SOS|Active Operations/i)).toBeNull()
})

it("resumes a permitted deep link with its identifier, query and fragment", async () => {
  const fetch = serve({ ...volunteer, permissions: ["incident:read"] }, url => {
    if (url.endsWith("/login")) return new Response(null, { status: 204 })
    if (url.includes("/incidents/")) return new Response(null, { status: 404 })
  })
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }))
  start("/dashboard/incidents/case-7?page=2#history")
  fireEvent.change(await screen.findByLabelText("Username"), { target: { value: volunteer.username } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic" } })
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/coordinator/incidents/case-7?page=2#history"))
  expect(fetch.mock.calls.some(([url]) => url === "/api/v1/incidents/case-7")).toBe(true)
})

it.each(["/coordinator/incidents/synthetic", "/dashboard/incidents/%73ynthetic", "/admin/users/new"])("protects static actions at %s", async path => {
  const fetch = serve({ ...volunteer, permissions: ["incident:read", "account:list-users"] })
  start(path)
  await screen.findByRole("heading", { name: "Access denied" })
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/api/v1/auth/me", "/api/v1/health/ready"])
})

it("clears protected content on an expired incident request", async () => {
  serve({ ...volunteer, permissions: ["incident:read"] }, url => url.includes("/incidents") ? new Response(null, { status: 401 }) : undefined)
  start("/coordinator/incidents")
  await screen.findByRole("heading", { name: "Sign in" })
  expect(screen.queryByRole("navigation")).toBeNull()
})
