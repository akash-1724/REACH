// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { BrowserRouter, MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { Coordination } from "./coordination"
import { actionGrants, type Command, type Policy, type Row, type RuleEvidence } from "./coordination-data"
import { confirmVoluntaryLogout } from "./use-unsaved-account-changes"

const scope = "00ca5000-2052-4090-9400-955555555559"
const first = "126e54e2-7d4f-4dd0-8952-bb0ffc78a145"
const second = "b488eddd-fde8-4f00-96b4-4427b731333a"
const report = "35b92b00-78a1-4bfb-855b-b0b7aba396d8"
const date = "2026-12-28T10:45:00Z"
const allPermissions = ["incident:read", ...new Set(Object.values(actionGrants))]
const policy: Policy = {
  levels: [{ name: "Routine", followup_minutes: 10, escalation_minutes: 5 }],
  stale_minutes: 60,
}

function row(id: string, patch: Partial<Row> = {}): Row {
  return {
    id, report_id: id === first ? report : id, case_version: 1, report_version: 1, synthetic: true, anchor_id: id,
    members: [id], candidates: [], description: id === first ? "Request at east entrance" : "Request at north entrance",
    location_label: "River district", people_count: 2, categories: ["evacuation"], created_at: date,
    first_received_at: date, verification: "pending", verified_needs: null, flags: [], stale: null,
    urgency: null, rank: null, effective_rank: null, override_position: null, waiting_since: date, due_at: null,
    alert_id: null, detected_at: null, alert_due_at: null, acknowledged: false, escalated: false, escalate_at: null, blockers: [], history: [], ...patch,
  }
}
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
const recorded = (command: Command) => ({
  kind: command.kind, action_id: command.action_id, case_id: command.case_id ?? null,
  other_id: command.other_id ?? null, actor_id: report, at: date, reason: command.reason, details: {},
})

function mockService() {
  const state = {
    version: "scope-version-one",
    policy: null as Policy | null,
    items: [row(first), row(second)],
    failQueue: false,
    denyDetails: new Map<string, number>(),
    rules: [] as RuleEvidence[],
  }
  const commands: Command[] = []
  const requests: { path: string; body?: Record<string, unknown>; init?: RequestInit }[] = []
  const hooks: {
    write?: (command: Command) => Response,
    search?: (body: Record<string, unknown>) => Promise<Response> | undefined,
  } = {}
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined
    requests.push({ path, body, init })
    if (path === "/api/v1/verification/scopes") return response({ items: [{ id: scope, name: "River district" }] })
    if (path === "/api/v1/verification/actions" && body) {
      const command = body as Command
      commands.push(command)
      return hooks.write?.(command) ?? response(recorded(command))
    }
    if (path === "/api/v1/priority/preview") return response({ affected: 2, overdue: 1 })
    if (path === "/api/v1/verification/evidence") return response({ items: state.rules, version: state.version })
    if (path.endsWith("/search") && body) {
      const intercept = hooks.search?.(body)
      if (intercept) return intercept
      if (state.failQueue && !body.case_id) return response({}, 503)
      const items = body.case_id ? state.items.filter(item => item.id === body.case_id) :
        state.items.filter(item => body.filter !== "unranked" || item.rank === null)
      return response({
        items, total: items.length, page: body.page ?? 1, page_size: body.page_size ?? 25,
        version: state.version, policy: state.policy, observed_at: date, last_sweep: null, policy_history: [],
      })
    }
    const id = path.split("/").at(-1) ?? ""
    const denied = state.denyDetails.get(id)
    if (denied) return response({}, denied)
    const item = state.items.find(item => item.id === id)
    if (!item) return response({}, 404)
    const revision = {
      report_version: item.report_version,
      created_at: date, received_at: date, actor_id: report, channel: "web", synthetic: true,
      payload: { description: item.description, categories: item.categories, people_count: item.people_count,
        location: { latitude: 44, longitude: 1, label: item.location_label, confirmed: true },
        household_label: id === first ? "East household" : "North household", metadata: { medical: "yes" } },
    }
    return response({ ...item, original: { ...revision, report_version: 1 }, current: revision })
  }))
  return { state, requests, commands, hooks }
}

