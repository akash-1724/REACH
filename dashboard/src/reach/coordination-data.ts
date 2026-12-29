import { useEffect, useState } from "react"
import type { Detail } from "./incident-data"

export type Mode = "verification" | "alerts"
export type Filter = keyof typeof filters
export const filters = {
  all: "All cases",
  pending: "Pending review",
  conflicting: "Conflicting evidence",
  stale: "Stale information",
  duplicates: "Possible duplicates",
  reassessment: "Reassessment",
  overdue: "Overdue follow-up",
  escalated: "Escalation review",
  unranked: "Unranked",
}
export const sorts = { default: "Service order", oldest: "Oldest first", newest: "Newest first" }
export const actions = {
  confirm: "Confirm reported needs",
  correct: "Correct verified needs",
  defer: "Defer verification",
  clarify: "Request clarification",
  candidate: "Flag possible duplicate",
  separate: "Keep cases separate",
  link: "Link cases",
  unlink: "Reverse link",
  policy: "Edit policy",
  urgency: "Confirm urgency",
  override: "Move queue position",
  withdraw: "Withdraw override",
  acknowledge: "Acknowledge alert",
  escalate: "Escalate alert",
  followup: "Record follow-up",
}
export type Kind = keyof typeof actions
export const actionGrants: Record<Kind, string> = {
  confirm: "incident:verify", correct: "incident:verify", defer: "incident:verify", clarify: "incident:verify",
  candidate: "incident:associate", separate: "incident:associate", link: "incident:associate", unlink: "incident:associate",
  policy: "incident:priority-policy",
  urgency: "incident:priority-change", override: "incident:priority-change", withdraw: "incident:priority-change",
  acknowledge: "incident:alert-manage", escalate: "incident:alert-manage", followup: "incident:alert-manage",
}
export type Scope = { id: string; name: string }
export type Policy = {
  levels: { name: string; followup_minutes: number; escalation_minutes: number }[]
  stale_minutes: number
}
export type Event = {
  action_id: string
  kind: string
  actor_id: string | null
  at: string
  reason: string
  case_id: string | null
  other_id: string | null
  details: Record<string, unknown>
}
export type Row = {
  id: string
  report_id: string
  case_version: number
  report_version: number
  synthetic: boolean
  anchor_id: string
  members: string[]
  candidates: string[]
  description: string
  location_label: string | null
  people_count: number
  categories: string[]
  created_at: string | null
  first_received_at: string | null
  verification: string
  verified_needs: string[] | null
  flags: string[]
  stale: boolean | null
  urgency: string | null
  rank: number | null
  effective_rank: number | null
  override_position: number | null
  waiting_since: string | null
  due_at: string | null
  alert_id: string | null
  detected_at: string | null
  alert_due_at: string | null
  acknowledged: boolean
  escalated: boolean
  escalate_at: string | null
  blockers: string[]
  history: Event[]
}
export type Snapshot = {
  sweep_seconds?: number
  items: Row[]
  total: number
  page: number
  page_size: number
  version: string
  observed_at: string
  policy: Policy | null
  last_sweep: string | null
  policy_history: Event[]
}
export type Command = {
  scope_id: string
  version: string
  action_id: string
  kind: Kind
  reason: string
  case_id?: string
  other_id?: string
  needs?: string[]
  urgency?: string
  position?: number
  policy?: Policy
  alert_id?: string
}
export type Impact = { affected: number; overdue: number }
export type RuleSource = {
  case_id: string
  report_id: string
  report_version: number
  household_id: string
  household_label: string | null
  created_at: string | null
  received_at: string | null
}
export type RuleEvidence = {
  rule: string
  rule_version: number
  observed_at: string
  source: RuleSource
  other_source: RuleSource | null
  values: Record<string, unknown>
}
type RuleSnapshot = { items: RuleEvidence[]; version: string }
export type Evidence = { row: Row; detail: Detail; snapshot: Snapshot; rules: RuleEvidence[] }
export type Review = { snapshot: Snapshot; primary?: Evidence; comparison?: Evidence }
export type Target = { kind: Kind; caseId?: string; otherId?: string }
export type Read<T> = { data?: T; error?: number; loading: boolean }

