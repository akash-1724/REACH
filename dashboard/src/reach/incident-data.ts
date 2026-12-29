import { useEffect, useState } from "react"

export type Access = {
  onUnauthorized?: (status: number) => void
  canSynthetic?: boolean
  canReview?: boolean
  canPrioritize?: boolean
}
export type Decision = {
  action_id: string
  kind: string
  actor_id: string | null
  at: string
  reason: string
  case_id: string | null
  other_id: string | null
  details: Record<string, unknown>
}
export type Summary = {
  scope_id?: string
  coordination?: {
    anchor_id: string
    members: string[]
    verification: string
    urgency: string | null
    effective_rank: number | null
    alert_id: string | null
    escalated: boolean
    verified_needs?: string[] | null
    history?: Decision[]
    due_at?: string | null
    waiting_since?: string | null
  }
  id: string
  report_id: string
  report_version: number
  case_version: number
  first_received_at: string | null
  received_at: string
  delivery_status: string
  team_acceptance_status: string
  rescue_progress: string
  synthetic: boolean
  categories: string[]
  people_count: number
  location_label: string | null
  emergency_type: string | null
}
export type Directory = {
  source_count?: number
  snapshot?: string
  awaiting_verification?: number | null
  overdue?: number | null
  urgencies?: string[]
  items: Summary[]
  total: number
  page: number
  page_size: number
  can_create: boolean
  observed_at: string
  newly_received: number
  period_start: string | null
  period_end: string | null
}
export type Revision = {
  report_version: number
  created_at: string
  received_at: string
  actor_id: string
  channel: string
  synthetic: boolean
  payload: {
    description: string
    people_count: number
    categories: string[]
    location: {
      latitude: number
      longitude: number
      confirmed: boolean
      label?: string | null
    }
    household_label?: string | null
    contact?: string | null
    metadata?: Record<string, string | number | null> | null
  }
}
export type Detail = Summary & {
  household_id?: string
  can_correct: boolean
  original: Revision | null
  current: Revision
  verified_needs: string[]
  history: {
    id: string
    actor_id: string
    occurred_at: string
    kind: string
    case_version: number
    report_version: number | null
    reason: string | null
    conflict_evidence?: {
      message_id: string
      expected_case_version: number | null
      people_count: number
      categories: string[]
    } | null
  }[]
}

type Result<T> = { key: string; attempt: number; data?: T; error?: number }

function validCoordination(row: Summary) {
  const review = row?.coordination
  if (review === undefined) return row?.scope_id === undefined
  return !!review && typeof review.anchor_id === "string" &&
    Array.isArray(review.members) && review.members.every(id => typeof id === "string") &&
    typeof review.verification === "string" &&
    (review.history === undefined || (Array.isArray(review.history) &&
      review.history.every(event => typeof event?.kind === "string" &&
        typeof event.reason === "string" && typeof event.action_id === "string" &&
        !!event.details && typeof event.details === "object")))
}

function validDirectory(data: Directory) {
  return Array.isArray(data?.items) && Number.isInteger(data.total) &&
    data.items.every(row => typeof row?.id === "string" && Array.isArray(row.categories) && validCoordination(row)) &&
    (data.snapshot === undefined || (typeof data.snapshot === "string" &&
      Array.isArray(data.urgencies) && Number.isInteger(data.awaiting_verification) &&
      (data.overdue === null || Number.isInteger(data.overdue))))
}

function validDetail(data: Detail, path: string) {
  return (
    typeof data?.id === "string" &&
    `/${encodeURIComponent(data.id)}` === path &&
    typeof data.report_id === "string" &&
    Number.isInteger(data.case_version) &&
    Number.isInteger(data.report_version) &&
    data.current?.report_version === data.report_version &&
    typeof data.can_correct === "boolean" &&
    typeof data.synthetic === "boolean" &&
    Array.isArray(data.history) &&
    Array.isArray(data.verified_needs) &&
    validCoordination(data) &&
    (data.original === null && data.first_received_at === null ? [data.current] : [data.original, data.current]).every(
      (revision) =>
        typeof revision?.payload?.description === "string" &&
        Array.isArray(revision.payload.categories) &&
        typeof revision.payload.location?.confirmed === "boolean"
    )
  )
}

// Retain a confirmed snapshot only for a refresh of the exact same query.
export function useIncidentRead<T>(
  path: string,
  body: string | undefined,
  onUnauthorized: Access["onUnauthorized"]
) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T>>()
  const key = path + (body ?? "")
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timeout = window.setTimeout(() => controller.abort("timeout"), 15000)
    let active = true
    async function read() {
      const response = await fetch(`/api/v1/incidents${path}`, {
        credentials: "same-origin",
        cache: "no-store",
        signal,
        ...(body && {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      })
      if (!active) return
      if (!response.ok) {
        if ([401, 403].includes(response.status))
          onUnauthorized?.(response.status)
        throw response.status
      }
      const data = await response.json()
      if (body ? !validDirectory(data) : !validDetail(data, path))
        throw 503
      if (active) setResult({ key, attempt, data })
    }
    void read()
      .catch((reason) => {
        if (!active) return
        const error = typeof reason === "number" ? reason : 503
        setResult((old) => ({
          key,
          attempt,
          error,
          data:
            (error >= 500 || error === 408 || error === 429) && old?.key === key
              ? old.data
              : undefined,
        }))
      })
      .finally(() => window.clearTimeout(timeout))
    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [path, body, key, attempt, onUnauthorized])
  const current = result?.key === key ? result : undefined
  const loading = current?.attempt !== attempt
  return {
    data: current?.data,
    error: loading ? undefined : current?.error,
    loading,
    invalidate: () => setResult({ key, attempt, error: 404 }),
    refresh: () => setAttempt((n) => n + 1),
  }
}

export function shown(value?: string | null) {
  if (!value) return "Unknown"
  if (value === "not_assigned") return "Unassigned"
  if (value === "not_started") return "Pending"
  return value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ")
}

export function timestamp(value: string | null) {
  if (!value) return "Unknown"
  if (!Number.isFinite(Date.parse(value))) return "Unknown"
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  })
}

export function age(first: string | null, observed: string) {
  if (!first) return "Unknown"
  const minutes = Math.floor((Date.parse(observed) - Date.parse(first)) / 60000)
  if (!Number.isFinite(minutes) || minutes < 0) return "Unknown"
  if (!minutes) return "Under 1 min"
  if (minutes < 60) return `${minutes} min`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  return `${Math.floor(minutes / 1440)} d ${Math.floor(minutes / 60) % 24} h`
}
