import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  actions, isImpact, isPolicy, isSnapshot, positive, readReview, request, send, type Command, type Event, type Impact,
  type Mode, type Policy, type Review, type Scope, type Target,
} from "./coordination-data"
import { ConflictComparison, Facts, needsText } from "./coordination-evidence"
import { alertBannerClass, fieldLabelClass, nativeSelectClass, textareaClass, warningBannerClass } from "./ui-styles"
import { confirmDiscardAccountChanges, useUnsavedAccountChanges } from "./use-unsaved-account-changes"

type Stage = "edit" | "confirm" | "uncertain" | "conflict"
type LevelDraft = { key: number; name: string; followup: string; escalation: string }
const control = "min-h-9 border-slate-500 focus-visible:ring-blue-700 dark:border-slate-400 dark:focus-visible:ring-blue-300"
const descriptions = {
  confirm: "Record the current report’s categories as verified needs.",
  correct: "Record a verified set of needs while preserving the reported categories.",
  defer: "Keep this report pending and record why verification must wait.",
  clarify: "Record the unresolved question for coordinator follow-up.",
  candidate: "Flag both sources for duplicate review without linking them.",
  separate: "Record why these sources should remain separate.",
  link: "Associate sources under a shared case while preserving each report and its decisions.",
  unlink: "Detach this member while preserving each source and its history.",
  policy: "Set the scope’s highest-to-lowest urgency order and time intervals in minutes.",
  urgency: "Change the confirmed urgency that feeds the calculated queue position.",
  override: "Preview a temporary move in the ranked scope queue.",
  withdraw: "Remove the active temporary move and retain the calculated queue position.",
  acknowledge: "Record that the overdue alert was seen; follow-up remains open.",
  escalate: "Record the reason this overdue condition requires coordinator review.",
  followup: "Document follow-up, close this cycle, and start the next applicable deadline.",
} satisfies Record<Target["kind"], string>

function policyDraft(policy: Policy | null): LevelDraft[] {
  return policy?.levels.map((level, key) => ({
    key, name: level.name, followup: String(level.followup_minutes), escalation: String(level.escalation_minutes),
  })) ?? [{ key: 0, name: "", followup: "", escalation: "" }]
}