function mount(mode: "verification" | "alerts" = "verification", path = `?scope=${scope}&case=${first}`, permissions = allPermissions) {
  const onUnauthorized = vi.fn()
  render(<MemoryRouter initialEntries={[`/coordinator/${mode}${path}`]}><Coordination mode={mode} permissions={permissions} onUnauthorized={onUnauthorized} /></MemoryRouter>)
  return onUnauthorized
}

function enter(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } })
}
function click(label: string) {
  fireEvent.click(screen.getByRole("button", { name: label }))
}
async function ready(label: string) {
  await waitFor(() => expect((screen.getByRole("button", { name: label }) as HTMLButtonElement).disabled).toBe(false))
}
function stage(reason: string) {
  enter("Reason", reason)
  click("Review action")
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState(null, "", "/")
})

it("opens an exact scoped source, protects a private draft, and commits an explicit empty set", async () => {
  const { requests, commands } = mockService()
  mount()
  await ready("Correct verified needs")
  expect(screen.getByRole("region", { name: "Report evidence" })).toBeTruthy()
  expect(requests.some(request => request.body?.case_id === first)).toBe(true)
  click("Correct verified needs")
  const dialog = screen.getByRole("dialog", { name: "Correct verified needs" })
  enter("Verified needs (comma-separated)", "")
  const privateReason = "Verified no needs after callback"
  enter("Reason", privateReason)
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
  expect(confirmVoluntaryLogout()).toBe(false)
  expect(confirm).toHaveBeenCalledTimes(1)
  click("Cancel")
  expect(within(dialog).getByDisplayValue(privateReason)).toBeTruthy()
  expect(window.location.href).not.toContain(privateReason)
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(privateReason)
  click("Review action")
  expect(within(dialog).getByText("None recorded", { exact: false })).toBeTruthy()
  click("Confirm action")
  await screen.findByText("Correct verified needs recorded.")
  expect(commands).toHaveLength(1)
  expect(commands[0]).toMatchObject({ case_id: first, scope_id: scope, needs: [], reason: privateReason, version: "scope-version-one" })
})

it("revalidates access and retries a malformed successful response exactly, keeping the receipt on a failed refresh", async () => {
  const { state, hooks, commands, requests } = mockService()
  hooks.write = command => {
    if (commands.length === 1) {
      state.version = "committed-version"
      return response({ kind: command.kind })
    }
    state.failQueue = true
    return response(recorded(command))
  }
  mount()
  await ready("Defer verification")
  click("Defer verification")
  stage("Waiting for an independent report")
  click("Confirm action")
  await ready("Retry exact action")
  const boundary = requests.length
  click("Retry exact action")
  await screen.findByText(/The receipt is confirmed; some refreshed records are unavailable/)
  expect(commands).toHaveLength(2)
  const retry = requests.slice(boundary).findIndex(entry => entry.path.endsWith("/actions"))
  expect(requests.slice(boundary, boundary + retry).map(entry => entry.path)).toEqual([
    "/api/v1/verification/search", `/api/v1/incidents/${first}`,
  ])
  expect(JSON.stringify(commands[0])).toBe(JSON.stringify(commands[1]))
  expect(screen.getByText("Defer verification recorded.")).toBeTruthy()
})

it("compares a winning decision after 409 and requires a renewed confirmation with a new ID", async () => {
  const { state, hooks, commands } = mockService()
  hooks.write = command => {
    if (commands.length > 1) return response(recorded(command))
    state.version = "scope-version-two"
    state.items[0] = row(first, {
      description: "Newly observed road closure", report_version: 2, case_version: 2, verification: "corrected",
      verified_needs: ["shelter"], history: [{ ...recorded(command), kind: "correct", reason: "Another coordinator validated shelter" }],
    })
    return response({}, 409)
  }
  mount()
  await ready("Confirm reported needs")
  click("Confirm reported needs")
  stage("Confirm after checking the source")
  click("Confirm action")
  await ready("Review latest evidence")
  const dialog = screen.getByRole("dialog")
  expect(within(dialog).getByText(/Another coordinator validated shelter/)).toBeTruthy()
  expect(within(dialog).getByText(/Newly observed road closure/)).toBeTruthy()
  expect(commands).toHaveLength(1)
  click("Review latest evidence")
  expect(within(dialog).getByDisplayValue("Confirm after checking the source")).toBeTruthy()
  click("Review action")
  click("Confirm action")
  await screen.findByText("Confirm reported needs recorded.")
  expect(commands[1].action_id).not.toBe(commands[0].action_id)
  expect(commands[1].version).toBe("scope-version-two")
})

