import { useEffect, useRef, useState, type FormEvent } from "react"
import { Link, useParams } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

interface Payload { description: string; categories: string[]; people_count: number; location: { latitude: number; longitude: number; confirmed: boolean; label?: string }; household_label?: string; contact?: string }
interface Summary { id: string; report_id: string; report_version: number; case_version: number; created_at: string; received_at: string; delivery_status: string; team_acceptance_status: string; rescue_progress: string; synthetic: boolean; categories: string[] }
interface Revision { report_version: number; created_at: string; received_at: string; actor_id: string; payload: Payload }
interface Detail extends Summary { original: Revision; current: Revision; verified_needs: string[]; history: { id: string; actor_id: string; occurred_at: string; kind: string; case_version: number; reason: string | null }[] }
interface Directory { items: Summary[]; total: number; page: number; page_size: number; synthetic_intake_enabled: boolean }
interface Envelope { schema_version: 1; message_id: string; report_id: string; report_version: 1; created_at: string; payload: Payload }
interface Receipt { message_id: string; report_id: string; report_version: number; case_id: string; case_version: number; received_at: string }

class RequestError extends Error { status: number; constructor(status: number) { super("Request failed"); this.status = status } }
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try { response = await fetch(`/api/v1${path}`, { ...init, credentials: "same-origin", cache: "no-store" }) }
  catch (error) { if (init?.signal?.aborted) throw error; throw new RequestError(503) }
  if (!response.ok) throw new RequestError(response.status)
  try { return await response.json() as T } catch { throw new RequestError(503) }
}
const human = (value: string) => value.replaceAll("_", " ")
const date = (value: string) => new Date(value).toLocaleString()
const categories = [["medical_assistance", "Medical assistance"], ["evacuation", "Evacuation"], ["other", "Other"]] as const

export function IncidentDirectory({ canSynthetic }: { canSynthetic: boolean }) {
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("")
  const [status, setStatus] = useState("")
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [data, setData] = useState<Directory | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setData(null); setError(false)
    const query = new URLSearchParams({ search, category, status, page: String(page), page_size: "25" })
    void request<Directory>(`/incidents?${query}`, { signal: controller.signal }).then(
      (result) => { if (!controller.signal.aborted) setData(result) },
      () => { if (!controller.signal.aborted) setError(true) },
    )
    return () => controller.abort()
  }, [search, category, status, page, retry])
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-semibold">Incidents</h1>{canSynthetic && data?.synthetic_intake_enabled && <Link className="underline" to="/dashboard/incidents/synthetic">Synthetic SOS</Link>}</div>
    <Card><CardHeader><h2 className="font-semibold">Incident directory</h2></CardHeader><CardContent className="grid gap-4">
      <label>Search incidents<Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></label>
      <div className="flex flex-wrap gap-4"><label>Category <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }}><option value="">All categories</option>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Status <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}><option value="">All statuses</option><option value="received">Received</option><option value="not_assigned">Not assigned</option><option value="not_started">Not started</option></select></label></div>
      {error ? <div role="alert">Could not load incidents. <Button onClick={() => setRetry(retry + 1)}>Try again</Button></div> : !data ? <p role="status">Loading incidents…</p> : <>
        {data.items.length === 0 ? <p>No incidents found.</p> : <ul className="grid gap-3">{data.items.map((item) => <li key={item.id} className="rounded-lg border p-3"><Link className="font-semibold underline" to={`/dashboard/incidents/${encodeURIComponent(item.id)}`}>{item.id}</Link>{item.synthetic && <span> · Synthetic</span>}<p>Report {item.report_id} · {item.categories.map(human).join(", ")}</p><p>Delivery: {human(item.delivery_status)} · Team: {human(item.team_acceptance_status)} · Rescue: {human(item.rescue_progress)}</p><p>Created: {date(item.created_at)} · Received: {date(item.received_at)}</p></li>)}</ul>}
        <div className="flex items-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {data.page} · {data.total} results</span><Button variant="outline" disabled={data.page * data.page_size >= data.total} onClick={() => setPage(page + 1)}>Next</Button></div>
      </>}
    </CardContent></Card>
  </>
}

function RevisionView({ title, revision }: { title: string; revision: Revision }) {
  const p = revision.payload
  return <section className="rounded-lg border p-4"><h2 className="font-semibold">{title}</h2><p>Report version: {revision.report_version} · Actor: {revision.actor_id}</p><p>Created: {date(revision.created_at)}</p><p>Received: {date(revision.received_at)}</p><p>Description: {p.description}</p><p>Reporter-confirmed needs: {p.categories.map(human).join(", ")}</p><p>People: {p.people_count}</p><p>Location: {p.location.latitude}, {p.location.longitude} {p.location.label && `(${p.location.label})`} · {p.location.confirmed ? "Confirmed by reporter" : "Not confirmed"}</p>{p.household_label && <p>Household: {p.household_label}</p>}{p.contact && <p>Contact: {p.contact}</p>}</section>
}
export function IncidentDetail() {
  const { id = "" } = useParams()
  const [data, setData] = useState<Detail | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => { const controller = new AbortController(); setData(null); setError(false); void request<Detail>(`/incidents/${encodeURIComponent(id)}`, { signal: controller.signal }).then((result) => { if (!controller.signal.aborted) setData(result) }, () => { if (!controller.signal.aborted) setError(true) }); return () => controller.abort() }, [id, retry])
  return <><Link className="underline" to="/dashboard/incidents">Back to incidents</Link>{error ? <p role="alert">Could not load incident. <Button onClick={() => setRetry(retry + 1)}>Try again</Button></p> : !data ? <p role="status">Loading incident…</p> : <>
    <h1 className="text-3xl font-semibold">Incident {data.id}</h1>{data.synthetic && <p>Synthetic</p>}
    <p>Case version: {data.case_version} · Delivery: {human(data.delivery_status)} · Team acceptance: {human(data.team_acceptance_status)} · Rescue progress: {human(data.rescue_progress)}</p>
    <RevisionView title="Original report" revision={data.original} /><RevisionView title="Current report" revision={data.current} />
    <section><h2 className="font-semibold">Coordinator-verified needs</h2><p>{data.verified_needs.length ? data.verified_needs.map(human).join(", ") : "None"}</p></section>
    <section><h2 className="font-semibold">History</h2>{data.history.length === 0 ? <p>No history.</p> : <ol className="grid gap-2">{data.history.map((event) => <li key={event.id} className="rounded-lg border p-3"><p>{human(event.kind)} · Case version {event.case_version}</p><p>Event {event.id} · Actor {event.actor_id} · {date(event.occurred_at)}</p>{event.reason && <p>Reason: {event.reason}</p>}</li>)}</ol>}</section>
  </>}</>
}

