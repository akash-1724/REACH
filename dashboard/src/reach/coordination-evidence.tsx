import { Link } from "react-router-dom"
import { ArrowUpRight, CircleAlert, Clock3, FileText, Link2 } from "lucide-react"
import { cn } from "cn"
import { age, shown, type Revision } from "./incident-data"
import { categories, householdNeeds, textFields } from "./incident-form-model"
import { actions, effectiveRankChange, utc, type Event, type Evidence, type Kind, type Policy, type Review, type Row, type RuleSource } from "./coordination-data"
import { StatusPill } from "./ui-styles"

export const panel = "min-w-0 rounded-xl border border-border bg-card text-card-foreground shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.1),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.08)] dark:shadow-none"
export const keyboard = "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-700 dark:focus-visible:outline-blue-300"
const detailLink = cn("inline-flex min-w-0 items-center gap-1.5 rounded text-sm font-medium text-blue-800 underline underline-offset-4 dark:text-blue-300", keyboard)

export function verificationLabel(value: string) {
  return ({ clarification: "Clarification requested", reassessment: "Reassessment required", pending: "Pending review" } as Record<string, string>)[value] ?? shown(value)
}
export function verificationBadge(row: Row) {
  const tone = row.verification === "confirmed" || row.verification === "corrected" ? "teal" : row.verification === "reassessment" ? "amber" : "slate"
  return <StatusPill tone={tone} label={verificationLabel(row.verification)} />
}
export function needsText(needs: string[] | null) {
  if (needs === null) return "Unknown · no confirmed decision"
  return needs.length ? needs.map(value => categories.find(([key]) => key === value)?.[1] ?? shown(value)).join(", ") : "None recorded"
}

function valueText(value: unknown): string {
  if (value == null || value === "") return "Unknown"
  if (Array.isArray(value)) return value.length ? value.map(valueText).join(", ") : "None"
  if (typeof value === "object") return Object.entries(value).map(([key, item]) => `${shown(key)}: ${valueText(item)}`).join("; ") || "None"
  return typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)
}
export function Facts({ rows }: { rows: [string, string | number][] }) {
  return <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
    {rows.map(([key, value]) => <div key={key} className="min-w-0 [overflow-wrap:anywhere]">
      <dt className="text-muted-foreground">{key}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>)}
  </dl>
}

export function History({ events, title = "Decision history" }: { events: Event[]; title?: string }) {
  return <section className="grid gap-3">
    <h3 className="text-sm font-semibold">{title}</h3>
    {events.length ? <ol className="divide-y divide-border rounded-lg border border-border">
      {[...events].reverse().sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map(event => <li className="grid gap-1 p-3 text-sm [overflow-wrap:anywhere]" key={event.action_id}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <strong className="font-semibold">{actions[event.kind as Kind] ?? shown(event.kind)}</strong>
          <time dateTime={event.at} className="tabular-nums text-muted-foreground">{utc(event.at)}</time>
        </div>
        <p className="whitespace-pre-wrap">{event.reason}</p>
        {effectiveRankChange(event) && <p>Queue position: {effectiveRankChange(event)}</p>}
        <p className="text-muted-foreground">{event.actor_id ? `Actor: ${event.actor_id}` : "Service event"}</p>
        {event.other_id && <p className="text-muted-foreground">Other case: {event.other_id}</p>}
        {!!Object.keys(event.details).length && <details>
          <summary className={cn("w-fit cursor-pointer rounded font-medium", keyboard)}>Recorded values</summary>
          <dl className="mt-2 grid gap-2 border-l border-border pl-3">
            {Object.entries(event.details).map(([key, value]) => <div key={key}>
              <dt className="text-muted-foreground">{shown(key)}</dt><dd className="whitespace-pre-wrap">{valueText(value)}</dd>
            </div>)}
          </dl>
        </details>}
      </li>)}
    </ol> : <p className="text-sm text-muted-foreground">No decisions recorded yet.</p>}
  </section>
}

