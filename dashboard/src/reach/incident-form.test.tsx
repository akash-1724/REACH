// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { SyntheticSOS } from "./incident-form"
import type { CorrectionDetail } from "./incident-form-model"

const caseId = "953f4f2f-f609-4044-95fc-258b025d3180"
const reportId = "b25d4510-a0a9-46a0-b4db-560705105d0f"
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const current: CorrectionDetail = {
  id: caseId,
  report_id: reportId,
  case_version: 4,
  report_version: 2,
  can_correct: true,
  current: {
    payload: {
      description: "Previous distress description",
      categories: ["medical_assistance"],
      people_count: 2,
      location: { latitude: 1, longitude: 2, confirmed: true },
      metadata: { reporter_type: "caregiver", relationship: "Unknown", emergency_type: "Flood", source: "Phone" },
    },
  },
}

function mount(props: React.ComponentProps<typeof SyntheticSOS> = {}) {
  return render(<MemoryRouter><SyntheticSOS {...props} /></MemoryRouter>)
}

function enter(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } })
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }))
}

async function fillDraft() {
  await screen.findByRole("button", { name: "Review report" })
  enter("Reporter type", "caregiver")
  enter("Reported source", "Phone")
  enter("Emergency type", "Flood")
  enter("Distress description", "Synthetic assistance")
  fireEvent.click(screen.getByLabelText("Medical assistance"))
  enter("People count", "2")
  enter("Latitude", "1")
  enter("Longitude", "2")
  fireEvent.click(screen.getByLabelText("Confirm location"))
}

function posted(init?: RequestInit) {
  return JSON.parse(String(init?.body))
}

function receipt(init?: RequestInit, overrides: Record<string, unknown> = {}) {
  const body = posted(init)
  return json({
    message_id: body.message_id,
    report_id: body.report_id,
    report_version: body.report_version,
    case_id: caseId,
    case_version: (body.expected_case_version ?? 0) + 1,
    received_at: "2026-12-28T10:30:00.654321+00:00",
    ...overrides,
  }, 201)
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("requires backend creation eligibility even if the synthetic channel is enabled", async () => {
  const fetch = vi.fn().mockResolvedValue(json({ can_create: false, synthetic_intake_enabled: true }))
  vi.stubGlobal("fetch", fetch)
  mount()
  await screen.findByText("Synthetic intake is unavailable.")
  expect(screen.queryByRole("button", { name: "Review report" })).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][0]).toBe("/api/v1/incidents?page_size=1")
})

it("reviews assisted reports and explicit unknown needs, and reconfirms changed coordinates", async () => {
  const fetch = vi.fn((_: string, init?: RequestInit) => Promise.resolve(init?.method === "POST" ? receipt(init) : json({ can_create: true })))
  vi.stubGlobal("fetch", fetch)
  mount()
  await fillDraft()
  enter("Latitude", "2.5")
  click("Review report")
  expect(screen.getByText("Enter the caregiver relationship or Unknown.")).toBeTruthy()
  expect(screen.getByText("Confirm the manually entered coordinates.")).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(1)
  enter("Caregiver relationship", "Unknown")
  enter("Mobility", "yes")
  enter("Accuracy (metres)", "0")
  fireEvent.click(screen.getByLabelText("Confirm location"))
  click("Review report")
  expect(screen.getByRole("heading", { name: "Review synthetic incident" })).toBeTruthy()
  expect(screen.getAllByText("Unknown").length).toBeGreaterThan(1)
  expect(screen.getByText("Yes")).toBeTruthy()
  click("Edit report")
  expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("2.5")
  click("Review report")
  click("Submit synthetic SOS")
  await screen.findByText("Receipt confirmed")
  expect(posted(fetch.mock.calls[1][1])).toMatchObject({
    schema_version: 2,
    report_version: 1,
    payload: {
      location: { latitude: 2.5, longitude: 2, confirmed: true },
      metadata: { relationship: "Unknown", medical: "unknown", mobility: "yes", accuracy_m: 0 },
    },
  })
  expect(screen.getByRole("link", { name: "View incident" }).getAttribute("href")).toBe(`/coordinator/incidents/${caseId}`)
  expect(screen.getByText(/does not signify rescue acceptance/)).toBeTruthy()
})

it("guards cancellation of an in-memory draft and avoids duplicate confirmation", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true)
  const onCancel = vi.fn()
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ can_create: true })))
  mount({ onCancel })
  await fillDraft()
  click("Cancel")
  expect(onCancel).not.toHaveBeenCalled()
  expect((screen.getByLabelText("Distress description") as HTMLTextAreaElement).value).toBe("Synthetic assistance")
  const unload = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(unload)
  expect(unload.defaultPrevented).toBe(true)
  click("Cancel")
  expect(onCancel).toHaveBeenCalledTimes(1)
  expect(confirm).toHaveBeenCalledTimes(2)
})

