import { useState } from "react"
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  History,
  ShieldCheck,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  fieldClass,
  Meta,
  Notice,
  Panel,
  RowButton,
  splitClass,
  Status,
  type RecordAction,
} from "./workflow-ui"

const checkIns: {
  id: string
  household: string
  area: string
  caseId: string
  last: string
  due: string
  source: string
  consent: boolean
  overdue: boolean
}[] = []

export function Welfare({
  onRecord,
  allowed,
}: {
  onRecord: RecordAction
  allowed: boolean
}) {
  const [selection, setSelection] = useState("")
  const [method, setMethod] = useState("Phone call")
  const [results, setResults] = useState<Record<string, string[]>>({})
  const [filter, setFilter] = useState("all")
  const selectedRecord =
    checkIns.find((entry) => entry.id === selection) ?? checkIns.at(0)
  if (!selectedRecord)
    return (
      <Panel title="Welfare schedule">
        <Notice>No welfare check-ins available.</Notice>
      </Panel>
    )
  const current = selectedRecord
  const attempts = results[current.id] ?? []
  const filtered =
    filter === "overdue" ? checkIns.filter((entry) => entry.overdue) : checkIns

  function recordAttempt() {
    setResults((prior) => ({ ...prior, [current.id]: [...attempts, method] }))
    onRecord(
      "Welfare follow-up attempt · " + method,
      current.id + " · " + current.caseId
    )
  }

  return (
    <div className={splitClass}>
      <Panel
        title="Check-in schedules"
        description="Consent controls who can submit welfare updates."
      >
        <label className="mb-3 grid gap-1 text-xs text-muted-foreground">
          Schedule filter
          <select
            className={fieldClass}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">All schedules</option>
            <option value="overdue">Overdue follow-up</option>
          </select>
        </label>
        <div className="grid gap-1">
          {filtered.map((entry) => (
            <RowButton
              key={entry.id}
              title={entry.household}
              subtitle={entry.area + " · " + entry.caseId}
              selected={entry.id === selection}
              onClick={() => setSelection(entry.id)}
              badge={
                <Status tone={entry.overdue ? "amber" : "slate"}>
                  {entry.overdue
                    ? "Overdue"
                    : entry.consent
                      ? "Scheduled"
                      : "Paused"}
                </Status>
              }
            />
          ))}
        </div>
      </Panel>
      <Panel
        title={current.household}
        description={current.id + " · " + current.caseId}
        actions={
          <Status tone={current.overdue ? "amber" : "slate"}>
            {current.overdue
              ? "Status unknown"
              : current.consent
                ? "In reporting window"
                : "Consent withdrawn"}
          </Status>
        }
      >
        <div className="grid gap-4">
          <dl className="grid grid-cols-2 gap-4 rounded-lg border bg-muted/30 p-3">
            <Meta label="Last confirmed check-in">{current.last}</Meta>
            <Meta label="Expected by">{current.due}</Meta>
            <Meta label="Reported by">{current.source}</Meta>
            <Meta label="Follow-up history">
              {attempts.length} {attempts.length === 1 ? "attempt" : "attempts"}
            </Meta>
          </dl>
          {current.overdue && (
            <Notice>
              The reporting window passed. Review the linked follow-up before
              recording a confirmed outcome.
            </Notice>
          )}
          {!current.consent && (
            <Notice>
              Permission for assisted follow-up was withdrawn for this schedule.
            </Notice>
          )}
          {attempts.length > 0 && (
            <ul className="grid gap-1 text-sm text-muted-foreground">
              {attempts.map((attempt, index) => (
                <li key={index} className="flex gap-2">
                  <History className="size-4" aria-hidden="true" /> {attempt}{" "}
                  logged · outcome unconfirmed
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex flex-wrap items-end gap-3 border-t pt-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (allowed && current.consent && current.overdue) recordAttempt()
            }}
          >
            <label className="grid min-w-36 flex-1 gap-1 text-xs text-muted-foreground">
              Contact method
              <select
                className={fieldClass}
                value={method}
                onChange={(event) => setMethod(event.target.value)}
              >
                <option>Phone call</option>
                <option>Authorised caregiver check</option>
                <option>Responder welfare visit</option>
              </select>
            </label>
            <Button
              type="submit"
              disabled={!allowed || !current.consent || !current.overdue}
            >
              <CalendarClock aria-hidden="true" /> Record attempt
            </Button>
          </form>
        </div>
      </Panel>
    </div>
  )
}

type Observation = {
  label: string
  time: string
  received: string
  detail: string
  revision: string
}
const evidence: {
  id: string
  caseId: string
  title: string
  area: string
  kind: string
  first: Observation
  second: Observation
}[] = []

export function Verification({
  onRecord,
  allowed,
}: {
  onRecord: RecordAction
  allowed: boolean
}) {
  const [selection, setSelection] = useState("")
  const [status, setStatus] = useState("Keep under review")
  const [reason, setReason] = useState("")
  const [decisions, setDecisions] = useState<
    Record<string, { status: string; reason: string }>
  >({})
  const selectedRecord =
    evidence.find((item) => item.id === selection) ?? evidence.at(0)
  if (!selectedRecord)
    return (
      <Panel title="Review queue">
        <Notice>No observations awaiting verification.</Notice>
      </Panel>
    )
  const current = selectedRecord
  const decision = decisions[current.id]

  function saveDecision() {
    setDecisions((previous) => ({
      ...previous,
      [selection]: { status, reason: reason.trim() },
    }))
    onRecord(
      "Evidence disposition · " + status,
      current.id + " · " + current.caseId
    )
    setReason("")
  }

  return (
    <div className={splitClass}>
      <Panel
        title="Review queue"
        description="Compare observations before a coordinator decision."
      >
        <div className="grid gap-1">
          {evidence.map((entry) => (
            <RowButton
              key={entry.id}
              title={entry.title}
              subtitle={entry.caseId + " · " + entry.area}
              selected={entry.id === selection}
              onClick={() => {
                setSelection(entry.id)
                setReason("")
                setStatus("Keep under review")
              }}
              badge={
                <Status tone={decisions[entry.id] ? "teal" : "amber"}>
                  {decisions[entry.id] ? "Reviewed" : entry.kind}
                </Status>
              }
            />
          ))}
        </div>
      </Panel>
      <Panel
        title={current.title}
        description={current.id + " · " + current.caseId}
        actions={
          <Status tone={decision ? "teal" : "amber"}>
            {decision ? "Review recorded" : current.kind}
          </Status>
        }
      >
        <div className="grid gap-4">
          <div className="grid gap-3 lg:grid-cols-2">
            {[current.first, current.second].map((item) => (
              <div
                key={item.label}
                className="grid gap-3 rounded-lg border bg-muted/30 p-3"
              >
                <p className="font-semibold">{item.label}</p>
                <p className="text-sm text-muted-foreground">{item.detail}</p>
                <dl className="grid grid-cols-3 gap-2">
                  <Meta label="Observed">{item.time}</Meta>
                  <Meta label="Received">{item.received}</Meta>
                  <Meta label="Version">{item.revision}</Meta>
                </dl>
              </div>
            ))}
          </div>
          <Notice>
            Original observations remain visible after review. Repeated relay
            copies count as one source observation.
          </Notice>
          {decision && (
            <Notice success>{decision.status + " · " + decision.reason}</Notice>
          )}
          <form
            className="grid gap-3 border-t pt-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (allowed && reason.trim()) saveDecision()
            }}
          >
            <label className="grid gap-1 text-xs text-muted-foreground">
              Disposition
              <select
                className={fieldClass}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option>Keep under review</option>
                <option>Request fresh observation</option>
                <option>Record conflict resolution</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Decision reason
              <Input
                className="h-9"
                value={reason}
                maxLength={160}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Record the evidence behind this decision"
              />
            </label>
            <div>
              <Button type="submit" disabled={!allowed || !reason.trim()}>
                Save review <ArrowRight aria-hidden="true" />
              </Button>
            </div>
            {!allowed && (
              <p className="text-xs text-muted-foreground">
                Coordinator access is required to record a decision.
              </p>
            )}
          </form>
        </div>
      </Panel>
    </div>
  )
}

import type { AuditEvent } from "./model"

export function Audit({ audit, role }: { audit: AuditEvent[]; role: string }) {
  const [search, setSearch] = useState("")
  const match = search.trim().toLowerCase()
  const rows = audit.filter((entry) =>
    (
      entry.action +
      " " +
      entry.record +
      " " +
      entry.time +
      " " +
      (entry.actor ?? "Exercise record")
    )
      .toLowerCase()
      .includes(match)
  )

  return (
    <div className="grid min-w-0 gap-4">
      <Panel
        title="Incident event history"
        description="Case, plan and evidence references."
        actions={<Status tone="teal">{role}</Status>}
      >
        <div className="grid gap-4">
          <Input
            className="h-9 max-w-md"
            type="search"
            placeholder="Find event or record"
            aria-label="Find event or record"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="overflow-hidden rounded-lg border">
            <Table aria-label="Incident event history">
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Record</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((entry, index) => (
                  <TableRow key={entry.time + entry.record + index}>
                    <TableCell className="text-muted-foreground">
                      {entry.time}
                    </TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {entry.actor ?? "Exercise record"}
                    </TableCell>
                    <TableCell className="font-medium whitespace-normal">
                      {entry.action}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {entry.record}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {rows.length === 0 && <Notice>No audit events to display.</Notice>}
        </div>
      </Panel>
      <Panel
        title="Roles and record scope"
        description="The active view uses the role selected in the workspace."
      >
        <div className="grid gap-2.5 sm:grid-cols-2">
          {[
            [
              "Coordinator",
              "Verify observations, approve plans and review priority overrides.",
            ],
            [
              "Responder",
              "Review assigned work, record progress and acknowledge handoffs.",
            ],
            [
              "Shelter manager",
              "Review suitability, reservations, arrivals and departures.",
            ],
            [
              "Administrator",
              "Review role scope, access history and recovery configuration.",
            ],
          ].map(([label, detail]) => (
            <div
              className="flex items-start gap-3 rounded-lg border p-3"
              key={label}
            >
              <ShieldCheck
                className="mt-0.5 size-4 shrink-0 text-teal-700 dark:text-teal-300"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">{label}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {detail}
                </p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />{" "}
          Shared changes require service-side role, record and version checks.
        </p>
      </Panel>
    </div>
  )
}
