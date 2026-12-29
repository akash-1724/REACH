import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { useSearchParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, ClipboardCheck, ListOrdered, MapPin, RefreshCw, Search } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ActionDialog } from "./coordination-action"
import {
  actionGrants, actions, filters, isScopes, isSnapshot, isUuid, pageSize, readEvidence, request, searchPath, sorts, transientStatus, useResource, utc,
  type Event, type Filter, type Kind, type Mode, type Scope, type Snapshot, type Review, type Target, type Read,
} from "./coordination-data"
import { Comparison, History, PriorityEvidence, ReportEvidence, keyboard, panel, verificationBadge } from "./coordination-evidence"
import { fieldLabelClass, nativeSelectClass, alertBannerClass, successBannerClass, warningBannerClass, StatusPill } from "./ui-styles"

type Props = { mode: Mode; permissions: readonly string[]; onUnauthorized: (status: number) => void }
type Sort = keyof typeof sorts
const filterChoices: Record<Mode, Filter[]> = {
  verification: ["all", "pending", "conflicting", "stale", "duplicates", "reassessment"],
  alerts: ["all", "overdue", "escalated", "unranked", "reassessment"],
}
const control = "h-9 border-slate-500 focus-visible:ring-blue-700 dark:border-slate-400 dark:focus-visible:ring-blue-300"
const verdicts: Kind[] = ["confirm", "correct", "defer", "clarify"]

function RequestState({ read, object }: { read: Read<unknown>; object: string }) {
  if (read.loading) return <p role="status" className="text-sm text-muted-foreground">{read.data ? `Refreshing ${object}…` : `Loading ${object}…`}</p>
  if (!read.error) return null
  const text = read.error === 404 ? `This ${object} is unavailable.` :
    read.error === 409 ? `The ${object} changed while loading. Refresh to compare current records.` :
      `Could not load ${object}.${read.data ? " The last confirmed view is displayed; decisions are paused." : " Try refreshing."}`
  return <p role="alert" className={read.data ? warningBannerClass : alertBannerClass}>{text}</p>
}

function Queue({ mode, sort, snapshot, selected, onSelect }: {
  mode: Mode; sort: Sort; snapshot: Snapshot; selected: string; onSelect: (id: string) => void
}) {
  if (snapshot.items.length === 0) return <div className="grid gap-2 px-4 py-9 sm:px-5">
    <p className="font-medium">No cases match this queue.</p>
    <p className="text-sm text-muted-foreground">Change the filter or search to review other cases in this scope.</p>
  </div>
  return <ul className="divide-y divide-border">
    {snapshot.items.map((row, index) => <li key={row.id}>
      {mode === "alerts" && sort === "default" && snapshot.items[0]?.escalated &&
        (index === 0 || snapshot.items[index - 1]?.escalated !== row.escalated) &&
        <h3 className="border-b border-border bg-muted/55 px-4 py-2 text-xs font-semibold text-muted-foreground sm:px-5">
          {row.escalated ? "Escalation review lane" : "Other queue entries"}
        </h3>}
      <button type="button" aria-label={`Open case ${row.id}`} aria-current={row.id === selected ? "true" : undefined}
        className={cn(
          "flex w-full min-w-0 items-start gap-3 px-4 py-3 text-left sm:px-5",
          row.id === selected ? "bg-[#eff6ff] shadow-[inset_3px_0_0_#1d4ed8] dark:bg-blue-950/50 dark:shadow-[inset_3px_0_0_#93c5fd]" : "hover:bg-muted/60",
          keyboard,
        )}
        onClick={() => onSelect(row.id)}>
        {mode === "alerts" && <span title={row.effective_rank != null ? "Effective position" : "Unranked"}
          className="mt-0.5 min-w-7 shrink-0 font-mono text-sm font-semibold tabular-nums text-muted-foreground">
          {row.effective_rank != null ? `#${row.effective_rank}` : "—"}
        </span>}
        <span className="grid min-w-0 flex-1 gap-1.5">
          <span className="line-clamp-2 text-sm font-semibold [overflow-wrap:anywhere]">{row.description || "No description supplied"}</span>
          <span className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
            <MapPin aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{row.location_label || "Location unknown"}</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {mode === "verification" ? <>
              {verificationBadge(row)}
              {!!row.flags.length && <StatusPill tone="amber" label={`${row.flags.length} ${row.flags.length === 1 ? "flag" : "flags"}`} />}
              {row.stale && <StatusPill tone="slate" label="Stale" />}
            </> : <>
              <span className="text-xs font-medium [overflow-wrap:anywhere]">{row.urgency ?? "Urgency unconfirmed"}</span>
              {row.escalated && <StatusPill tone="amber" label="Escalation review" />}
              {row.alert_id && <StatusPill tone="rose" label="Overdue" />}
              {row.acknowledged && <StatusPill tone="blue" label="Acknowledged" />}
            </>}
          </span>
          {mode === "alerts" && row.due_at && <span className="text-xs tabular-nums text-muted-foreground">Due {utc(row.due_at)}</span>}
          <span className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.id}</span>
        </span>
      </button>
    </li>)}
  </ul>
}