export const pageSize = 25
export const isUuid = (value: string | null): value is string =>
  !!value && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
export const searchPath = (mode: Mode) => mode === "verification" ? "/verification/search" : "/priority/search"
const caseSearch = (scope: string, id: string) => JSON.stringify({ scope_id: scope, case_id: id })
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value)
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string")
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0
const time = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value))

export function isPolicy(value: unknown): value is Policy {
  return record(value) && positive(value.stale_minutes) && Array.isArray(value.levels) && value.levels.length > 0 &&
    value.levels.every(level => record(level) && typeof level.name === "string" && !!level.name.trim() &&
      positive(level.followup_minutes) && positive(level.escalation_minutes)) &&
    new Set(value.levels.map(level => level.name.trim().toLowerCase())).size === value.levels.length
}
export function positive(value: unknown): value is number {
  return isCount(value) && value > 0
}
function isEvent(value: unknown): value is Event {
  return record(value) && typeof value.action_id === "string" && typeof value.kind === "string" && time(value.at) &&
    typeof value.reason === "string" && record(value.details)
}
function isRow(value: unknown): value is Row {
  return record(value) && typeof value.id === "string" && typeof value.report_id === "string" &&
    positive(value.case_version) && positive(value.report_version) && typeof value.synthetic === "boolean" &&
    typeof value.anchor_id === "string" && typeof value.description === "string" && isCount(value.people_count) &&
    typeof value.verification === "string" && strings(value.members) && strings(value.candidates) &&
    strings(value.categories) && (value.verified_needs === null || strings(value.verified_needs)) &&
    strings(value.flags) && strings(value.blockers) && Array.isArray(value.history) && value.history.every(isEvent) &&
    [value.rank,value.effective_rank,value.override_position].every(n=>n===null||positive(n)) &&
    [value.acknowledged,value.escalated].every(v=>typeof v==="boolean") &&
    [value.created_at,value.first_received_at,value.waiting_since,value.due_at,value.escalate_at].every(v=>v===null||time(v)) &&
    [value.urgency,value.alert_id,value.location_label].every(v=>v===null||typeof v==="string") &&
    (value.stale===null||typeof value.stale==="boolean")
}
export function isSnapshot(value: unknown): value is Snapshot {
  return record(value) && Array.isArray(value.items) && value.items.every(isRow) && isCount(value.total) &&
    positive(value.page) && positive(value.page_size) && typeof value.version === "string" && !!value.version &&
    time(value.observed_at) && (value.policy === null || isPolicy(value.policy)) &&
    (value.last_sweep === null || time(value.last_sweep)) && Array.isArray(value.policy_history) && value.policy_history.every(isEvent)
}
export function isScopes(value: unknown): value is { items: Scope[] } {
  return record(value) && Array.isArray(value.items) &&
    value.items.every(scope => record(scope) && typeof scope.id === "string" && typeof scope.name === "string")
}
export function isImpact(value: unknown): value is Impact {
  return record(value) && isCount(value.affected) && isCount(value.overdue)
}
function isDetail(value: unknown): value is Detail {
  return record(value) && typeof value.id === "string" && typeof value.report_id === "string" &&
    positive(value.case_version) && positive(value.report_version) &&
    (value.original === null && value.first_received_at === null ? [value.current] : [value.original, value.current]).every(revision =>
      record(revision) && positive(revision.report_version) && record(revision.payload) &&
      typeof revision.payload.description === "string" && isCount(revision.payload.people_count) &&
      strings(revision.payload.categories) && record(revision.payload.location))
}
function isRuleSource(value: unknown): value is RuleSource {
  return record(value) && typeof value.case_id === "string" && typeof value.report_id === "string" &&
    positive(value.report_version) && typeof value.household_id === "string" &&
    (value.household_label === null || typeof value.household_label === "string")
}
function isRuleSnapshot(value: unknown): value is RuleSnapshot {
  return record(value) && typeof value.version === "string" && Array.isArray(value.items) &&
    value.items.every(rule => record(rule) && typeof rule.rule === "string" && positive(rule.rule_version) &&
      time(rule.observed_at) && isRuleSource(rule.source) && (rule.other_source === null || isRuleSource(rule.other_source)) && record(rule.values))
}