it("clears a protected pair draft when one comparison side disappears during conflict recovery", async () => {
  const { state, hooks, commands } = mockService()
  hooks.write = () => {
    state.denyDetails.set(second, 404)
    return response({}, 409)
  }
  mount()
  await ready("Confirm reported needs")
  enter("Comparison case ID", second)
  click("Compare cases")
  await ready("Link cases")
  const comparison = screen.getByRole("region", { name: "Case comparison" })
  expect(within(comparison).getByText("North household")).toBeTruthy()
  click("Link cases")
  stage("Private common incident evidence")
  click("Confirm action")
  await screen.findByText("The requested evidence is no longer available. The action draft was cleared.")
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.queryByText("North household")).toBeNull()
  expect(screen.queryByText("Private common incident evidence")).toBeNull()
  expect(commands[0]).toMatchObject({ case_id: first, other_id: second })
  expect(confirmVoluntaryLogout()).toBe(true)
})

it("clears scopes, queue and evidence on forced expiry", async () => {
  const { hooks } = mockService()
  hooks.write = () => response({}, 401)
  const unauthorized = mount()
  await ready("Request clarification")
  click("Request clarification")
  enter("Clarification question", "Private follow-up question")
  click("Review action")
  click("Confirm action")
  await screen.findByText("Access changed. Protected evidence and drafts were cleared.")
  expect(unauthorized).toHaveBeenCalledExactlyOnceWith(401)
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.queryByLabelText("Review scope")).toBeNull()
  expect(screen.queryByText("Private follow-up question")).toBeNull()
  expect(screen.queryByText("Request at east entrance")).toBeNull()
})

it("uses the authoritative policy preview and sends the same reviewed policy command", async () => {
  const { requests, commands } = mockService()
  mount("alerts", `?scope=${scope}&filter=overdue`)
  await ready("Edit policy")
  expect(screen.getByText(/No policy is configured/)).toBeTruthy()
  expect(requests.find(request => request.path.endsWith("/priority/search"))?.body?.filter).toBe("overdue")
  click("Edit policy")
  enter("Stale interval (minutes)", "60")
  enter("Level name 1", "Routine")
  enter("Follow-up minutes 1", "10")
  enter("Escalation minutes 1", "5")
  enter("Reason", "Scoped exercise policy")
  click("Preview policy impact")
  await ready("Confirm action")
  expect(screen.getByText("Affected cases")).toBeTruthy()
  expect(screen.getByText("Overdue in preview")).toBeTruthy()
  expect(commands).toHaveLength(0)
  click("Confirm action")
  await screen.findByText("Edit policy recorded.")
  expect(commands[0]).toEqual(requests.find(request => request.path.endsWith("/preview"))?.body)
  expect(commands[0].policy).toEqual(policy)
})

it("retries an uncertain committed policy against its original version and action ID", async () => {
  const { state, hooks, commands, requests } = mockService()
  hooks.write = command => {
    if (commands.length === 1) {
      state.policy = policy
      state.version = "policy-committed"
      return response({})
    }
    return response(recorded(command))
  }
  mount("alerts")
  await ready("Edit policy")
  click("Edit policy")
  enter("Stale interval (minutes)", "60")
  enter("Level name 1", "Routine")
  enter("Follow-up minutes 1", "10")
  enter("Escalation minutes 1", "5")
  enter("Reason", "Use this scope policy")
  click("Preview policy impact")
  await ready("Confirm action")
  click("Confirm action")
  await ready("Retry exact action")
  const boundary = requests.length
  click("Retry exact action")
  await screen.findByText("Edit policy recorded.")
  expect(requests[boundary]).toMatchObject({ path: "/api/v1/priority/search", body: { scope_id: scope } })
  expect(commands).toHaveLength(2)
  expect(commands[1]).toEqual(commands[0])
  expect(requests.filter(entry => entry.path.endsWith("/preview"))).toHaveLength(1)
})

it("leaves verification available without exposing comparison controls to a reviewer without the association grant", async () => {
  mockService()
  mount("verification", undefined, ["incident:read", "incident:verify"])
  await ready("Confirm reported needs")
  expect(screen.queryByRole("region", { name: "Case associations" })).toBeNull()
  expect(screen.queryByLabelText("Comparison case ID")).toBeNull()
})