function PolicyOverview({ snapshot, onEdit, disabled }: { snapshot: Snapshot; onEdit?: () => void; disabled: boolean }) {
  const delayed = snapshot.sweep_seconds !== undefined && (!snapshot.sweep_seconds || !snapshot.last_sweep ||
    Date.parse(snapshot.observed_at) - Date.parse(snapshot.last_sweep) > snapshot.sweep_seconds * 2000)
  return <section className={cn(panel, "grid gap-4 p-4 sm:p-5")} aria-label="Priority policy">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="grid gap-1.5">
        <h2 className="font-semibold">Priority policy</h2>
        <p className="text-sm text-muted-foreground">
          {snapshot.policy ? `Stale interval: ${snapshot.policy.stale_minutes} min. Urgency levels are shown highest first.` :
            "No policy is configured. Automatic ranks, deadlines and staleness calculations are unavailable."}
        </p>
      </div>
      {onEdit && <Button variant="outline" onClick={onEdit} disabled={disabled}>Edit policy</Button>}
    </div>
    {snapshot.policy && <ol className="divide-y divide-border border-y border-border text-sm">
      {snapshot.policy.levels.map((level, index) => <li key={level.name} className="grid grid-cols-[minmax(0,1fr)] gap-1 py-2 sm:grid-cols-[minmax(7rem,1fr)_minmax(0,2fr)] sm:gap-4">
        <span className="font-medium [overflow-wrap:anywhere]">{index + 1}. {level.name}</span>
        <span className="text-muted-foreground">Follow-up: {level.followup_minutes} min · Escalation: {level.escalation_minutes} min overdue</span>
      </li>)}
    </ol>}
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
      <span>Observed {utc(snapshot.observed_at)}</span>
      <span>Last successful sweep: {utc(snapshot.last_sweep)}</span>
      {snapshot.policy && delayed && <span role="status" className={warningBannerClass}>Deadline checks are delayed or disabled. More cases may be overdue.</span>}
    </div>
    {snapshot.policy_history.length > 0 && <details>
      <summary className={cn("w-fit cursor-pointer rounded text-sm font-medium", keyboard)}>Show policy history</summary>
      <div className="mt-3"><History events={snapshot.policy_history} title="Policy history" /></div>
    </details>}
  </section>
}