function revisionFields(revision: Revision): Record<string, string> {
  const { payload } = revision
  const metadata = payload.metadata ?? {}
  const extra = Object.fromEntries(Object.entries(metadata).map(([key, value]) => [
    textFields[key as keyof typeof textFields]?.label ?? householdNeeds[key as keyof typeof householdNeeds] ?? shown(key),
    key in householdNeeds ? shown(typeof value === "string" ? value : null) : valueText(value),
  ]))
  return {
    "Description": payload.description || "Unknown",
    "Reported categories": needsText(payload.categories),
    "People count": valueText(payload.people_count),
    "Household label": valueText(payload.household_label),
    "Location": valueText(payload.location.label),
    "Coordinates": `${valueText(payload.location.latitude)}, ${valueText(payload.location.longitude)} · ${payload.location.confirmed ? "Confirmed" : "Not confirmed"}`,
    "Reported creation (device)": utc(revision.created_at),
    "Service receipt": utc(revision.received_at),
    "Source revision": valueText(revision.report_version),
    "Source actor": valueText(revision.actor_id),
    "Source channel": shown(revision.channel),
    "Provenance": revision.synthetic ? "Synthetic report" : "Source report",
    "Contact": valueText(payload.contact),
    ...extra,
  }
}

export function FieldPairs({ left, right, values }: {
  left: string; right: string; values: Record<string, [string, string]>
}) {
  return <div className="overflow-hidden rounded-lg border border-border">
    <div aria-hidden="true" className="hidden grid-cols-[minmax(7rem,0.66fr)_1fr_1fr] divide-x divide-border bg-muted/55 text-sm font-medium sm:grid">
      <p className="px-3 py-2">Field</p><p className="px-3 py-2">{left}</p><p className="px-3 py-2">{right}</p>
    </div>
    <dl className="divide-y divide-border text-sm">
      {Object.entries(values).map(([field, [before, after]]) => <div key={field} className={cn(
        "grid min-w-0 [overflow-wrap:anywhere] sm:grid-cols-[minmax(7rem,0.66fr)_1fr_1fr] sm:divide-x sm:divide-border",
        before !== after && "bg-amber-50/75 dark:bg-amber-950/25",
      )}>
        <dt className="px-3 pt-2 font-medium sm:py-2">
          {field}
          {before !== after && <span className="ml-2 text-xs font-medium text-amber-900 sm:ml-0 sm:block dark:text-amber-200">Different</span>}
        </dt>
        {[before, after].map((value, i) => <dd className="min-w-0 px-3 py-2 whitespace-pre-wrap" key={i}>
          <span className="mr-2 font-medium text-muted-foreground sm:sr-only">{i === 0 ? left : right}: </span>{value}
        </dd>)}
      </div>)}
    </dl>
  </div>
}

function pair(left: Record<string, string>, right: Record<string, string>) {
  return Object.fromEntries([...new Set([...Object.keys(left), ...Object.keys(right)])].map(key => [
    key, [left[key] ?? "Unknown", right[key] ?? "Unknown"] as [string, string],
  ]))
}

function currentFields(evidence: Evidence) {
  const { row, detail } = evidence
  return {
    "Case ID": row.id,
    "Report ID": row.report_id,
    "Household ID": detail.household_id ?? "Unknown",
    "Verification": verificationLabel(row.verification),
    "Verified needs": needsText(row.verified_needs),
    "Anchor ID": row.anchor_id,
    ...revisionFields(detail.current),
  }
}

function sourceFacts(source: RuleSource): Record<string, string> {
  return {
    "Case ID": source.case_id,
    "Report ID": source.report_id,
    "Source revision": String(source.report_version),
    "Household ID": source.household_id,
    "Household label": source.household_label ?? "Unknown",
    "Reported creation (device)": utc(source.created_at),
    "Service receipt": utc(source.received_at),
  }
}