export function ActionDialog({ mode, scope, target, initialReview, onClose, onConflict, onUnavailable, onCommitted, trigger, fallback }: {
  mode: Mode
  scope: Scope
  target: Target
  initialReview: Review
  onClose: () => void
  onConflict: () => void
  onUnavailable: (status: number) => void
  onCommitted: (event: Event) => void
  trigger: HTMLElement | null
  fallback: () => HTMLElement | null
}) {
  const { kind } = target
  const prefix = useId()
  const [base, setBase] = useState(initialReview)
  const [latest, setLatest] = useState<Review>()
  const [stage, setStage] = useState<Stage>("edit")
  const [reason, setReason] = useState("")
  const [needs, setNeeds] = useState(() => (initialReview.primary?.row.verified_needs ?? initialReview.primary?.row.categories ?? []).join(", "))
  const [urgency, setUrgency] = useState(initialReview.primary?.row.urgency ?? "")
  const [position, setPosition] = useState("")
  const [stale, setStale] = useState(() => String(initialReview.snapshot.policy?.stale_minutes ?? ""))
  const [levels, setLevels] = useState(() => policyDraft(initialReview.snapshot.policy))
  const [draftTouched, setDraftTouched] = useState(false)
  const nextLevel = useRef(levels.length)
  const [anchor, setAnchor] = useState(target.caseId ?? "")
  const [command, setCommand] = useState<Command>()
  const [impact, setImpact] = useState<Impact>()
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const operation = useRef<AbortController | null>(null)
  const stageHeading = useRef<HTMLHeadingElement>(null)
  const errorBox = useRef<HTMLParagraphElement>(null)
  const dirty = draftTouched || stage !== "edit" || busy
  const row = base.primary?.row
  const other = base.comparison?.row
  const alertAction = kind === "acknowledge" || kind === "escalate" || kind === "followup"
  const reviewedAlert = initialReview.primary?.row.alert_id
  const alertChanged = alertAction && !!latest && (latest.primary?.row.alert_id !== reviewedAlert ||
    latest.primary?.row.anchor_id !== target.caseId)
  const anchorOptions = row && other ? [row, other].filter(candidate => {
    const member = candidate === row ? other : row
    return candidate.anchor_id === candidate.id && member.anchor_id === member.id &&
      !member.members.some(id => id !== member.id) && candidate.synthetic === member.synthetic
  }) : []
  const selectedAnchor = anchorOptions.find(candidate => candidate.id === anchor)?.id ?? anchorOptions[0]?.id

  useUnsavedAccountChanges(dirty)
  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => { if (stage !== "edit") stageHeading.current?.focus() }, [stage])
  useEffect(() => { if (error) errorBox.current?.focus() }, [error])

  function cancel() {
    if (!operation.current && (!dirty || confirmDiscardAccountChanges())) onClose()
  }

  function start() {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setError("")
    setBusy(true)
    return controller
  }

  function finish(controller: AbortController) {
    if (operation.current !== controller) return
    operation.current = null
    if (!controller.signal.aborted) setBusy(false)
  }

  function accessError(status: unknown) {
    if (status === 401 || status === 403 || status === 404) {
      onUnavailable(status)
      return true
    }
    return false
  }

  async function compareLatest(controller: AbortController) {
    setStage("conflict")
    setLatest(undefined)
    onConflict()
    try {
      const current = await readReview(mode, scope.id, target, controller.signal)
      if (!controller.signal.aborted) setLatest(current)
    } catch (status) {
      if (!controller.signal.aborted && !accessError(status)) setError("The latest evidence is not available yet. Your draft is still here.")
    }
  }

  async function reloadConflict() {
    const controller = start()
    if (!controller) return
    try { await compareLatest(controller) } finally { finish(controller) }
  }

  function buildCommand(): Command | string {
    if (!reason.trim()) return kind === "clarify" ? "Enter the clarification question." : "Enter a reason for this decision."
    const next: Command = {
      scope_id: scope.id, version: base.snapshot.version, action_id: crypto.randomUUID(), kind, reason: reason.trim(),
      ...(target.caseId && { case_id: target.caseId }),
      ...(target.otherId && { other_id: target.otherId }),
    }
    switch (kind) {
      case "correct":
        next.needs = [...new Set(needs.split(",").map(value => value.trim()).filter(Boolean))]
        break
      case "urgency":
        if (!base.snapshot.policy?.levels.some(level => level.name === urgency)) return "Select one of the current policy’s urgency levels."
        next.urgency = urgency
        break
      case "override":
        if (row?.rank == null) return "Only ranked cases can be moved."
        if (!positive(Number(position))) return "Enter a positive whole-number queue position."
        next.position = Number(position)
        break
      case "withdraw":
        if (row?.override_position == null) return "This case no longer has an active override."
        break
      case "policy": {
        const policy = {
          stale_minutes: Number(stale),
          levels: levels.map(level => ({
            name: level.name.trim(), followup_minutes: Number(level.followup), escalation_minutes: Number(level.escalation),
          })),
        }
        if (!isPolicy(policy)) return "Give every urgency level a unique name. Use positive whole minutes for all intervals."
        next.policy = policy
        break
      }
      case "link":
        if (!row || !other || !selectedAnchor) return "These cases can no longer be linked. Check current membership and provenance."
        next.case_id = selectedAnchor
        next.other_id = selectedAnchor === row.id ? other.id : row.id
        break
      case "unlink":
        if (!row || !other || (row.anchor_id !== other.id && other.anchor_id !== row.id)) return "This link is no longer active."
        next.case_id = row.anchor_id === other.id ? other.id : row.id
        next.other_id = next.case_id === row.id ? other.id : row.id
        break
      case "acknowledge":
      case "escalate":
      case "followup":
        if (!reviewedAlert || row?.alert_id !== reviewedAlert || row.anchor_id !== row.id)
          return "The reviewed alert is no longer current. Open the current alert to start a new decision."
        if ((kind === "acknowledge" && row.acknowledged) || (kind === "escalate" && row.escalated))
          return "This alert action has already been recorded."
        next.alert_id = reviewedAlert
        break
    }
    return next
  }

  async function prepare(event: FormEvent) {
    event.preventDefault()
    const next = buildCommand()
    if (typeof next === "string") {
      setError(next)
      return
    }
    setError("")
    setCommand(next)
    if (kind !== "policy" && kind !== "override") {
      setStage("confirm")
      return
    }
    const controller = start()
    if (!controller) return
    try {
      if (kind === "override") {
        const [all, unranked] = await Promise.all(["all", "unranked"].map(filter =>
          request("/priority/search", JSON.stringify({ scope_id: scope.id, filter, page_size: 1 }), isSnapshot, controller.signal)))
        if (controller.signal.aborted) return
        if (all.version !== next.version || unranked.version !== next.version) throw 409
        const ranked = all.total - unranked.total
        if ((next.position ?? 0) > ranked) {
          setError(`Choose a position from 1 to ${ranked} in the current ranked queue.`)
          return
        }
      } else {
        const preview = await request("/priority/preview", JSON.stringify(next), isImpact, controller.signal)
        if (controller.signal.aborted) return
        setImpact(preview)
      }
      if (controller.signal.aborted) return
      setStage("confirm")
    } catch (status) {
      if (controller.signal.aborted || accessError(status)) return
      if (status === 409) await compareLatest(controller)
      else setError(kind === "override" ? "Could not check positions in the ranked queue. Your draft remains unsaved." :
        status === 422 ? "The policy was rejected. Check its levels, intervals, and whether a level in use was removed." :
          "The policy preview is unavailable. Your draft remains unsaved.")
    } finally {
      finish(controller)
    }
  }

  async function commit(retry: boolean) {
    if (!command) return
    const controller = start()
    if (!controller) return
    try {
      if (retry) {
        try { await readReview(mode, scope.id, target, controller.signal) }
        catch (status) {
          if (!controller.signal.aborted && !accessError(status)) setError("Could not revalidate access and evidence. Nothing was retried.")
          return
        }
      }
      if (controller.signal.aborted) return
      const receipt = await send(command, controller.signal)
      if (!controller.signal.aborted) onCommitted(receipt)
    } catch (status) {
      if (controller.signal.aborted || accessError(status)) return
      if (status === 409) await compareLatest(controller)
      else if (status === 422) {
        setStage("edit")
        setError("The service did not accept this decision. Check the current eligibility and entered values. Your draft is still here.")
      } else {
        setStage("uncertain")
        setError("Could not confirm whether the action was recorded. Retry the exact action when connected; no draft change has been applied locally.")
      }
    } finally {
      finish(controller)
    }
  }

  function editLatest() {
    if (!latest || alertChanged) return
    setBase(latest)
    setLatest(undefined)
    setCommand(undefined)
    setImpact(undefined)
    setError("")
    setStage("edit")
  }

  function changeLevel(key: number, field: "name" | "followup" | "escalation", value: string) {
    setLevels(existing => existing.map(level => level.key === key ? { ...level, [field]: value } : level))
  }

  return <Dialog open onOpenChange={open => { if (!open) cancel() }}>
    <DialogContent
      showCloseButton={false}
      onCloseAutoFocus={event => {
        event.preventDefault()
        if (trigger?.isConnected && trigger !== document.body && !trigger.matches(":disabled")) trigger.focus()
        else fallback()?.focus()
      }}
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto border border-border motion-reduce:animate-none sm:max-w-xl shadow-[0px_0px_0px_1px_rgba(0,0,0,0.06),0px_1px_1px_-0.5px_rgba(0,0,0,0.06),0px_3px_3px_-1.5px_rgba(0,0,0,0.06),_0px_6px_6px_-3px_rgba(0,0,0,0.06),0px_12px_12px_-6px_rgba(0,0,0,0.06),0px_24px_24px_-12px_rgba(0,0,0,0.06)]"
    >
      <DialogHeader>
        <DialogTitle className="text-lg font-semibold">{actions[kind]}</DialogTitle>
        <DialogDescription>{descriptions[kind]}</DialogDescription>
      </DialogHeader>
      {error && <p ref={errorBox} tabIndex={-1} role="alert" className={alertBannerClass}>{error}</p>}
      {busy && <p role="status" className="text-sm text-muted-foreground">Checking with the service…</p>}
      {stage === "edit" && <form className="grid gap-4" onChange={() => setDraftTouched(true)} onSubmit={prepare}>
        <fieldset className="grid min-w-0 gap-4" disabled={busy}>
          {kind === "confirm" && row && <p><strong>Reported categories:</strong> {needsText(row.categories)}</p>}
          {kind === "correct" && <div className={fieldLabelClass}>
            <label htmlFor={`${prefix}-verified`}>Verified needs (comma-separated)</label>
            <Input id={`${prefix}-verified`} className={control} value={needs} onChange={event => setNeeds(event.target.value)} aria-describedby={`${prefix}-needs`} />
            <p id={`${prefix}-needs`} className="text-xs font-normal text-muted-foreground">Leave blank to explicitly record no verified needs. Use category keys, such as medical_assistance.</p>
          </div>}
          {kind === "urgency" && <label className={fieldLabelClass}>Confirmed urgency
            <select className={cn(nativeSelectClass, control)} value={urgency} onChange={event => setUrgency(event.target.value)} required>
              <option value="">Select urgency</option>
              {base.snapshot.policy?.levels.map(level => <option key={level.name} value={level.name}>{level.name}</option>)}
            </select>
          </label>}
          {kind === "override" && <label className={fieldLabelClass}>New queue position
            <Input className={control} type="number" min={1} step={1} value={position} required onChange={event => setPosition(event.target.value)} />
          </label>}
          {kind === "link" && <>
            <label className={fieldLabelClass}>Shared case anchor
              <select className={cn(nativeSelectClass, control)} aria-describedby={`${prefix}-anchor`} value={selectedAnchor ?? ""} onChange={event => setAnchor(event.target.value)} required>
                {!anchorOptions.length && <option value="">No eligible anchor</option>}
                {anchorOptions.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.id}</option>)}
              </select>
            </label>
            <p id={`${prefix}-anchor`} className="text-xs tabular-nums [overflow-wrap:anywhere] sm:sr-only">Selected anchor: {selectedAnchor ?? "Unavailable"}</p>
            <p className={warningBannerClass}>If households differ, include explicit evidence that both reports refer to the same incident. Verified needs stay with their sources.</p>
          </>}
          {kind === "policy" && <>
            <label className={fieldLabelClass}>Stale interval (minutes)
              <Input className={control} type="number" min={1} step={1} value={stale} required onChange={event => setStale(event.target.value)} />
            </label>
            {levels.map((level, i) => <fieldset key={level.key} className="grid min-w-0 gap-2 rounded-lg border border-border p-3 sm:grid-cols-2">
              <legend className="px-1 font-medium">Level {i + 1}{i === 0 ? " · highest urgency" : ""}</legend>
              <label className={cn(fieldLabelClass, "sm:col-span-2")}>Level name {i + 1}
              <Input className={control} value={level.name} required maxLength={100} onChange={event => changeLevel(level.key, "name", event.target.value)} />
              </label>
              <label className={fieldLabelClass}>Follow-up minutes {i + 1}
                <Input className={control} type="number" min={1} step={1} value={level.followup} required onChange={event => changeLevel(level.key, "followup", event.target.value)} />
              </label>
              <label className={fieldLabelClass}>Escalation minutes {i + 1}
                <Input className={control} type="number" min={1} step={1} value={level.escalation} required onChange={event => changeLevel(level.key, "escalation", event.target.value)} />
              </label>
              {levels.length > 1 && <div className="flex flex-wrap gap-1 sm:col-span-2">
                <Button type="button" size="sm" variant="ghost" disabled={i === 0} aria-label={`Move urgency level ${i + 1} up`}
                  onClick={() => {
                    setDraftTouched(true)
                    setLevels(existing => existing.map((entry, index) => index === i - 1 ? level : index === i ? existing[i - 1] : entry))
                  }}>Move up</Button>
                <Button type="button" size="sm" variant="ghost" aria-label={`Remove urgency level ${i + 1}`}
                  onClick={() => {
                    setDraftTouched(true)
                    setLevels(existing => existing.filter(entry => entry.key !== level.key))
                  }}>Remove level</Button>
              </div>}
            </fieldset>)}
            <Button className="justify-self-start" variant="outline" type="button" disabled={levels.length >= 100} onClick={() => {
              const key = nextLevel.current++
              setDraftTouched(true)
              setLevels(existing => [...existing, { key, name: "", followup: "", escalation: "" }])
            }}>Add urgency level</Button>
          </>}
          <label className={fieldLabelClass}>{kind === "clarify" ? "Clarification question" : "Reason"}
            <textarea className={cn(textareaClass, control)} value={reason} required maxLength={4000} onChange={event => setReason(event.target.value)} />
          </label>
        </fieldset>
        <DialogFooter className="flex-col">
          <Button type="button" variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{kind === "policy" ? "Preview policy impact" : "Review action"}</Button>
        </DialogFooter>
      </form>}
      {stage === "confirm" && command && <>
        <h3 ref={stageHeading} tabIndex={-1} className="text-base font-semibold">Review before confirming</h3>
        <Facts rows={[
          ["Review scope", scope.name],
          ...(command.case_id ? [[kind === "link" || kind === "unlink" ? "Anchor case" : "Case ID", command.case_id] as [string, string]] : []),
          ...(command.other_id ? [[kind === "link" || kind === "unlink" ? "Member case" : "Comparison case", command.other_id] as [string, string]] : []),
          ...(command.alert_id ? [["Open alert", command.alert_id] as [string, string]] : []),
        ]} />
        {(kind === "link" || kind === "unlink") && <p className="text-muted-foreground">
          {kind === "link" ? "One shared queue entry will represent these sources." : "The member will return to a separate case entry."} Shared decisions require reassessment; outstanding follow-up and source evidence are retained.
        </p>}
        {kind === "unlink" && <p>Earlier deadlines may reopen if a shared follow-up did not establish which households were reached.</p>}
        {kind === "followup" && row && row.members.length > 1 &&
          <p>This closes the shared alert. Record which households were reached. If the cases are separated, earlier deadlines may reopen for review.</p>}
        {kind === "link" && anchorOptions.find(candidate => candidate.id === command.case_id)?.members.some(id => id !== command.case_id) &&
          <p className="[overflow-wrap:anywhere]"><strong>Existing group members:</strong> {anchorOptions.find(candidate => candidate.id === command.case_id)?.members.filter(id => id !== command.case_id).join(", ")}</p>}
        {command.needs && <p><strong>Verified needs:</strong> {needsText(command.needs)}</p>}
        {command.urgency && <p className="[overflow-wrap:anywhere]"><strong>Confirmed urgency:</strong> {row?.urgency ?? "Unconfirmed"} → {command.urgency}</p>}
        {command.position && <p><strong>Requested move:</strong> #{row?.effective_rank ?? row?.rank} → #{command.position} across the scope. The calculated rank remains #{row?.rank}.</p>}
        {command.policy && impact && <div className="grid gap-2">
          <Facts rows={[["Affected cases", impact.affected], ["Overdue in preview", impact.overdue], ["Stale interval", `${command.policy.stale_minutes} min`]]} />
          <ol className="list-decimal pl-5 [overflow-wrap:anywhere]">
            {command.policy.levels.map(level => <li key={level.name}>{level.name} · follow up after {level.followup_minutes} min · escalate {level.escalation_minutes} min overdue</li>)}
          </ol>
        </div>}
        <div className="rounded-lg bg-muted/60 p-3 [overflow-wrap:anywhere]"><strong>{kind === "clarify" ? "Clarification question" : "Reason"}</strong><p className="mt-1 whitespace-pre-wrap">{command.reason}</p></div>
        {kind === "clarify" && <p className="text-muted-foreground">This records the question locally. No external message is sent.</p>}
        <DialogFooter className="flex-col">
          <Button variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
          <Button variant="outline" onClick={() => setStage("edit")} disabled={busy}>Back to edit</Button>
          <Button onClick={() => void commit(false)} disabled={busy}>Confirm action</Button>
        </DialogFooter>
      </>}
      {stage === "uncertain" && <>
        <h3 ref={stageHeading} tabIndex={-1} className="text-base font-semibold">Action outcome unconfirmed</h3>
        <p className="text-muted-foreground">Retry submits the same action ID and values after checking current access. If the first request committed, the service returns its original receipt.</p>
        <DialogFooter className="flex-col">
          <Button variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
          <Button onClick={() => void commit(true)} disabled={busy}>Retry exact action</Button>
        </DialogFooter>
      </>}
      {stage === "conflict" && <>
        <h3 ref={stageHeading} tabIndex={-1} className="text-base font-semibold">Evidence changed before confirmation</h3>
        <p className="text-muted-foreground">This action did not overwrite the newer decision. Compare the snapshots before preparing a new confirmation.</p>
        <div className="rounded-lg border border-border p-3 [overflow-wrap:anywhere]"><strong>Your draft</strong><p className="mt-1 whitespace-pre-wrap">{reason}</p>
          {command?.needs && <p>Verified needs: {needsText(command.needs)}</p>}
          {command?.urgency && <p>Requested urgency: {command.urgency}</p>}
          {command?.position && <p>Requested position: #{command.position}</p>}
        </div>
        {latest && <ConflictComparison prior={base} latest={latest} />}
        {alertChanged && <p role="alert" className={warningBannerClass}>
          The reviewed alert is no longer current. Close this draft and open the current alert to record a new decision.
        </p>}
        <DialogFooter className="flex-col">
          <Button variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
          {latest ? alertChanged ? <Button onClick={onClose}>Close outdated action</Button> :
            <Button onClick={editLatest}>Review latest evidence</Button> :
            <Button onClick={() => void reloadConflict()} disabled={busy}>Reload latest evidence</Button>}
        </DialogFooter>
      </>}
    </DialogContent>
  </Dialog>
}