export function Coordination({ mode, permissions, onUnauthorized }: Props) {
  const [params] = useSearchParams()
  const linkedScope = params.get("scope")?.toLowerCase()
  const linkedCase = params.get("case")
  const filterParam = params.get("filter")
  const linkedFilter = filterChoices[mode].find(filter => filter === filterParam) ?? "all"
  const title = mode === "verification" ? "Information Verification" : "Priority & Alerts"
  const [denied, setDenied] = useState(false)
  const [scopeChoice, setScopeChoice] = useState("")
  const [retrieval, setRetrieval] = useState(0)
  const clearAccess = useCallback((status: number) => {
    setDenied(true)
    setScopeChoice("")
    onUnauthorized(status)
  }, [onUnauthorized])
  const loadScopes = useCallback((signal: AbortSignal) => request("/verification/scopes", undefined, isScopes, signal), [])
  const scopes = useResource(denied ? null : "scopes", loadScopes, retrieval, clearAccess)
  const available = scopes.data?.items ?? []
  const scopeId = scopeChoice || linkedScope || available[0]?.id
  const scope = available.find(option => option.id === scopeId)
  const unavailableLink = !!linkedScope && !scopeChoice && !!scopes.data && !scope
  return <div className="grid min-w-0 gap-5">
    <header className="grid gap-2">
      <h1>{title}</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">
        {mode === "verification" ? "Review source reports, record verified needs, and compare cases that may describe the same incident." :
          "Review confirmed urgency, overdue follow-up, and the evidence behind each queue position."}
      </p>
    </header>
    {denied ? <p role="alert" className={alertBannerClass}>Access changed. Protected evidence and drafts were cleared.</p> :
      <>
        <div className="grid max-w-xl gap-2">
          {available.length > 0 && <label className={fieldLabelClass}>
            Review scope
            <select className={cn(nativeSelectClass, control, "sm:max-w-xs")} value={scope?.id ?? ""} onChange={event => setScopeChoice(event.target.value)}>
              {!scope && <option value="" disabled>Select a scope</option>}
              {available.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>}
          <RequestState read={scopes} object="review scopes" />
          {scopes.error && <Button className="justify-self-start" variant="outline" onClick={() => setRetrieval(value => value + 1)}>Retry scopes</Button>}
          {unavailableLink && <p role="alert" className={alertBannerClass}>This linked scope is unavailable. Select an authorised scope to continue.</p>}
          {scopes.data && !available.length && <p className="text-sm text-muted-foreground">No authorised review scopes were returned.</p>}
        </div>
        {scope && <ScopedWorkspace key={`${mode}:${scope.id}:${params}:${permissions.join(",")}`} mode={mode} scope={scope} permissions={permissions}
          initialCase={(!linkedScope || linkedScope === scope.id) && isUuid(linkedCase) ? linkedCase.toLowerCase() : ""}
          invalidCase={!!linkedCase && !isUuid(linkedCase)} initialFilter={linkedFilter} onDenied={clearAccess} />}
      </>}
  </div>
}

function ScopedWorkspace({ mode, scope, permissions, initialCase, invalidCase, initialFilter, onDenied }: {
  mode: Mode; scope: Scope; permissions: Props["permissions"]; initialCase: string; invalidCase: boolean; initialFilter: Filter; onDenied: Props["onUnauthorized"]
}) {
  const [filter, setFilter] = useState<Filter>(initialFilter)
  const [sort, setSort] = useState<Sort>("default")
  const [searchDraft, setSearchDraft] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(initialCase)
  const [otherInput, setOtherInput] = useState("")
  const [otherId, setOtherId] = useState("")
  const [compareError, setCompareError] = useState("")
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState<{ target: Target; review: Review; trigger: HTMLElement | null }>()
  const [receipt, setReceipt] = useState<Event>()
  const [notice, setNotice] = useState("")
  const allowed = (kind: Kind) => permissions.includes(actionGrants[kind])
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  const deepLinkFocused = useRef(false)
  const otherControl = useRef<HTMLInputElement>(null)
  const queueHeading = useRef<HTMLHeadingElement>(null)
  const id = scope.id
  const body = JSON.stringify({ scope_id: id, search: search || undefined, filter, sort, page, page_size: pageSize })
  const readQueue = useCallback((signal: AbortSignal) => request(searchPath(mode), body, isSnapshot, signal), [mode, body])
  const readSelected = useCallback((signal: AbortSignal) => readEvidence(mode, id, selected, signal), [mode, id, selected])
  const readOther = useCallback((signal: AbortSignal) => readEvidence(mode, id, otherId, signal), [mode, id, otherId])
  const clearMissingPrimary = useCallback(() => {
    setDraft(current => current?.target.caseId ? undefined : current)
    setReceipt(current => current?.case_id ? undefined : current)
    setOtherId("")
    setOtherInput("")
    setCompareError("")
  }, [])
  const clearMissingComparison = useCallback(() => {
    setDraft(current => current?.target.otherId ? undefined : current)
    setReceipt(current => current?.other_id ? undefined : current)
    setOtherInput("")
  }, [])
  const clearMissingScope = useCallback(() => {
    setDraft(undefined)
    setReceipt(undefined)
    setSelected("")
    setOtherId("")
    setOtherInput("")
    setCompareError("")
  }, [])
  const queue = useResource(body, readQueue, revision, onDenied, clearMissingScope)
  const primary = useResource(selected || null, readSelected, revision, onDenied, clearMissingPrimary)
  const comparison = useResource(otherId || null, readOther, revision, onDenied, clearMissingComparison)
  const primaryRow = primary.data?.row
  const otherRow = comparison.data?.row
  const policySnapshot = queue.data
  const selectedReady = primary.data && !primary.loading && !primary.error && queue.data && !queue.loading && !queue.error
  const versionsAgree = primary.data?.snapshot.version === queue.data?.version
  const pairReady = !!(selectedReady && versionsAgree && comparison.data && !comparison.loading && !comparison.error &&
    comparison.data.snapshot.version === primary.data?.snapshot.version)
  const canAct = !!(selectedReady && versionsAgree)
  const actionable = primaryRow?.anchor_id === primaryRow?.id
  const openAlert = actionable && !!primaryRow?.alert_id
  const differentProvenance = primaryRow && otherRow && primaryRow.synthetic !== otherRow.synthetic
  const linkedPair = primaryRow && otherRow && (primaryRow.anchor_id === otherRow.id || otherRow.anchor_id === primaryRow.id)
  const sameGroup = primaryRow && otherRow && primaryRow.anchor_id === otherRow.anchor_id
  const linkable = primaryRow && otherRow && primaryRow.anchor_id === primaryRow.id && otherRow.anchor_id === otherRow.id &&
    (!primaryRow.members.some(member => member !== primaryRow.id) || !otherRow.members.some(member => member !== otherRow.id))
  const related = primaryRow ? [...new Set([primaryRow.anchor_id, ...primaryRow.members, ...primaryRow.candidates])].filter(caseId => caseId !== selected) : []

  useEffect(() => {
    if (!initialCase || primaryRow?.id !== initialCase || deepLinkFocused.current) return
    deepLinkFocused.current = true
    if (document.activeElement === document.body) reviewHeading.current?.focus()
  }, [initialCase, primaryRow?.id])

  function refresh() { setRevision(value => value + 1) }

  function clearComparison() {
    setOtherId("")
    setOtherInput("")
    setCompareError("")
  }

  function selectCase(caseId: string) {
    if (caseId !== selected) clearComparison()
    setSelected(caseId)
    setNotice("")
    reviewHeading.current?.focus()
  }

  function compare(caseId: string) {
    if (!isUuid(caseId) || caseId.toLowerCase() === selected.toLowerCase()) {
      setCompareError("Enter a different case’s full ID (UUID).")
      otherControl.current?.focus()
      return
    }
    setCompareError("")
    const normalized = caseId.toLowerCase()
    setOtherInput(normalized)
    if (normalized !== otherId) setOtherId(normalized)
    else refresh()
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    setPage(1)
    if (search === searchDraft.trim()) refresh()
    setSearch(searchDraft.trim())
  }

  function begin(kind: Kind, pair = false) {
    if (!allowed(kind)) return
    if (kind === "policy") {
      if (!policySnapshot || queue.error || queue.loading) return
      setDraft({ target: { kind }, review: { snapshot: policySnapshot }, trigger: document.activeElement as HTMLElement | null })
      return
    }
    if (!primary.data || !canAct || (pair && !pairReady)) return
    setDraft({
      target: { kind, caseId: selected, ...(pair && { otherId }) },
      review: { snapshot: primary.data.snapshot, primary: primary.data, comparison: pair ? comparison.data : undefined },
      trigger: document.activeElement as HTMLElement | null,
    })
  }

  function inaccessible(status: number) {
    setDraft(undefined)
    setReceipt(undefined)
    clearComparison()
    setSelected("")
    if (status === 401 || status === 403) onDenied(status)
    else {
      setNotice("The requested evidence is no longer available. The action draft was cleared.")
      refresh()
    }
  }

  function committed(event: Event) {
    setDraft(undefined)
    setReceipt(event)
    setNotice("")
    refresh()
  }

  // A consented action can only use the protected records which are still visible.
  const covered = !primary.error || transientStatus(primary.error) || primary.error === 409
  const comparisonCovered = !comparison.error || transientStatus(comparison.error) || comparison.error === 409
  return <>
    {receipt && <p className={successBannerClass} role="status">
      <strong>{actions[receipt.kind as Kind] ?? "Action"} recorded.</strong> {utc(receipt.at)}
      {queue.error || primary.error || comparison.error ? " The receipt is confirmed; some refreshed records are unavailable." : ""}
    </p>}
    {notice && <p role="alert" className={alertBannerClass}>{notice}</p>}
    {invalidCase && !selected && <p className={warningBannerClass} role="alert">The linked case ID is invalid. Choose a case from the queue.</p>}
    {mode === "alerts" && policySnapshot && <PolicyOverview snapshot={policySnapshot} onEdit={allowed("policy") ? () => begin("policy") : undefined} disabled={queue.loading || !!queue.error} />}
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(18rem,0.82fr)_minmax(0,1.65fr)]">
      <section className={cn(panel, "grid")} aria-labelledby="coordination-queue-heading">
        <div className="grid gap-4 px-4 pt-4 pb-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="coordination-queue-heading" tabIndex={-1} ref={queueHeading} className="flex items-center gap-2 text-base font-semibold">
              {mode === "verification" ? <ClipboardCheck aria-hidden className="size-4" /> : <ListOrdered aria-hidden className="size-4" />}
              {mode === "verification" ? "Review queue" : "Priority queue"}
            </h2>
            <Button variant="outline" size="sm" className="min-h-8" onClick={refresh}>
              <RefreshCw aria-hidden /> Refresh queue
            </Button>
          </div>
          <form onSubmit={submitSearch} className="flex items-end gap-2">
            <label className={cn(fieldLabelClass, "min-w-0 flex-1")}>Search cases
              <Input className={control} placeholder="ID or location" value={searchDraft} maxLength={4000} onChange={event => setSearchDraft(event.target.value)} />
            </label>
            <Button type="submit" variant="outline" className="h-9"><Search aria-hidden /> Search</Button>
          </form>
          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
            <label className={fieldLabelClass}>Queue filter
              <select className={cn(nativeSelectClass, control)} value={filter} onChange={event => { setFilter(event.target.value as Filter); setPage(1) }}>
                {filterChoices[mode].map(value => <option key={value} value={value}>{filters[value]}</option>)}
              </select>
            </label>
            <label className={fieldLabelClass}>Sort queue
              <select className={cn(nativeSelectClass, control)} value={sort} onChange={event => { setSort(event.target.value as Sort); setPage(1) }}>
                {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <RequestState read={queue} object="queue" />
          {queue.data && <p className="text-xs tabular-nums text-muted-foreground" role="status">
            {queue.data.total} matching {mode === "verification" ? "report" : "case"}{queue.data.total === 1 ? "" : "s"} · {utc(queue.data.observed_at)}
          </p>}
        </div>
        {queue.data && <div className="border-t border-border">
          <Queue mode={mode} sort={sort} snapshot={queue.data} selected={selected} onSelect={selectCase} />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 sm:px-5">
            <span className="text-sm text-muted-foreground">Page {queue.data.page} of {Math.max(1, Math.ceil(queue.data.total / queue.data.page_size))}</span>
            <div className="flex gap-1.5">
              <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={queue.data.page <= 1 || queue.loading}
                onClick={() => setPage(queue.data!.page - 1)}><ChevronLeft aria-hidden /></Button>
              <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={queue.loading || queue.data.page * queue.data.page_size >= queue.data.total}
                onClick={() => setPage(queue.data!.page + 1)}><ChevronRight aria-hidden /></Button>
            </div>
          </div>
        </div>}
      </section>
      <section className={cn(panel, "grid gap-5 p-4 sm:p-5")} aria-labelledby="coordination-case-heading">
        <header className="grid gap-2">
          <h2 id="coordination-case-heading" ref={reviewHeading} tabIndex={-1} className="text-lg font-semibold" >
            {mode === "verification" ? "Case review" : "Priority and follow-up review"}
          </h2>
          {!selected && <p className="text-sm text-muted-foreground">Open a case in the queue to inspect evidence and available actions.</p>}
          {primaryRow && <>
            <div className="flex flex-wrap gap-2">
              {verificationBadge(primaryRow)}
              {primaryRow.synthetic && <StatusPill tone="slate" label="Synthetic report" />}
            </div>
            <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{primaryRow.id}</p>
          </>}
          <RequestState read={primary} object="case evidence" />
          {selectedReady && !versionsAgree && <p className={warningBannerClass} role="alert">The queue and case were read at different versions. Refresh before recording a decision.</p>}
        </header>
        {primary.data && mode === "verification" && <>
          {allowed("confirm") && <section className="grid gap-3 border-y border-border py-4" aria-label="Verification decisions">
            <h3 className="font-semibold">Verification decisions</h3>
            <div className="flex flex-wrap gap-2">
              {verdicts.map(verdict => <Button key={verdict} variant={verdict === "confirm" ? "default" : "outline"}
                disabled={!canAct} onClick={() => begin(verdict)}>{actions[verdict]}</Button>)}
            </div>
          </section>}
          {allowed("candidate") && <section className="grid gap-3" aria-label="Case associations">
            <h3 className="font-semibold">Case associations</h3>
            <p className="text-sm text-muted-foreground">Compare two sources before flagging a possible duplicate, keeping cases separate, or changing shared membership.</p>
            {related.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border">{
              related.map(caseId => <li key={caseId} className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-2">
                <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">{caseId}</span>
                <Button size="sm" variant="outline" aria-label={`Compare case ${caseId}`} onClick={() => compare(caseId)}>
                  {primaryRow?.anchor_id === caseId ? "Inspect anchor" : primaryRow?.members.includes(caseId) ? "Inspect member" : "Inspect candidate"}
                </Button>
              </li>)}
            </ul>}
            <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); compare(otherInput.trim()) }}>
              <label className={cn(fieldLabelClass, "min-w-0 flex-1 basis-40")}>Comparison case ID
                <Input className={control} ref={otherControl} value={otherInput} aria-invalid={!!compareError} aria-describedby={compareError ? "coordination-compare-error" : undefined}
                  onChange={event => {
                    setOtherInput(event.target.value)
                    setOtherId("")
                    setCompareError("")
                  }} />
              </label>
              <Button variant="outline" className="h-9" type="submit">Compare cases</Button>
            </form>
            {compareError && <p id="coordination-compare-error" role="alert" className={alertBannerClass}>{compareError}</p>}
            <RequestState read={comparison} object="comparison evidence" />
            {comparison.error === 404 && <Button className="justify-self-start" variant="ghost" onClick={clearComparison}>Clear comparison</Button>}
            {comparison.data && <>
              <Comparison one={primary.data} two={comparison.data} />
              {!comparison.loading && !comparison.error && !primary.loading && primary.data.snapshot.version !== comparison.data.snapshot.version &&
                <p role="alert" className={warningBannerClass}>The sources were read at different versions. Refresh before acting on this comparison.</p>}
              <div className="flex flex-wrap gap-2">
                {!sameGroup && <>
                  <Button variant="outline" disabled={!pairReady || differentProvenance} onClick={() => begin("candidate", true)}>{actions.candidate}</Button>
                  <Button variant="outline" disabled={!pairReady || differentProvenance} onClick={() => begin("separate", true)}>{actions.separate}</Button>
                </>}
                {linkable && <Button variant="outline" disabled={!pairReady || differentProvenance} onClick={() => begin("link", true)}>{actions.link}</Button>}
                {linkedPair && <Button variant="outline" disabled={!pairReady} onClick={() => begin("unlink", true)}>{actions.unlink}</Button>}
                <Button variant="ghost" onClick={clearComparison}>Clear comparison</Button>
              </div>
            </>}
          </section>}
          <ReportEvidence evidence={primary.data} />
          <History events={primary.data.row.history} />
        </>}
        {primary.data && mode === "alerts" && <>
          <PriorityEvidence evidence={primary.data} />
          {(!actionable || allowed("urgency") || (openAlert && allowed("acknowledge"))) && <section className="grid gap-3 border-y border-border py-4" aria-label="Priority and alert actions">
            <h3 className="font-semibold">Priority and alert actions</h3>
            {actionable ? <div className="flex flex-wrap gap-2">
              {allowed("urgency") && <>
                <Button variant="outline" onClick={() => begin("urgency")} disabled={!canAct || !primary.data.snapshot.policy}>{actions.urgency}</Button>
                <Button variant="outline" onClick={() => begin("override")} disabled={!canAct || primaryRow?.rank == null}>{actions.override}</Button>
                {!!primaryRow?.override_position && <Button variant="outline" onClick={() => begin("withdraw")} disabled={!canAct}>{actions.withdraw}</Button>}
              </>}
              {openAlert && allowed("acknowledge") && <>
                <Button variant="outline" onClick={() => begin("acknowledge")} disabled={!canAct || primaryRow?.acknowledged}>{actions.acknowledge}</Button>
                <Button variant="outline" onClick={() => begin("escalate")} disabled={!canAct || primaryRow?.escalated}>{actions.escalate}</Button>
                <Button onClick={() => begin("followup")} disabled={!canAct}>{actions.followup}</Button>
              </>}
            </div> : <Button variant="outline" className="justify-self-start"
              onClick={() => selectCase(primary.data!.row.anchor_id)}>Open shared case</Button>}
          </section>}
          <History events={primary.data.row.history} title="Queue and alert history" />
          <details>
            <summary className={cn("w-fit cursor-pointer rounded text-sm font-medium", keyboard)}>Show report evidence</summary>
            <div className="mt-3"><ReportEvidence evidence={primary.data} /></div>
          </details>
        </>}
      </section>
    </div>
    {draft && allowed(draft.target.kind) && (draft.target.kind === "policy" || (covered && (!draft.target.otherId || comparisonCovered))) &&
      <ActionDialog mode={mode} scope={scope} target={draft.target} initialReview={draft.review}
        onClose={() => setDraft(undefined)} onConflict={refresh} onUnavailable={inaccessible} onCommitted={committed}
        trigger={draft.trigger} fallback={() => reviewHeading.current ?? queueHeading.current} />}
  </>
}