function RuleEvidence({ evidence }: { evidence: Evidence }) {
  const seen = new Set(evidence.rules.map(rule => rule.rule))
  const remaining = evidence.row.flags.filter(flag => !seen.has(flag))
  return <>
    {evidence.rules.map((rule, index) => <details key={`${rule.rule}:${index}`} className="rounded-lg border border-border px-3 py-2 text-sm">
      <summary className={cn("cursor-pointer rounded font-medium", keyboard)}>
        {shown(rule.rule)} <span className="font-normal text-muted-foreground">· Rule v{rule.rule_version}</span>
      </summary>
      <div className="mt-2 grid gap-3 break-words">
        <p className="text-muted-foreground">Evaluated {utc(rule.observed_at)}</p>
        {Object.keys(rule.values).length > 0 &&
          <Facts rows={Object.entries(rule.values).map(([key, value]) => [shown(key), valueText(value)])} />}
        {rule.other_source ?
          <FieldPairs left="Current source" right="Compared source" values={pair(sourceFacts(rule.source), sourceFacts(rule.other_source))} /> :
          <Facts rows={Object.entries(sourceFacts(rule.source))} />}
      </div>
    </details>)}
    {remaining.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm [overflow-wrap:anywhere]">
      {remaining.map(flag => <li key={flag}>{shown(flag)}</li>)}
    </ul>}
  </>
}

export function Comparison({ one, two }: { one: Evidence; two: Evidence }) {
  const provenanceMismatch = one.row.synthetic !== two.row.synthetic
  const householdMismatch = one.rules.some(rule => rule.rule === "household_mismatch" && rule.other_source?.case_id === two.row.id) ||
    (one.detail.current.payload.household_label && two.detail.current.payload.household_label &&
      one.detail.current.payload.household_label !== two.detail.current.payload.household_label)
  return <section aria-label="Case comparison" className="grid gap-3">
    <h3 className="flex items-center gap-2 font-semibold"><Link2 className="size-4" aria-hidden /> Case comparison</h3>
    {provenanceMismatch && <p className="text-sm font-medium">These sources have different provenance and cannot be linked.</p>}
    {(householdMismatch || one.detail.household_id !== two.detail.household_id) && <p className="text-sm font-medium">Household information differs. An association requires evidence of the same incident; each household keeps its own needs.</p>}
    <FieldPairs left="Selected case" right="Comparison case" values={pair(currentFields(one), currentFields(two))} />
    {!two.detail.original && <p>Comparison case: original report unavailable.</p>}
    {two.detail.original && two.detail.original.report_version !== two.detail.current.report_version && <details>
      <summary className={cn("w-fit cursor-pointer rounded text-sm font-medium", keyboard)}>Comparison case revision history</summary>
      <div className="mt-2"><FieldPairs left="Original observation" right="Current observation"
        values={pair(revisionFields(two.detail.original), revisionFields(two.detail.current))} /></div>
    </details>}
    <History events={two.row.history} title="Comparison case decisions" />
  </section>
}

export function ReportEvidence({ evidence }: { evidence: Evidence }) {
  const { row, detail, snapshot } = evidence
  const confirmed = [...row.history].reverse().filter(event => event.kind === "confirm" || event.kind === "correct")
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
  return <section aria-label="Report evidence" className="grid gap-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 font-semibold"><FileText className="size-4" aria-hidden /> Report evidence</h3>
      <Link className={detailLink} to={`/coordinator/incidents/${encodeURIComponent(row.id)}`}>Incident details <ArrowUpRight aria-hidden className="size-4" /></Link>
    </div>
    <Facts rows={[
      ["Report ID", row.report_id], ["Case version", row.case_version],
      ["Last confirmed needs", needsText(row.verified_needs)], ["Last confirmation", confirmed ? utc(confirmed.at) : "Unavailable"],
      ["First service receipt", utc(row.first_received_at)], ["Evaluated at", utc(snapshot.observed_at)],
    ]} />
    {confirmed && <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]"><strong>Last confirmed reason:</strong> {confirmed.reason}</p>}
    <div className="grid gap-2 border-t border-border pt-3">
      <h4 className="flex items-center gap-2 text-sm font-semibold"><CircleAlert aria-hidden className="size-4" /> Evidence to review</h4>
      {row.flags.length > 0 ? <RuleEvidence evidence={evidence} /> :
        <p className="text-sm text-muted-foreground">No consistency flags returned for these observations.</p>}
      <p className="text-sm [overflow-wrap:anywhere]">
        <strong>Staleness: </strong>
        {row.stale === null ? (snapshot.policy ? "Unavailable: no usable observation time." : "Unavailable: scope policy is not configured.") :
          `${row.stale ? "Stale" : "Within the interval"}. Evaluated from the current reported creation time${snapshot.policy ? ` using the ${snapshot.policy.stale_minutes} min scope interval` : ""}.`}
      </p>
    </div>
    <FieldPairs left="Original observation" right="Current observation"
      values={pair(detail.original ? revisionFields(detail.original) : {}, revisionFields(detail.current))} />
  </section>
}