it("times out once, disables duplicate submits, and retries exactly the reviewed envelope", async () => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(json({ can_create: true }))
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockImplementationOnce(async (_, init) => receipt(init))
  vi.stubGlobal("fetch", fetch)
  mount()
  await fillDraft()
  enter("Caregiver relationship", "Son")
  click("Review report")
  vi.useFakeTimers()
  click("Submit synthetic SOS")
  const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Submitting…" })
  expect(submit.disabled).toBe(true)
  fireEvent.click(submit)
  expect(fetch).toHaveBeenCalledTimes(2)
  await act(() => vi.advanceTimersByTimeAsync(15_000))
  expect(fetch.mock.calls[1][1]?.signal?.aborted).toBe(true)
  vi.useRealTimers()
  expect(screen.getByRole("heading", { name: "Awaiting confirmation" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Edit report" })).toBeNull()
  click("Retry submission")
  await screen.findByText("Receipt confirmed")
  expect(fetch.mock.calls[1][0]).toBe("/api/v1/sos/synthetic/messages")
  expect(fetch.mock.calls[2][1]?.body).toBe(fetch.mock.calls[1][1]?.body)
})

it.each([
  ["unreadable JSON", () => new Response("<!doctype html>", { status: 201 })],
  ["different message", (init?: RequestInit) => receipt(init, { message_id: caseId })],
  ["missing case ID", (init?: RequestInit) => receipt(init, { case_id: null })],
  ["different case version", (init?: RequestInit) => receipt(init, { case_version: 2 })],
  ["invalid receipt date", (init?: RequestInit) => receipt(init, { received_at: "2026-02-30T00:00:00Z" })],
  ["missing receipt offset", (init?: RequestInit) => receipt(init, { received_at: "2026-12-28T00:00:00" })],
] as const)("keeps delivery unconfirmed for %s", async (_, invalidResponse) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(json({ can_create: true }))
    .mockImplementationOnce(async (_, init) => invalidResponse(init))
  vi.stubGlobal("fetch", fetch)
  mount()
  await fillDraft()
  enter("Caregiver relationship", "Unknown")
  click("Review report")
  click("Submit synthetic SOS")
  await screen.findByRole("heading", { name: "Awaiting confirmation" })
  expect(screen.queryByText("Receipt confirmed")).toBeNull()
})

it("preserves a rejected draft and keeps its report ID after editing and reviewing again", async () => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(json({ can_create: true }))
    .mockResolvedValueOnce(json({}, 422))
    .mockImplementationOnce(async (_, init) => receipt(init))
  vi.stubGlobal("fetch", fetch)
  mount()
  await fillDraft()
  enter("Caregiver relationship", "Unknown")
  click("Review report")
  click("Submit synthetic SOS")
  await screen.findByText(/service rejected/)
  expect((screen.getByLabelText("Distress description") as HTMLTextAreaElement).value).toBe("Synthetic assistance")
  enter("Distress description", "Updated report")
  click("Review report")
  click("Submit synthetic SOS")
  await screen.findByText("Receipt confirmed")
  const first = posted(fetch.mock.calls[1][1])
  const next = posted(fetch.mock.calls[2][1])
  expect(next.message_id).not.toBe(first.message_id)
  expect(next.report_id).toBe(first.report_id)
  expect(next.payload.description).toBe("Updated report")
})

it("clears protected draft values on lost access without starting another write", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json({ can_create: true })).mockResolvedValueOnce(json({}, 403))
  const onUnauthorized = vi.fn()
  vi.stubGlobal("fetch", fetch)
  mount({ onUnauthorized })
  await fillDraft()
  enter("Caregiver relationship", "Unknown")
  click("Review report")
  await act(async () => click("Submit synthetic SOS"))
  await screen.findByText("Synthetic intake is unavailable.")
  expect(onUnauthorized).toHaveBeenCalledWith(403)
  expect(screen.queryByText("Synthetic assistance")).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
  const unload = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(unload)
  expect(unload.defaultPrevented).toBe(false)
})