export function SyntheticSOS() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [checkError, setCheckError] = useState(false)
  const [checkRetry, setCheckRetry] = useState(0)
  const [description, setDescription] = useState(""); const [people, setPeople] = useState(""); const [lat, setLat] = useState(""); const [lng, setLng] = useState(""); const [confirmed, setConfirmed] = useState(false); const [selected, setSelected] = useState<string[]>([])
  const [pending, setPending] = useState<Envelope | null>(null); const [receipt, setReceipt] = useState<Receipt | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false)
  useEffect(() => { const c = new AbortController(); setCheckError(false); setEnabled(null); void request<Directory>("/incidents?search=&category=&status=&page=1&page_size=25", { signal: c.signal }).then((d) => setEnabled(d.synthetic_intake_enabled), () => { if (!c.signal.aborted) setCheckError(true) }); return () => c.abort() }, [checkRetry])
  const inFlight = useRef(false)
  async function send(envelope: Envelope) { inFlight.current = true; setBusy(true); setError(""); try { const result = await request<Receipt>("/sos/synthetic/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(envelope) }); if (result.message_id !== envelope.message_id || result.report_id !== envelope.report_id || result.report_version !== envelope.report_version) throw new RequestError(503); setReceipt(result); setPending(null) } catch (e) { const status = e instanceof RequestError ? e.status : 503; setError(status === 503 || status >= 500 ? "Submission not confirmed. Retry the same message." : status === 409 ? "Submission conflicted; no receipt was issued." : "Submission was rejected. Check your input and access."); if (status !== 503 && status < 500) setPending(null) } finally { inFlight.current = false; setBusy(false) } }
  function submit(e: FormEvent) { e.preventDefault(); if (inFlight.current) return; if (pending) { void send(pending); return } const count = Number(people), latitude = Number(lat), longitude = Number(lng); if (!description.trim() || description.trim().length > 4000 || !selected.length || !Number.isInteger(count) || count < 1 || count > 1000 || !lat.trim() || !lng.trim() || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !confirmed) { setError("Complete the description, categories, people count and confirmed valid coordinates."); return } const envelope: Envelope = { schema_version: 1, message_id: crypto.randomUUID(), report_id: crypto.randomUUID(), report_version: 1, created_at: new Date().toISOString(), payload: { description: description.trim(), categories: selected, people_count: count, location: { latitude, longitude, confirmed } } }; setPending(envelope); void send(envelope) }
  return <><Link className="underline" to="/dashboard/incidents">Back to incidents</Link><h1 className="text-3xl font-semibold">Synthetic SOS</h1>{checkError ? <p role="alert">Could not check synthetic intake. <Button onClick={() => setCheckRetry(checkRetry + 1)}>Try again</Button></p> : enabled === null ? <p role="status">Checking synthetic intake…</p> : !enabled ? <p>Synthetic intake is unavailable.</p> : receipt ? <section role="status"><h2 className="font-semibold">Receipt confirmed</h2><p>Message: {receipt.message_id}</p><p>Report: {receipt.report_id} · Version {receipt.report_version}</p><p>Case: {receipt.case_id} · Version {receipt.case_version}</p><p>Received: {date(receipt.received_at)}</p><Link className="underline" to={`/dashboard/incidents/${encodeURIComponent(receipt.case_id)}`}>View incident</Link></section> : <form onSubmit={submit} className="grid max-w-xl gap-4" noValidate>
    <p>Use synthetic data only. This submission is not a rescue request.</p><fieldset disabled={busy || !!pending} className="grid gap-4"><label>Distress description<textarea className="block w-full rounded border p-2" value={description} onChange={(e) => setDescription(e.target.value)} /></label><fieldset><legend>Assistance categories</legend>{categories.map(([value, label]) => <label className="flex! items-center gap-2 py-1" key={value}><input type="checkbox" checked={selected.includes(value)} onChange={(e) => setSelected(e.target.checked ? [...selected, value] : selected.filter((v) => v !== value))} /> {label}</label>)}</fieldset><label>People count<Input type="number" value={people} onChange={(e) => setPeople(e.target.value)} /></label><label>Latitude<Input type="number" step="any" value={lat} onChange={(e) => setLat(e.target.value)} /></label><label>Longitude<Input type="number" step="any" value={lng} onChange={(e) => setLng(e.target.value)} /></label><label className="flex! items-center gap-2 py-1"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Confirm location</label></fieldset>{error && <p role="alert">{error}</p>}<Button type="submit" disabled={busy}>{busy ? "Submitting…" : pending ? "Retry submission" : "Submit synthetic SOS"}</Button></form>}</>
}