function presentPosition(value: number | null) {
  return value === null ? "Unranked" : `#${value}`
}
export function PriorityEvidence({ evidence }: { evidence: Evidence }) {
  const { row, detail, snapshot } = evidence
  const level = snapshot.policy?.levels.find(level => level.name === row.urgency)
  const uncertainty = [
    !snapshot.policy && "A scope policy is required.",
    row.urgency === null && "Urgency has not been confirmed.",
    age(row.waiting_since ?? "", snapshot.observed_at) === "Unknown" && "The service waiting start is unavailable or inconsistent.",
  ].filter(Boolean)
  const alertAge = age(row.alert_due_at, snapshot.observed_at)
  const creation = Date.parse(detail.original?.created_at ?? "")
  const receipt = Date.parse(row.first_received_at ?? "")
  const delay = !detail.original ? "Unavailable: original report missing." :
    creation > receipt ? "Unavailable: reported creation is after first receipt." :
    creation <= 0 || receipt > Date.parse(snapshot.observed_at) ? "Unavailable: unreliable timestamp." :
      age(detail.original.created_at, row.first_received_at ?? "")
  return <>
    <section className="grid gap-3">
      <h3 className="flex items-center gap-2 font-semibold"><Clock3 aria-hidden className="size-4" /> Queue position</h3>
      <p className="text-sm text-muted-foreground">Confirmed urgency comes first, then longest wait from first service receipt across the shared case. The service breaks ties by case ID.</p>
      {!!uncertainty.length && <ul className="list-disc space-y-1 pl-5 text-sm">{uncertainty.map(reason => <li key={String(reason)}>{reason}</li>)}</ul>}
      <Facts rows={[
        ["Calculated position", presentPosition(row.rank)], ["Effective position", presentPosition(row.effective_rank)],
        ["Confirmed urgency", row.urgency ?? "Unconfirmed"], ["Override position", row.override_position == null ? "None active" : `#${row.override_position}`],
        ["Waiting since · service time", utc(row.waiting_since)], ["Elapsed wait", age(row.waiting_since ?? "", snapshot.observed_at)],
        ["Reported creation · device time", utc(detail.original?.created_at)], ["Source first service receipt", utc(row.first_received_at)],
        ["Estimated delivery delay", delay], ["Service observation", utc(snapshot.observed_at)],
        ["Policy version", snapshot.policy_history.at(-1)?.action_id ?? "Unavailable"],
      ]} />
      {row.override_position != null && <p className="text-sm text-muted-foreground">An override ends when withdrawn, replaced, or when the ranked inputs change.</p>}
      {!!row.flags.length && <p className="text-sm [overflow-wrap:anywhere]"><strong>Evidence flags: </strong>{row.flags.map(shown).join(" · ")}</p>}
      {row.anchor_id !== row.id && <p className="text-sm [overflow-wrap:anywhere]">This source belongs to shared case {row.anchor_id}.</p>}
    </section>
    <section className="grid gap-3 border-t border-border pt-4" aria-label="Follow-up status">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Follow-up status</h3>
        {row.alert_id ? <StatusPill tone="rose" label="Overdue" /> :
          <StatusPill tone="slate" label={row.due_at ? "No open alert" : "Deadline unavailable"} />}
        {row.acknowledged && <StatusPill tone="blue" label="Acknowledged" />}
        {row.escalated && <StatusPill tone="amber" label="Escalation review" />}
      </div>
      <Facts rows={[
        ["Follow-up deadline", utc(row.due_at)], ["Escalation time", utc(row.escalate_at)],
        ["Overdue age", row.alert_id ? alertAge : "Not recorded"],
        ["Alert reference", row.alert_id ?? "No open alert"],
        ["Detected at", utc(row.alert_id ? row.detected_at : null)], ["Last successful sweep", utc(snapshot.last_sweep)],
        ["Follow-up interval", level ? `${level.followup_minutes} min` : "Unavailable"],
        ["Overdue escalation interval", level ? `${level.escalation_minutes} min` : "Unavailable"],
        ...(row.alert_id ? [["Original alert deadline", utc(row.alert_due_at)] as [string, string]] : []),
      ]} />
      {row.due_at && Date.parse(row.due_at) <= Date.parse(snapshot.observed_at) && !row.alert_id &&
        <p className="text-sm font-medium">The displayed deadline has passed. No open alert has been returned by the service.</p>}
      <p className="text-sm text-muted-foreground">Acknowledgement and escalation leave follow-up open. A recorded follow-up starts the next applicable cycle.</p>
    </section>
    <section className="grid gap-2 border-t border-border pt-4">
      <h3 className="font-semibold">Operational blockers</h3>
      {row.blockers.length ? <ul className="list-disc space-y-1 pl-5 text-sm [overflow-wrap:anywhere]">
        {row.blockers.map(blocker => <li key={blocker}>{shown(blocker)}</li>)}
      </ul> : <p className="text-sm text-muted-foreground">No blockers reported here. Resource readiness has not been established.</p>}
    </section>
  </>
}

