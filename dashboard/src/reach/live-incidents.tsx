import { useContext, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import {
  ArrowUpRight,
  ArrowLeftRight,
  ClipboardCheck,
  ClockAlert,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Inbox,
  ListFilter,
  RefreshCw,
  Search,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { pages } from "./dashboard-routes"
import { IncidentContext, emptySelection } from "./incident-context"
import {
  age,
  shown,
  timestamp,
  useIncidentRead,
  type Directory,
  type Access,
} from "./incident-data"
import {
  StatusPill,
  alertBannerClass,
  nativeSelectClass,
  sectionPanelClass,
} from "./ui-styles"
export { IncidentDetail } from "./incident-detail"
export { SyntheticSOS } from "./incident-form"

const filters = {
  category: ["medical_assistance", "evacuation", "other"],
  delivery: ["received", "pending"],
  team: ["not_assigned", "proposed", "accepted", "declined"],
  rescue: ["not_started", "in_progress", "blocked", "completed"],
  verification: [
    "pending",
    "confirmed",
    "corrected",
    "deferred",
    "clarification",
    "reassessment",
  ],
  overdue: ["yes"],
  sort: ["received_at", "first_received_at", "people_count", "id"],
  direction: ["desc", "asc"],
}
const labels = {
  category: "Category",
  delivery: "Delivery",
  team: "Assignment",
  rescue: "Rescue",
  verification: "Verification",
  overdue: "Follow-up",
  sort: "Sort by",
  direction: "Order",
}
const options: Record<string, string> = {
  yes: "Overdue",
  received_at: "Latest receipt",
  first_received_at: "First receipt",
  people_count: "People",
  id: "Incident ID",
  desc: "Descending",
  asc: "Ascending",
}

function calendar(value: string | null) {
  if (
    !value ||
    !/^\d{4}-\d\d-\d\d$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    return ""
  return new Date(value).toISOString().slice(0, 10) === value ? value : ""
}
function shift(value: string, days: number) {
  return value
    ? new Date(Date.parse(value) + days * 86400000).toISOString().slice(0, 10)
    : ""
}

export function IncidentDirectory({ canSynthetic, onUnauthorized }: Access) {
  const fallback = useState(emptySelection)
  const [memory, remember] = useContext(IncidentContext) ?? fallback
  const [params, setParams] = useSearchParams()
  const [expanded, expand] = useState(() =>
    Boolean(
      memory.location ||
      [
        "delivery",
        "team",
        "rescue",
        "from",
        "through",
        "verification",
        "urgency",
        "overdue",
        "initial",
      ].some((k) => params.has(k))
    )
  )
  const [drillSnapshot, setDrillSnapshot] = useState<string>()
  const requested = Number(params.get("page"))
  const page =
    Number.isSafeInteger(requested) && requested > 0 && requested <= 1000000
      ? requested
      : 1
  const value = (k: keyof typeof filters) =>
    filters[k].find((v) => v === params.get(k)) ??
    (k === "sort" || k === "direction" ? filters[k][0] : "")
  const from = calendar(params.get("from")),
    through = calendar(params.get("through"))
  const selection = {
    search: memory.search.trim(),
    location: memory.location.trim(),
    category: value("category"),
    team: value("team"),
    rescue: value("rescue"),
    delivery: value("delivery"),
    verification: value("verification"),
    initial_review: params.get("initial") === "yes",
    urgency: params.get("urgency") ?? "",
    overdue: value("overdue") === "yes",
    from_date: from,
    to_date: shift(through, 1),
  }
  const active = Object.entries(selection).filter(([, v]) => v)
  const body = JSON.stringify({
    ...Object.fromEntries(active),
    page,
    page_size: 25,
    sort: value("sort"),
    direction: value("direction"),
  })
  const { data, loading, error, refresh } = useIncidentRead<Directory>(
    "/search",
    body,
    onUnauthorized
  )
  const start = calendar(data?.period_start?.slice(0, 10) ?? null)
  const end = shift(calendar(data?.period_end?.slice(0, 10) ?? null), -1)
  const period =
    start && end
      ? start === end
        ? start
        : `${start} – ${end}`
      : start
        ? `From ${start}`
        : end
          ? `Through ${end}`
          : ""
  const query = params.size ? `?${params}` : ""
  const previous =
    memory.selected &&
    data?.items.find(
      (row) =>
        row.id === memory.selected ||
        row.coordination?.members.includes(memory.selected)
    )
  const current = previous && previous.coordination
  const changed =
    current &&
    memory.membership &&
    (current.members.slice().sort().join() !== memory.membership ||
      String(current.effective_rank ?? "") !== memory.position)
  function update(changes: Record<string, string>) {
    setDrillSnapshot(undefined)
    const next = new URLSearchParams(params)
    next.delete("page")
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    remember((old) => ({ ...old, selected: "" }))
    setParams(next, { replace: true })
  }
  function drill(changes: Record<string, string>) {
    expand(true)
    update(changes)
    setDrillSnapshot(data?.snapshot)
  }
  function select(k: keyof typeof filters) {
    return (
      <label className="grid min-w-0 gap-1.5 font-medium">
        {labels[k]}
        <select
          className={nativeSelectClass}
          value={value(k)}
          onChange={(e) => update({ [k]: e.target.value })}
        >
          {k !== "sort" && k !== "direction" && <option value="">All</option>}
          {filters[k].map((v) => (
            <option key={v} value={v}>
              {options[v] ?? shown(v)}
            </option>
          ))}
        </select>
      </label>
    )
  }
  function search(field: "search" | "location") {
    return (
      <label className="grid min-w-0 gap-1.5 font-medium">
        {field === "search" ? "Search incidents" : "Location"}
        <span className="relative">
          <Search
            aria-hidden
            className="absolute top-3 left-3 size-4 text-muted-foreground"
          />
          <Input
            type="search"
            autoComplete="off"
            maxLength={200}
            className="pl-9 font-normal"
            placeholder={
              field === "search"
                ? "Case ID, report ID or location"
                : "Address or landmark"
            }
            value={memory[field]}
            onChange={(e) => {
              const text = e.target.value
              update({})
              remember((old) => ({ ...old, [field]: text }))
            }}
          />
        </span>
      </label>
    )
  }
  return (
    <section className="incident-workspace grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>SOS &amp; Incident Management</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={loading} onClick={refresh}>
            <RefreshCw /> Refresh
          </Button>
          {canSynthetic && data?.can_create && !error && (
            <Button asChild>
              <Link to={pages.synthetic.path + query}>
                <FlaskConical />
                Add incident · Synthetic
              </Link>
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-stretch gap-2 rounded-xl border bg-card p-3">
        <button
          type="button"
          aria-label={
            period
              ? `Newly received ${data?.newly_received ?? "unavailable"}, ${period} UTC`
              : undefined
          }
          disabled={
            !period || data?.newly_received == null || !!error || loading
          }
          className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 rounded-lg bg-blue-50 px-4 py-3 text-left enabled:hover:underline sm:w-auto dark:bg-[#203e58]"
          onClick={() => drill({ from: start, through: end })}
        >
          <Inbox size={20} className="row-span-2" aria-hidden />
          <span className="font-semibold">Newly received</span>
          <span className="row-span-2 flex items-center gap-2 text-2xl font-bold tabular-nums">
            {data?.newly_received ?? "—"}
            {period && <ArrowUpRight size={18} />}
          </span>
          <span className="text-xs text-muted-foreground">
            {period ? `${period} UTC` : loading ? "Loading…" : "Unavailable"}
          </span>
        </button>
        {data?.awaiting_verification != null ? (
          <>
            <button
              type="button"
              disabled={!!error || loading}
              aria-label={`Awaiting verification ${data.awaiting_verification}`}
              className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left font-semibold enabled:hover:bg-muted sm:w-auto"
              onClick={() => drill({ initial: "yes" })}
            >
              <ClipboardCheck aria-hidden size={19} /> Awaiting verification
              <span className="ml-auto text-2xl tabular-nums">
                {data.awaiting_verification}
              </span>
            </button>
            {data.overdue != null ? (
              <button
                type="button"
                disabled={!!error || loading}
                aria-label={`Overdue ${data.overdue}`}
                className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left font-semibold enabled:hover:bg-muted sm:w-auto"
                onClick={() => drill({ overdue: "yes" })}
              >
                <ClockAlert aria-hidden size={19} /> Overdue
                <span className="ml-auto text-2xl tabular-nums">
                  {data.overdue}
                </span>
              </button>
            ) : null}
            <p className="w-full border-t px-3 pt-2 text-xs text-muted-foreground">
              {data.overdue == null
                ? "Overdue, active and resolved"
                : "Active and resolved"}{" "}
              counts unavailable.
            </p>
          </>
        ) : (
          !loading && (
            <p className="my-auto min-w-0 flex-1 basis-60 text-sm leading-relaxed text-muted-foreground">
              Counts for incidents awaiting verification, active incidents and
              resolved incidents are unavailable.
            </p>
          )
        )}
      </div>
      {data && drillSnapshot && data.snapshot !== drillSnapshot && (
        <p role="status">
          Incidents changed since your selection. Showing current results.
        </p>
      )}
      {data && !loading && !error && memory.selected && !previous && (
        <p role="status">The selected incident is no longer on this page.</p>
      )}
      {changed && (
        <p role="status">
          The linked reports or queue position changed. Showing the latest
          incident information.
        </p>
      )}
      {data?.source_count != null && data.source_count > data.total && (
        <p>
          {data.total} distinct {data.total === 1 ? "case" : "cases"} across {data.source_count} matching
          reports
        </p>
      )}
      <section className={`${sectionPanelClass} min-w-0`}>
        <div className="@container grid gap-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">Incident directory</h2>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setDrillSnapshot(undefined)
                  remember(emptySelection)
                  setParams({}, { replace: true })
                }}
              >
                Clear filters
              </Button>
              <Button
                variant="outline"
                aria-expanded={expanded}
                onClick={() => expand(!expanded)}
              >
                <ListFilter />
                Filters{active.length ? ` (${active.length})` : ""}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 items-end gap-3 @min-[36rem]:grid-cols-3 @min-[56rem]:grid-cols-[minmax(17rem,2fr)_minmax(12rem,1fr)_minmax(11rem,1fr)_minmax(10rem,1fr)]">
            <div className="@min-[36rem]:col-span-3 @min-[56rem]:col-span-1">
              {search("search")}
            </div>
            {select("category")}
            {select("sort")}
            {select("direction")}
          </div>
          {expanded && (
            <div className="grid grid-cols-1 gap-3 border-t pt-4 @min-[36rem]:grid-cols-3">
              {search("location")}
              <label className="grid min-w-0 gap-1.5 font-medium">
                First receipt from (UTC)
                <Input
                  type="date"
                  max={through || "9999-12-30"}
                  value={from}
                  onChange={(e) => update({ from: e.target.value })}
                />
              </label>
              <label className="grid min-w-0 gap-1.5 font-medium">
                Through (UTC)
                <Input
                  type="date"
                  min={from}
                  max="9999-12-30"
                  value={through}
                  onChange={(e) => update({ through: e.target.value })}
                />
              </label>
              {select("delivery")}
              {select("team")}
              {select("rescue")}
              {data?.awaiting_verification != null && select("verification")}
              {(data?.awaiting_verification != null ||
                selection.initial_review) && (
                <label className="flex min-h-11 items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={selection.initial_review}
                    onChange={(e) =>
                      update({ initial: e.target.checked ? "yes" : "" })
                    }
                  />
                  Awaiting verification
                </label>
              )}
              {data?.urgencies?.length || selection.urgency ? (
                <label className="grid min-w-0 gap-1.5 font-medium">
                  Confirmed urgency
                  <select
                    className={nativeSelectClass}
                    value={selection.urgency}
                    onChange={(e) => update({ urgency: e.target.value })}
                  >
                    <option value="">All</option>
                    {[
                      ...new Set([
                        ...(data?.urgencies ?? []),
                        selection.urgency,
                      ]),
                    ]
                      .filter(Boolean)
                      .map((level) => (
                        <option key={level}>{level}</option>
                      ))}
                  </select>
                </label>
              ) : null}
              {(data?.overdue != null || selection.overdue) &&
                select("overdue")}
            </div>
          )}
        </div>
        {error && (
          <div
            role="alert"
            className={`${alertBannerClass} m-4 flex flex-wrap items-center justify-between gap-2`}
          >
            <span>
              {error === 409 && selection.overdue
                ? "Overdue results are unavailable until every scope has a policy and a recent deadline check. Clear the follow-up filter or retry."
                : error === 422
                ? "Check your filters and receipt dates."
                : "Could not refresh incidents."}{" "}
              {data && `Last confirmed: ${timestamp(data.observed_at)}`}
            </span>
            <Button variant="outline" onClick={refresh}>
              Try again
            </Button>
          </div>
        )}
        {loading && (
          <p role="status" className="border-t p-5 text-muted-foreground">
            Loading incidents…
          </p>
        )}
        {data && (
          <>
            {data.items.length === 0 ? (
              <div className="grid justify-items-center gap-2 border-t py-12">
                <Inbox className="text-muted-foreground" />
                <p role="status" className="font-medium">
                  {data.total
                    ? "No records on this page"
                    : active.length
                      ? "No matching records"
                      : "No incidents received"}
                </p>
              </div>
            ) : (
              <>
                <p className="hidden items-center gap-2 border-t px-5 py-2 text-xs text-muted-foreground md:flex">
                  <ArrowLeftRight size={15} aria-hidden /> Scroll horizontally
                  for more columns
                </p>
                <div
                  className="overflow-x-auto border-t md:scroll-pl-64"
                  tabIndex={0}
                  role="region"
                  aria-label="Incident results"
                >
                  <table className="incident-results w-full text-left text-sm">
                    <thead className="bg-muted text-muted-foreground max-md:sr-only">
                      <tr>
                        {[
                          "Incident ID",
                          "Type",
                          "Location",
                          "People",
                          "Response",
                          "First received",
                          "Time since first receipt",
                          "Priority",
                          "Verification",
                          "Assigned team",
                          "Last update",
                          "Actions",
                        ].map((title) => (
                          <th
                            key={title}
                            scope="col"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            {title}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.items.map((row) => {
                        const selected = previous === row
                        const choose = () =>
                          remember({
                            ...memory,
                            selected: row.id,
                            membership:
                              row.coordination?.members.slice().sort().join() ??
                              "",
                            position: String(
                              row.coordination?.effective_rank ?? ""
                            ),
                          })
                        const toggle = () =>
                          selected
                            ? remember({ ...memory, selected: "" })
                            : choose()
                        const url = `${pages.incidents.path}/${encodeURIComponent(row.id)}${query}`
                        return (
                          <tr
                            key={row.id}
                            aria-selected={selected}
                            onClick={(e) => {
                              if (!(e.target as Element).closest("a,input"))
                                toggle()
                            }}
                            className="cursor-pointer hover:bg-muted/60 [&>td]:px-4 [&>td]:py-3"
                          >
                            <td>
                              <div className="flex w-56 items-center gap-3">
                                <input
                                  aria-label={`Select ${row.id}`}
                                  type="checkbox"
                                  className="size-4 shrink-0 accent-blue-700"
                                  checked={selected}
                                  onChange={toggle}
                                />
                                <div className="grid gap-1">
                                  <Link
                                    className="font-mono text-xs font-semibold text-blue-800 underline-offset-2 hover:underline dark:text-blue-200"
                                    onClick={choose}
                                    to={url}
                                  >
                                    {row.id}
                                  </Link>
                                  {row.synthetic && (
                                    <StatusPill
                                      tone="amber"
                                      label="Synthetic"
                                    />
                                  )}
                                  {(row.coordination?.members.length ?? 0) >
                                    1 && (
                                    <span className="text-xs text-muted-foreground">
                                      Linked case
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td data-label="Type" className="min-w-36">
                              {row.emergency_type ||
                                row.categories.map(shown).join(", ") ||
                                "Unknown"}
                            </td>
                            <td data-label="Location" className="min-w-36">
                              {row.location_label || "Unknown"}
                            </td>
                            <td data-label="People">
                              {row.people_count ?? "Unknown"}
                            </td>
                            <td>
                              <div className="grid gap-1">
                                <StatusPill
                                  tone="teal"
                                  label={`Delivery: ${shown(row.delivery_status)}`}
                                />
                                <StatusPill
                                  tone="slate"
                                  label={`Assignment: ${shown(row.team_acceptance_status)}`}
                                />
                                <StatusPill
                                  tone="blue"
                                  label={`Rescue: ${shown(row.rescue_progress)}`}
                                />
                              </div>
                            </td>
                            <td
                              data-label="First received"
                              className="min-w-40"
                            >
                              {timestamp(row.first_received_at)}
                            </td>
                            <td data-label="Time since first receipt">
                              {age(row.first_received_at, data.observed_at)}
                            </td>
                            <td data-label="Priority" className="min-w-36">
                              {row.coordination?.urgency ?? "Unknown"}
                              {row.coordination?.effective_rank != null &&
                                ` · #${row.coordination.effective_rank}`}
                              {row.coordination?.alert_id && (
                                <StatusPill
                                  tone="rose"
                                  label={
                                    row.coordination.escalated
                                      ? "Escalated"
                                      : "Overdue"
                                  }
                                />
                              )}
                            </td>
                            <td data-label="Verification">
                              {shown(row.coordination?.verification)}
                            </td>
                            <td data-label="Assigned team">
                              {row.team_acceptance_status === "not_assigned"
                                ? "Unassigned"
                                : "Unknown"}
                            </td>
                            <td data-label="Last update" className="min-w-40">
                              {timestamp(row.received_at)}
                            </td>
                            <td>
                              <Link
                                className="font-semibold underline"
                                to={url}
                                onClick={choose}
                              >
                                View
                              </Link>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
              <span className="text-muted-foreground">
                Page {page} · {data.total}{" "}
                {data.total === 1 ? "result" : "results"}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) })}
                >
                  <ChevronLeft />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={page * data.page_size >= data.total}
                  onClick={() => update({ page: String(page + 1) })}
                >
                  Next
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </>
        )}
      </section>
    </section>
  )
}
