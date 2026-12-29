// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { IncidentDetail, IncidentDirectory } from "./live-incidents"
import { IncidentMemory } from "./incident-memory"
import { IncidentContext, emptySelection } from "./incident-context"
import { useContext } from "react"
import { age } from "./incident-data"

const path = "/coordinator/incidents"
const first = "2026-01-01T23:55:00Z"
const row = {
  id: "case-1",
  report_id: "report-1",
  report_version: 2,
  case_version: 2,
  first_received_at: first,
  received_at: "2026-01-02T00:04:00Z",
  delivery_status: "received",
  team_acceptance_status: "not_assigned",
  rescue_progress: "not_started",
  synthetic: true,
  categories: ["medical_assistance"],
  people_count: 2,
}
const list = {
  items: [row],
  total: 26,
  page: 1,
  page_size: 25,
  can_create: true,
  newly_received: 0,
  period_start: "2026-01-02",
  period_end: "2026-01-03",
  observed_at: "2026-01-02T00:05:00Z",
}
const original = {
  report_version: 1,
  actor_id: "actor",
  channel: "synthetic",
  created_at: "2026-01-01T23:50:00Z",
  received_at: first,
  payload: {
    description: "Need help",
    categories: row.categories,
    people_count: 2,
    location: { latitude: 1, longitude: 2, confirmed: true },
  },
}
const detail = {
  ...row,
  can_correct: false,
  original,
  current: {
    ...original,
    report_version: 2,
    payload: { ...original.payload, description: "Updated", metadata: { source: "phone", medical: "yes" } },
  },
  verified_needs: [],
  history: [
    {
      id: "event-1",
      actor_id: "actor",
      occurred_at: first,
      kind: "conflict",
      case_version: 1,
      reason: "stale version",
    },
  ],
}
const getBody = (options: RequestInit) => JSON.parse(String(options.body))
const editable = {
  ...detail,
  can_correct: true,
  current: {
    ...detail.current,
    payload: {
      ...detail.current.payload,
      metadata: { reporter_type: "individual", source: "Phone", emergency_type: "Flood" },
    },
  },
}
async function submitCorrection() {
  fireEvent.click(await screen.findByText("Correct report"))
  fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: "New information" } })
  fireEvent.click(screen.getByLabelText("Confirm location"))
  fireEvent.click(screen.getByText("Review report"))
  fireEvent.click(await screen.findByText("Submit synthetic correction"))
}
it.each(["write denial", "comparison denial", "eligibility loss"])(
  "clears parent and selection after %s",
  async (mode) => {
    let reads = 0
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith("search")) return Response.json(list)
      if (init.method === "POST") return new Response(null, { status: mode === "write denial" ? 404 : 409 })
      if (++reads === 1) return Response.json(editable)
      if (mode === "eligibility loss") return Response.json({ ...editable, can_correct: false })
      return new Response(null, { status: 404 })
    })
    vi.stubGlobal("fetch", fetch)
    mount()
    fireEvent.change(await screen.findByLabelText("Search incidents"), { target: { value: "private" } })
    fireEvent.click(await screen.findByText("View"))
    expect(screen.getByTestId("url").dataset.selected).toBe(row.id)
    await submitCorrection()
    await screen.findByText("Incident not found.")
    expect(screen.getByTestId("url").dataset.selected).toBe(emptySelection.selected)
    expect(screen.getByTestId("url").dataset.search).toBe(emptySelection.search)
    expect(screen.queryByText("Cancel")).toBeNull()
    expect(screen.queryByText("Correct report")).toBeNull()
    expect(screen.queryByText("Description: Updated")).toBeNull()
    const previous = reads
    fireEvent.click(screen.getByText("Try again"))
    await waitFor(() => expect(reads).toBe(previous + 1))
    if (mode === "eligibility loss") await screen.findByText("Original report")
    else await screen.findByText("Incident not found.")
    expect(screen.queryByText("Correct report")).toBeNull()
  }
)
it.each([408, 429, 503, "partial", "wrong case", "missing eligibility"])(
  "retains a committed correction receipt through %s and only retries GET",
  async (status) => {
    const id = "12345678-1234-4333-8111-123456789abc"
    const data = { ...editable, id }
    let reads = 0
    let writes = 0
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        if (init.method === "POST") {
          writes++
          return Response.json(
            { ...getBody(init), case_id: id, case_version: 3, received_at: first },
            { status: 201 }
          )
        }
        reads++
        if (reads === 1) return Response.json(data)
        if (reads === 2) {
          if (status === "partial") return Response.json({ original: {}, current: {} })
          if (status === "wrong case") return Response.json(editable)
          if (status === "missing eligibility") return Response.json({ ...data, can_correct: undefined })
          return new Response(null, { status: Number(status) })
        }
        return Response.json({ ...data, case_version: 3, report_version: 3, current: { ...data.current, report_version: 3 } })
      })
    )
    mount(`${path}/${id}`)
    await submitCorrection()
    const retry = await screen.findByText("Retry loading incident")
    expect(screen.getByLabelText("Synthetic receipt").textContent).toContain(id)
    expect(screen.queryByText("Original report")).toBeNull()
    fireEvent.click(retry)
    fireEvent.click(await screen.findByText("View incident"))
    await screen.findByText(`Case ${id} · v3`)
    expect({ reads, writes }).toEqual({ reads: 3, writes: 1 })
  }
)
function Location() {
  const [memory] = useContext(IncidentContext)!
  return <output data-testid="url" data-selected={memory.selected} data-search={memory.search}>{useLocation().search}</output>
}
function mount(url = path) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <IncidentMemory>
        <Location />
        <Routes>
          <Route path={path} element={<IncidentDirectory canSynthetic />} />
          <Route path={path + "/:id"} element={<IncidentDetail canSynthetic />} />
        </Routes>
      </IncidentMemory>
    </MemoryRouter>
  )
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it("distinguishes failure, unfiltered empty and filtered empty, without unsupported operations", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockImplementation(() => Response.json({ ...list, items: [], total: 0, can_create: false }))
  vi.stubGlobal("fetch", fetch)
  mount()
  fireEvent.click(await screen.findByText("Try again"))
  await screen.findByText("No incidents received")
  expect(screen.queryByText(/Add incident|priority queue/i)).toBeNull()
  fireEvent.change(screen.getByLabelText("Search incidents"), { target: { value: "private" } })
  await screen.findByText("No matching records")
  expect(fetch.mock.calls.at(-1)![0]).toBe("/api/v1/incidents/search")
  expect(getBody(fetch.mock.calls.at(-1)![1]).search).toBe("private")
  expect(screen.getByTestId("url").textContent).not.toContain("private")
})
it("reports incomplete overdue evaluation without implying zero matching incidents",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:409})))
  mount(path+"?overdue=yes")
  await screen.findByText(/Overdue results are unavailable/)
  expect(screen.queryByText("No matching records")).toBeNull()
  expect(screen.getByRole("button",{name:"Try again"})).toBeTruthy()
})
it("preserves combined filters on drill-down and explains changed group membership on return", async () => {
  let reads=0
  const fetch=vi.fn(async (url:string, init:RequestInit) => {
    if(!url.endsWith("search")) return Response.json(detail)
    const body=getBody(init)
    reads++
    const members=reads>2?[row.id,"case-2"]:[row.id]
    return Response.json({...list,total:1,source_count:members.length,awaiting_verification:1,overdue:1,
      urgencies:["Urgent"],snapshot:String(reads),items:[{...row,coordination:{
        members,anchor_id:row.id,verification:body.verification,urgency:"Urgent",effective_rank:1,
        alert_id:"condition",escalated:true}}]})
  })
  vi.stubGlobal("fetch",fetch)
  mount(path+"?verification=pending&urgency=Urgent&overdue=yes")
  fireEvent.click(await screen.findByRole("button",{name:"Awaiting verification 1"}))
  await screen.findByText(/Incidents changed since/)
  expect(getBody(fetch.mock.calls.at(-1)![1])).toMatchObject({verification:"pending",initial_review:true,urgency:"Urgent",overdue:true})
  fireEvent.click(screen.getByText("View"))
  fireEvent.click(await screen.findByText("Back to incidents"))
  await screen.findByText(/linked reports or queue position changed/)
  expect((screen.getByLabelText("Select case-1") as HTMLInputElement).checked).toBe(true)
  expect(screen.getByText("Escalated")).toBeTruthy()
})
it("pages, resets controls and drills into the server UTC period without resetting first receipt", async () => {
  const fetch = vi.fn(async (_url: string, options: RequestInit) =>
    Response.json({ ...list, page: getBody(options).page })
  )
  vi.stubGlobal("fetch", fetch)
  mount()
  await screen.findByText("10 min")
  fireEvent.click(screen.getByRole("button", { name: "Next" }))
  await screen.findByText("Page 2 · 26 results")
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: "evacuation" } })
  await screen.findByText("Page 1 · 26 results")
  fireEvent.click(screen.getByRole("button", { name: /Newly received 0/ }))
  await screen.findByText("Page 1 · 26 results")
  fireEvent.change(screen.getByLabelText("Delivery"), { target: { value: "received" } })
  await waitFor(() =>
    expect(getBody(fetch.mock.calls.at(-1)![1])).toMatchObject({
      category: "evacuation",
      delivery: "received",
      from_date: "2026-01-02",
      to_date: "2026-01-03",
      page: 1,
    })
  )
  expect(age("", first)).toBe("Unknown")
  expect(age(list.observed_at, first)).toBe("Unknown")
})
it("shows an open-ended first receipt period and keeps its unbounded end", async () => {
  const fetch = vi.fn(async () => Response.json({ ...list, period_end: null }))
  vi.stubGlobal("fetch", fetch)
  mount(path + "?from=2026-01-02")
  expect(screen.getByText("Loading incidents…")).toBeTruthy()
  fireEvent.click(await screen.findByRole("button", { name: /From 2026-01-02 UTC/ }))
  expect(screen.getByTestId("url").textContent).toBe("?from=2026-01-02")
  expect(
    screen.getByText(/Counts for incidents awaiting verification.*unavailable/).closest("button,a")
  ).toBeNull()
})
it("ignores superseded results and timestamps a failed refresh", async () => {
  let finish!: (value: Response) => void
  const fetch = vi
    .fn()
    .mockReturnValueOnce(
      new Promise<Response>((r) => {
        finish = r
      })
    )
    .mockResolvedValueOnce(Response.json(list))
    .mockRejectedValueOnce(new Error("offline"))
  vi.stubGlobal("fetch", fetch)
  mount()
  fireEvent.change(screen.getByLabelText("Search incidents"), { target: { value: "case" } })
  await screen.findByText("case-1")
  finish(Response.json({ ...list, items: [], total: 0 }))
  fireEvent.click(screen.getByText("Refresh"))
  expect((await screen.findByRole("alert")).textContent).toContain("Last confirmed:")
  expect(screen.getByText("case-1")).toBeTruthy()
})
it("restores selection, private location, sorting and page after inspection", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => Response.json(url.endsWith("case-1") ? detail : list))
  )
  mount()
  fireEvent.click(screen.getByText("Filters"))
  fireEvent.change(screen.getByLabelText("Location"), { target: { value: "private-place" } })
  fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "people_count" } })
  fireEvent.click(await screen.findByText("Next"))
  fireEvent.click(await screen.findByRole("checkbox"))
  expect(screen.getByRole("row", { selected: true })).toBeTruthy()
  fireEvent.click(screen.getByText("View"))
  fireEvent.click(await screen.findByText("Back to incidents"))
  await screen.findByText("Page 2 · 26 results")
  expect(screen.getByRole("row", { selected: true })).toBeTruthy()
  expect(screen.getByDisplayValue("private-place")).toBeTruthy()
  expect(screen.getByTestId("url").textContent).toBe("?sort=people_count&page=2")
})
it("keeps linked demand unconfirmed and shows the other case and verified decisions",async()=>{
  const event={action_id:"link",kind:"link",at:first,case_id:"case-2",other_id:row.id,actor_id:"actor",reason:"Shared address",details:{}}
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({...detail,scope_id:"scope",coordination:{
    members:["case-2",row.id],anchor_id:"case-2",verification:"corrected",verified_needs:[],
    history:[event,{...event,action_id:"change",kind:"urgency",details:{previous_urgency:"Routine",urgency:"Immediate"}}]
  }})))
  mount(path+"/case-1")
  await screen.findByText("Verification: Corrected")
  expect(screen.queryByRole("link",{name:"Review information"})).toBeNull()
  fireEvent.keyDown(screen.getByRole("tab",{name:"Assistance Needs"}),{key:"Enter"})
  expect(screen.getByText("None confirmed")).toBeTruthy()
  expect(screen.getByText(/Unconfirmed. Verified needs apply/)).toBeTruthy()
  fireEvent.keyDown(screen.getByRole("tab",{name:"History"}),{key:"Enter"})
  expect(screen.getAllByText("Compared case: case-2")).toHaveLength(2)
  expect(screen.getByText("Urgency: Routine → Immediate")).toBeTruthy()
})
it("keeps current evidence visible when the original receipt is missing", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({...detail, original:null, first_received_at:null})))
  mount(path + "/case-1")
  await screen.findByText("Original report and first service receipt unavailable.")
  expect(screen.getByText("Description: Updated")).toBeTruthy()
})
it("shows active alert timing and the recorded queue movement in incident details", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    ...detail,
    scope_id: "scope",
    observed_at: "2026-12-28T10:45:00Z",
    coordination: {
      members: [row.id], anchor_id: row.id, verification: "confirmed",
      alert_id: "alert", alert_due_at: "2026-12-28T10:32:00Z", detected_at: "2026-12-28T10:36:00Z",
      due_at: "2026-12-28T10:55:00Z",
      history: [{
        action_id: "withdraw", kind: "withdraw", at: first, case_id: row.id, other_id: null, actor_id: "actor",
        reason: "Return to calculated order", details: { previous_effective_rank: 2, effective_rank: 4 },
      }],
    },
  })))
  mount(path + "/case-1")
  await screen.findByText("Detected at: 2026-12-28 10:36:00 UTC")
  expect(screen.getByText("Overdue age: 13 min")).toBeTruthy()
  fireEvent.keyDown(screen.getByRole("tab", { name: "History" }), { key: "Enter" })
  expect(screen.getByText("Queue position: 2 → 4")).toBeTruthy()
})
it("shows separate state labels, original and current evidence, needs and conflict history", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(detail))
  )
  mount(path + "/case-1")
  await screen.findByText("Original report")
  expect(screen.getAllByText("Synthetic").some((el) => el.closest("[data-slot=status-pill]"))).toBe(true)
  for (const text of [
    "Current report",
    "Description: Need help",
    "Description: Updated",
    "Verification: Unknown",
    "Delivery: Received",
    "Assignment: Unassigned",
    "Rescue: Pending",
    "Case: Unknown",
    "phone",
  ])
    expect(screen.getByText(text)).toBeTruthy()
  expect(screen.getAllByText("Created")).toHaveLength(2)
  expect(screen.getAllByText("Received")).toHaveLength(2)
  expect(screen.queryByRole("button", { name: /Correct|Resolve|Rescue/i })).toBeNull()
  for (const [tab, text] of [
    ["Household", "Reported household"],
    ["Assistance Needs", "Verified needs"],
    ["History", "Reason: stale version"],
  ]) {
    fireEvent.keyDown(screen.getByRole("tab", { name: tab }), { key: "Enter" })
    expect(screen.getAllByText(text).length).toBeGreaterThan(0)
  }
})