export async function request<T>(
  path: string, body: string | undefined, validate: (value: unknown) => value is T, signal: AbortSignal,
) {
  const deadline = AbortSignal.timeout(15_000)
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.any([signal, deadline]),
    ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body }),
  })
  if (!response.ok) throw response.status
  const data: unknown = await response.json()
  if (!validate(data)) throw 502
  return data
}

export async function readEvidence(mode: Mode, scope: string, id: string, signal: AbortSignal): Promise<Evidence> {
  const query = caseSearch(scope, id)
  const snapshot = await request(searchPath(mode), query, isSnapshot, signal)
  const row = snapshot.items.find(item => item.id === id)
  if (!row) throw 404
  const [detail, rules] = await Promise.all([
    request(`/incidents/${encodeURIComponent(id)}`, undefined, isDetail, signal),
    row.flags.length ? request("/verification/evidence", query, isRuleSnapshot, signal) : undefined,
  ])
  if (detail.id !== id || detail.report_id !== row.report_id) throw 404
  if (detail.case_version !== row.case_version || detail.report_version !== row.report_version) throw 409
  if (rules && rules.version !== snapshot.version) throw 409
  return { row, detail, snapshot, rules: rules?.items ?? [] }
}

export async function readReview(mode: Mode, scope: string, target: Target, signal: AbortSignal): Promise<Review> {
  const [primary, comparison] = await Promise.all([
    target.caseId && readEvidence(mode, scope, target.caseId, signal),
    target.otherId && readEvidence(mode, scope, target.otherId, signal),
  ])
  const snapshot = primary ? primary.snapshot : await request(
    searchPath(mode), JSON.stringify({ scope_id: scope, page_size: 1 }), isSnapshot, signal,
  )
  if (comparison && comparison.snapshot.version !== snapshot.version) throw 409
  return { snapshot, primary: primary || undefined, comparison: comparison || undefined }
}

export function send(command: Command, signal: AbortSignal) {
  return request("/verification/actions", JSON.stringify(command), (value): value is Event =>
    isEvent(value) && value.action_id === command.action_id && value.kind === command.kind &&
    value.case_id === (command.case_id ?? null) && value.other_id === (command.other_id ?? null), signal)
}

export function useResource<T>(
  key: string | null, read: (signal: AbortSignal) => Promise<T>, revision: number, onDenied: (status: number) => void,
  onMissing?: () => void,
): Read<T> {
  const [result, setResult] = useState<{ key: string; read: typeof read; revision: number; data?: T; error?: number }>()
  useEffect(() => {
    if (key === null) return
    const controller = new AbortController()
    void read(controller.signal).then(
      data => {
        if (!controller.signal.aborted) setResult({ key, read, revision, data })
      },
      reason => {
        if (controller.signal.aborted) return
        const error = typeof reason === "number" ? reason : 503
        if (error === 401 || error === 403) onDenied(error)
        if (error === 404) onMissing?.()
        setResult(previous => ({
          key, read, revision, error,
          data: transientStatus(error) && previous?.key === key ? previous.data : undefined,
        }))
      },
    )
    return () => controller.abort()
  }, [key, read, revision, onDenied, onMissing])
  const current = key === null || result?.key !== key ? undefined : result
  const loading = key !== null && (current?.revision !== revision || current?.read !== read)
  return { data: current?.data, error: loading ? undefined : current?.error, loading }
}

export function utc(value?: string | null) {
  return time(value) ? `${new Date(value).toISOString().slice(0, 19).replace("T", " ")} UTC` : "Unavailable"
}

export function effectiveRankChange(event: Event) {
  if (event.kind !== "override" && event.kind !== "withdraw") return
  const { previous_effective_rank: before, effective_rank: after } = event.details
  if (!(positive(before) || before === null) || !(positive(after) || after === null)) return
  return `${before ?? "Unranked"} → ${after ?? "Unranked"}`
}

export function transientStatus(status: number) {
  return status >= 500 || status === 408 || status === 429
}