it.each([
  { permissions: ["incident:alert-manage"], alert: true, priority: false, policy: false },
  { permissions: ["incident:alert-manage", "incident:priority-policy"], alert: true, priority: false, policy: true },
  { permissions: ["incident:priority-change"], alert: false, priority: true, policy: false },
])("gates each alert workspace control independently: $permissions", async grants => {
  const { state } = mockService()
  state.policy = policy
  state.items[0] = row(first, {
    rank: 1, effective_rank: 1, override_position: 1, urgency: "Routine", alert_id: second,
  })
  mount("alerts", undefined, ["incident:read", ...grants.permissions])
  await screen.findByRole("region", { name: "Follow-up status" })
  for (const [name, visible] of [
    ["Edit policy", grants.policy], ["Confirm urgency", grants.priority], ["Move queue position", grants.priority],
    ["Withdraw override", grants.priority], ["Acknowledge alert", grants.alert], ["Escalate alert", grants.alert],
    ["Record follow-up", grants.alert],
  ] as const) {
    expect(!!screen.queryByRole("button", { name })).toBe(visible)
  }
})

it("never rebases a follow-up draft onto a replacement alert after a conflict", async () => {
  const { state, hooks, commands } = mockService()
  state.items[0] = row(first, { alert_id: second })
  hooks.write = command => {
    if (commands.length !== 1) return response(recorded(command))
    state.items[0] = row(first, { alert_id: report })
    state.version = "replacement-alert-version"
    return response({}, 409)
  }
  mount("alerts")
  await ready("Record follow-up")
  click("Record follow-up")
  stage("Finished a callback on the old alert")
  click("Confirm action")
  await screen.findByText(/The reviewed alert is no longer current/)
  const dialog = screen.getByRole("dialog")
  expect(within(dialog).getByText("Finished a callback on the old alert")).toBeTruthy()
  expect(within(dialog).queryByRole("button", { name: "Review latest evidence" })).toBeNull()
  expect(within(dialog).queryByRole("button", { name: "Confirm action" })).toBeNull()
  expect(commands).toHaveLength(1)
  expect(commands[0]).toMatchObject({ alert_id: second, version: "scope-version-one" })
  click("Close outdated action")
  await ready("Record follow-up")
  click("Record follow-up")
  expect((screen.getByLabelText("Reason") as HTMLTextAreaElement).value).toBe("")
  stage("Reviewed and followed up the replacement alert")
  click("Confirm action")
  await screen.findByText("Record follow-up recorded.")
  expect(commands[1]).toMatchObject({ alert_id: report, version: "replacement-alert-version" })
  expect(commands[1].action_id).not.toBe(commands[0].action_id)
})

it("uses the direct active alert timing and actual effective-rank transitions", async () => {
  const { state } = mockService()
  const older = "2026-12-28T10:32:00Z"
  const detected = "2026-12-28T10:36:00Z"
  const event = { actor_id: report, case_id: first, other_id: null, at: date, reason: "Test queue position" }
  state.items[0] = row(first, {
    alert_id: report, alert_due_at: older, detected_at: detected, due_at: date,
    history: [
      { ...event, action_id: "move", kind: "override", details: { position: 2, base_rank: 5, previous_effective_rank: 4, effective_rank: 3 } },
      { ...event, action_id: "withdraw", kind: "withdraw", details: { previous_position: 2, previous_effective_rank: 3, effective_rank: 5 } },
    ],
  })
  mount("alerts")
  const followup = await screen.findByRole("region", { name: "Follow-up status" })
  expect(within(followup).getByText("13 min")).toBeTruthy()
  expect(within(followup).getByText("2026-12-28 10:36:00 UTC")).toBeTruthy()
  expect(screen.getByText("Queue position: 4 → 3")).toBeTruthy()
  expect(screen.getByText("Queue position: 3 → 5")).toBeTruthy()
  state.items[0] = { ...state.items[0], alert_due_at: null, detected_at: null }
  click("Refresh queue")
  await waitFor(() => expect(within(followup).queryByText("13 min")).toBeNull())
  expect(within(followup).getByText("Unknown")).toBeTruthy()
})