it("does not show the correction draft when the scoped detail denies eligibility", () => {
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  mount({ correction: { ...current, can_correct: false } })
  expect(screen.getByText("Synthetic correction is unavailable.")).toBeTruthy()
  expect(screen.queryByLabelText("Distress description")).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

it("preserves untouched current fields and requires choices for each overlapping edit before renewed review", async () => {
  const latest = {
    ...current,
    report_version: 3,
    case_version: 5,
    current: {
      payload: {
        ...current.current.payload,
        description: "Competing change",
        contact: "Current coordination line",
        location: { latitude: 4, longitude: 5, confirmed: true },
        metadata: { ...current.current.payload.metadata, hazards: "Fast water", mobility: "no", source: "Radio" },
      },
    },
  }
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(json({}, 409))
    .mockResolvedValueOnce(json({}, 503))
    .mockResolvedValueOnce(json(latest))
    .mockImplementationOnce(async (_, init) => receipt(init))
  vi.stubGlobal("fetch", fetch)
  const onSaved = vi.fn()
  mount({ correction: current, onSaved })
  enter("Distress description", "My correction")
  enter("Hazards", "Downed tree")
  enter("Reported source", " Radio ")
  enter("Medical", "yes")
  enter("Latitude", "1.00")
  fireEvent.click(screen.getByLabelText("Confirm location"))
  click("Review report")
  expect(screen.getByText("Explain why you are correcting this report.")).toBeTruthy()
  enter("Correction reason", "Update the description")
  click("Review report")
  click("Submit synthetic correction")
  await screen.findByText("Could not reload the incident. Your draft is still here.")
  expect(onSaved).not.toHaveBeenCalled()
  expect(screen.queryByRole("button", { name: "Submit synthetic correction" })).toBeNull()
  expect(fetch.mock.calls[1][0]).toBe(`/api/v1/incidents/${caseId}`)
  click("Reload current incident")
  const overlaps = await screen.findByRole("region", { name: "Overlapping changes" })
  expect(within(overlaps).getByText("Competing change")).toBeTruthy()
  expect(within(overlaps).getByText("My correction")).toBeTruthy()
  expect(within(overlaps).getByText("Fast water")).toBeTruthy()
  expect(within(overlaps).getByText("Downed tree")).toBeTruthy()
  expect(screen.queryByLabelText("Resolve Reported source")).toBeNull()
  expect(screen.queryByLabelText("Resolve Latitude")).toBeNull()
  const continueEditing = screen.getByRole<HTMLButtonElement>("button", { name: "Continue editing draft" })
  expect(continueEditing.disabled).toBe(true)
  enter("Resolve Distress description", "draft")
  expect(continueEditing.disabled).toBe(true)
  enter("Resolve Hazards", "current")
  expect(continueEditing.disabled).toBe(false)
  click("Continue editing draft")
  expect((screen.getByLabelText("Distress description") as HTMLTextAreaElement).value).toBe("My correction")
  expect((screen.getByLabelText("Contact") as HTMLInputElement).value).toBe("Current coordination line")
  expect((screen.getByLabelText("Confirm location") as HTMLInputElement).checked).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(3)
  fireEvent.click(screen.getByLabelText("Confirm location"))
  click("Review report")
  click("Submit synthetic correction")
  await screen.findByText("Receipt confirmed")
  expect(onSaved).toHaveBeenCalledTimes(1)
  const first = posted(fetch.mock.calls[0][1])
  expect(first).toMatchObject({ report_id: reportId, report_version: 3, expected_case_version: 4, correction_reason: "Update the description" })
  const second = posted(fetch.mock.calls[3][1])
  expect(second).toMatchObject({
    report_id: reportId, report_version: 4, expected_case_version: 5,
    correction_reason: "Update the description",
    payload: {
      description: "My correction",
      contact: "Current coordination line",
      location: { latitude: 4, longitude: 5 },
      metadata: { hazards: "Fast water", medical: "yes", mobility: "no", source: "Radio" },
    },
  })
  expect(second.message_id).not.toBe(first.message_id)
})

it("times out stalled conflict reloads, then enables retry and cancel without sending again", async () => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(json({}, 409))
    .mockImplementation(() => new Promise(() => {}))
  const onCancel = vi.fn()
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true)
  vi.stubGlobal("fetch", fetch)
  mount({ correction: current, onCancel })
  enter("Distress description", "My correction")
  enter("Correction reason", "Update the description")
  fireEvent.click(screen.getByLabelText("Confirm location"))
  click("Review report")
  vi.useFakeTimers()
  await act(async () => click("Submit synthetic correction"))
  const reload = screen.getByRole<HTMLButtonElement>("button", { name: "Reload current incident" })
  const cancel = screen.getByRole<HTMLButtonElement>("button", { name: "Cancel" })
  expect(reload.disabled).toBe(true)
  expect(cancel.disabled).toBe(true)
  await act(() => vi.advanceTimersByTimeAsync(15_000))
  expect(screen.getByRole("alert").textContent).toContain("Reloading the incident timed out.")
  expect(fetch.mock.calls[1][1]?.signal?.aborted).toBe(true)
  expect(reload.disabled).toBe(false)
  click("Reload current incident")
  await act(() => vi.advanceTimersByTimeAsync(15_000))
  expect(fetch.mock.calls[2][1]?.signal?.aborted).toBe(true)
  expect(cancel.disabled).toBe(false)
  click("Cancel")
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(onCancel).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
})