function policyText(policy: Policy | null) {
  if (!policy) return "Not configured"
  return [`Stale after ${policy.stale_minutes} min`, ...policy.levels.map((level, i) =>
    `${i + 1}. ${level.name} · follow up after ${level.followup_minutes} min · escalate ${level.escalation_minutes} min overdue`)].join("\n")
}

export function ConflictComparison({ prior, latest }: { prior: Review; latest: Review }) {
  const primary = prior.primary && latest.primary
  const other = prior.comparison && latest.comparison
  const eventValues = (row: Row) => [...row.history].reverse().sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 3).map(event => `${actions[event.kind as Kind] ?? shown(event.kind)} · ${utc(event.at)}\n${event.reason}`).join("\n") || "No decisions recorded"
  return <div className="grid gap-4">
    <FieldPairs left="Reviewed snapshot" right="Latest snapshot" values={{
      "Observed at": [utc(prior.snapshot.observed_at), utc(latest.snapshot.observed_at)],
      "Scope version": [prior.snapshot.version, latest.snapshot.version],
      "Policy": [policyText(prior.snapshot.policy), policyText(latest.snapshot.policy)],
      ...(prior.primary && latest.primary && {
        "Case version": [String(prior.primary.row.case_version), String(latest.primary.row.case_version)],
        "Recent decisions": [eventValues(prior.primary.row), eventValues(latest.primary.row)],
        "Urgency": [prior.primary.row.urgency ?? "Unconfirmed", latest.primary.row.urgency ?? "Unconfirmed"],
        "Effective position": [presentPosition(prior.primary.row.effective_rank), presentPosition(latest.primary.row.effective_rank)],
        "Alert reference": [prior.primary.row.alert_id ?? "No open alert", latest.primary.row.alert_id ?? "No open alert"],
      }),
    }} />
    {prior.primary && primary && <FieldPairs left="Reviewed source" right="Latest source"
      values={pair(currentFields(prior.primary), currentFields(primary))} />}
    {prior.comparison && other && <FieldPairs left="Reviewed comparison" right="Latest comparison"
      values={pair({ ...currentFields(prior.comparison), "Recent decisions": eventValues(prior.comparison.row) },
        { ...currentFields(other), "Recent decisions": eventValues(other.row) })} />}
  </div>
}