it("labels both sources and values behind a flagged discrepancy", async () => {
  const { state, requests } = mockService()
  state.items[0] = row(first, { flags: ["medical_status_conflict"] })
  const source = { case_id: first, report_id: report, report_version: 1, household_id: scope, household_label: "Same household", created_at: date, received_at: date }
  state.rules = [{
    rule: "medical_status_conflict", rule_version: 1, observed_at: date, source,
    other_source: { ...source, case_id: second, report_id: second, report_version: 2 },
    values: { current: "yes", other: "no" },
  }]
  mount()
  await screen.findByText("Medical status conflict")
  expect(screen.getByText("· Rule v1")).toBeTruthy()
  expect(screen.getAllByText("Compared source:").some(label => label.parentElement?.textContent?.includes(second))).toBe(true)
  expect(screen.getByText("no")).toBeTruthy()
  expect(requests.find(request => request.path.endsWith("/verification/evidence"))?.body).toEqual({ scope_id: scope, case_id: first })
})

it("uses the ranked scope bounds and preserves the current open alert reference on acknowledgement", async () => {
  const { state, hooks, commands } = mockService()
  state.policy = policy
  state.items[0] = row(first, { rank: 1, effective_rank: 1, alert_id: second, due_at: date, urgency: "Routine", escalated: true })
  hooks.write = command => {
    if (command.kind === "acknowledge") state.items[0] = { ...state.items[0], acknowledged: true }
    return response(recorded(command))
  }
  mount("alerts")
  await ready("Move queue position")
  click("Move queue position")
  enter("New queue position", "2")
  stage("Review the proposed move")
  await screen.findByText("Choose a position from 1 to 1 in the current ranked queue.")
  expect(screen.queryByRole("button", { name: "Confirm action" })).toBeNull()
  expect(commands).toHaveLength(0)
  vi.spyOn(window, "confirm").mockReturnValue(true)
  click("Cancel")
  click("Acknowledge alert")
  stage("Callback is still pending")
  click("Confirm action")
  await screen.findByText("Acknowledge alert recorded.")
  await ready("Record follow-up")
  expect(commands[0]).toMatchObject({ case_id: first, alert_id: second, kind: "acknowledge" })
  const followup = screen.getByRole("region", { name: "Follow-up status" })
  expect(within(followup).getByText("Overdue", { exact: true })).toBeTruthy()
  expect(within(followup).getByText("Acknowledged", { exact: true })).toBeTruthy()
})

it("ignores a superseded search response and never puts private search text in a URL", async () => {
  const { hooks, requests } = mockService()
  let resolvePrevious: (response: Response) => void = () => { throw new Error("Expected earlier search to have started") }
  hooks.search = body => {
    if (body.search !== "private first query") return
    return new Promise(resolve => { resolvePrevious = resolve })
  }
  mount("verification", `?scope=${scope}`)
  await ready(`Open case ${first}`)
  enter("Search cases", "private first query")
  click("Search")
  enter("Search cases", "second query")
  click("Search")
  await ready(`Open case ${first}`)
  await act(async () => resolvePrevious(response({
    items: [row(first, { description: "Obsolete private evidence" })], total: 1, page: 1, page_size: 25,
    version: "earlier", observed_at: date, policy: null, last_sweep: null, policy_history: [],
  })))
  expect(screen.queryByText("Obsolete private evidence")).toBeNull()
  const previous = requests.find(entry => entry.body?.search === "private first query")
  expect(previous?.init?.signal?.aborted).toBe(true)
  expect(previous?.path).toBe("/api/v1/verification/search")
})

it("retains a draft when the browser Back discard prompt is cancelled", async () => {
  mockService()
  window.history.replaceState({ idx: 0 }, "", "/coordinator/alerts")
  const currentPath = `/coordinator/verification?scope=${scope}&case=${first}`
  window.history.pushState({ idx: 1 }, "", currentPath)
  render(<BrowserRouter><Coordination mode="verification" permissions={allPermissions} onUnauthorized={vi.fn()} /></BrowserRouter>)
  await ready("Defer verification")
  click("Defer verification")
  enter("Reason", "Keep this draft on Back")
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
  await act(async () => window.history.back())
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe(currentPath))
  expect(screen.getByDisplayValue("Keep this draft on Back")).toBeTruthy()
})
