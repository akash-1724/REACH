// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { IncidentDetail, IncidentDirectory, SyntheticSOS } from "./live-incidents"

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
const list = { items: [], total: 0, page: 1, page_size: 25, synthetic_intake_enabled: true }
function mount(path: string) { render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/dashboard/incidents" element={<IncidentDirectory canSynthetic />} /><Route path="/dashboard/incidents/synthetic" element={<SyntheticSOS />} /><Route path="/dashboard/incidents/:id" element={<IncidentDetail />} /></Routes></MemoryRouter>) }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
it("loads an empty live directory, filters on the server, and retries errors", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValue(json(list)); vi.stubGlobal("fetch", fetch)
  mount("/dashboard/incidents"); fireEvent.click(await screen.findByRole("button", { name: "Try again" })); await screen.findByText("No incidents found.")
  expect(screen.getByRole("link", { name: "Synthetic SOS" })).toBeTruthy()
  fireEvent.change(screen.getByLabelText("Search incidents"), { target: { value: "case-1" } }); await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).toContain("search=case-1"))
  expect(screen.queryByText(/priority queue/i)).toBeNull()
})
it("requests the next server page and resets pagination when filters change", async () => {
  const fetch = vi.fn(async (url: string) => {
    const query = new URL(url, "http://localhost").searchParams
    return json({ ...list, total: 26, page: Number(query.get("page")) })
  })
  vi.stubGlobal("fetch", fetch)
  mount("/dashboard/incidents")
  fireEvent.click(await screen.findByRole("button", { name: "Next" }))
  await screen.findByText("Page 2 · 26 results")
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: "evacuation" } })
  await screen.findByText("Page 1 · 26 results")
  expect(fetch.mock.calls.at(-1)?.[0]).toContain("category=evacuation")
  fireEvent.change(screen.getByLabelText("Status"), { target: { value: "received" } })
  await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).toContain("status=received"))
})

it("shows original and current data, distinct times and conflict history", async () => {
  const revision = { report_version: 1, actor_id: "actor", created_at: "2025-01-01T00:00:00Z", received_at: "2025-01-02T00:00:00Z", payload: { description: "Need help", categories: ["medical_assistance"], people_count: 2, location: { latitude: 1, longitude: 2, confirmed: true } } }
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ id: "case-1", case_version: 1, delivery_status: "received", team_acceptance_status: "not_assigned", rescue_progress: "not_started", synthetic: true, original: revision, current: revision, verified_needs: [], history: [{ id: "event-1", actor_id: "actor", occurred_at: "2025-01-03T00:00:00Z", kind: "conflict", case_version: 1, reason: "stale version" }] })))
  mount("/dashboard/incidents/case-1"); await screen.findByText("Original report"); expect(screen.getByText("Current report")).toBeTruthy(); expect(screen.getByText("Reason: stale version")).toBeTruthy(); expect(screen.getAllByText(/Created:/)).toHaveLength(2); expect(screen.getAllByText(/Received:/)).toHaveLength(2); expect(screen.queryByRole("button", { name: /rescue/i })).toBeNull()
})
it("validates synthetic intake and retries the exact message after an unavailable response", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json(list)).mockResolvedValueOnce(json({}, 503)).mockImplementationOnce((_url, options) => { const body = JSON.parse(options.body); return Promise.resolve(json({ message_id: body.message_id, report_id: body.report_id, report_version: 1, case_id: "case-1", case_version: 1, received_at: "2025-01-01T00:00:00Z" }, 201)) }); vi.stubGlobal("fetch", fetch)
  mount("/dashboard/incidents/synthetic"); fireEvent.click(await screen.findByRole("button", { name: "Submit synthetic SOS" })); expect(screen.getByRole("alert").textContent).toContain("Complete")
  fireEvent.change(screen.getByLabelText("Distress description"), { target: { value: "Synthetic help" } }); fireEvent.click(screen.getByLabelText("Medical assistance")); fireEvent.change(screen.getByLabelText("People count"), { target: { value: "2" } }); fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "1" } }); fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "2" } }); fireEvent.click(screen.getByLabelText("Confirm location")); fireEvent.click(screen.getByRole("button", { name: "Submit synthetic SOS" }))
  fireEvent.click(await screen.findByRole("button", { name: "Retry submission" })); await screen.findByText("Receipt confirmed"); expect(fetch.mock.calls[1][1].body).toBe(fetch.mock.calls[2][1].body)
})
