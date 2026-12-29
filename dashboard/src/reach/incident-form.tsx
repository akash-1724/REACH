import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, FlaskConical } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  buildReview, categories, householdNeeds, matchesReceipt, needOptions, reconcileDraft, reporterTypes, textFields, toDraft, validate,
  type ConflictChoices, type CorrectionDetail, type Draft, type Errors, type Receipt, type ReportField, type Review,
} from "./incident-form-model"
import {
  StatusPill, alertBannerClass, fieldLabelClass, nativeSelectClass, sectionPanelClass,
  successBannerClass, textareaClass, warningBannerClass,
} from "./ui-styles"
import { confirmDiscardAccountChanges, useUnsavedAccountChanges } from "./use-unsaved-account-changes"

const incidentsPath = "/coordinator/incidents"
const timeoutMs = 15_000
const deadlineExceeded = Symbol("Request timed out")
const panelClass = cn(sectionPanelClass, "grid min-w-0 gap-5 p-4 sm:p-6")
const columnsClass = "grid min-w-0 gap-4 sm:grid-cols-2"
const controlClass = "min-w-0 border-[#64748b] focus-visible:ring-2 focus-visible:ring-[#1d4ed8] dark:border-[#94a3b8] dark:focus-visible:ring-[#93c5fd]"
const checkboxClass = "size-4 shrink-0 accent-[#1d4ed8] focus-visible:ring-2 focus-visible:ring-[#1d4ed8] dark:accent-[#93c5fd] dark:focus-visible:ring-[#93c5fd]"
const fieldErrorClass = "text-sm font-normal text-[#96282b] dark:text-[#f7b1ae]"
const requiredIndicator = <span aria-hidden="true" className="ml-1 before:content-['*']" />

type Props = {
  onUnauthorized?: (status: number) => void
  correction?: CorrectionDetail
  onCancel?: () => void
  onSaved?: () => void
  onAccessLost?: () => void
  refreshPending?: boolean
  retryRead?: () => void
}

type Phase = "edit" | "review" | "uncertain" | "conflict" | "receipt"
type Access = "loading" | "available" | "unavailable" | "error"

const reportSections = [
  ["Reporter", ["reporter_name", "reporter_type", "contact", "source", "relationship"]],
  ["Emergency", ["emergency_type", "description", "hazards", "categories"]],
  ["Location", ["location_label", "address", "locality", "landmark", "latitude", "longitude", "accuracy_m", "confirmed"]],
  ["Household", ["household_label", "people_count", "medical", "mobility", "evacuation", "accessible_transport", "shelter", "support_notes"]],
] as const

function reportLabel(field: ReportField | "confirmed") {
  if (field in textFields) return textFields[field as keyof typeof textFields].label
  const labels = {
    ...householdNeeds, reporter_type: "Reporter type", categories: "Assistance categories",
    latitude: "Latitude", longitude: "Longitude", accuracy_m: "Accuracy (metres)",
    people_count: "People count", confirmed: "Coordinate confirmation",
  }
  return labels[field as keyof typeof labels]
}

function reportValue(draft: Draft, field: ReportField | "confirmed") {
  if (field === "categories") return categories.filter(([key]) => draft.categories.includes(key)).map(([, label]) => label).join(", ")
  if (field === "confirmed") return draft.confirmed ? "Confirmed" : "Not confirmed"
  if (field === "reporter_type") return reporterTypes[draft[field] as keyof typeof reporterTypes]
  if (field in householdNeeds) return needOptions[draft[field] as keyof typeof needOptions]
  return draft[field].trim()
}

async function beforeDeadline<T>(controller: AbortController, work: () => Promise<T>) {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort(deadlineExceeded)
          reject(deadlineExceeded)
        }, timeoutMs)
      }),
    ])
  } finally {
    clearTimeout(timeout)
  }
}

function ReportSummary({ draft }: { draft: Draft }) {
  return reportSections.map(([section, fields]) => (
    <section key={section} className="min-w-0 border-t border-border pt-4">
      <h3 className="mb-3 text-sm font-semibold">{section}</h3>
      <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field} className="min-w-0 [overflow-wrap:anywhere]">
            <dt className="text-muted-foreground">{reportLabel(field)}</dt>
            <dd className="whitespace-pre-wrap">{reportValue(draft, field) || "Unknown"}</dd>
          </div>
        ))}
      </dl>
    </section>
  ))
}

function Field({ label, id, required, error, children }: {
  label: string; id: string; required?: boolean; error?: string; children: ReactNode
}) {
  return (
    <div className={cn(fieldLabelClass, "min-w-0 content-start")}>
      <label htmlFor={id}>{label}{required && requiredIndicator}</label>
      {children}
      {error && <p id={`${id}-error`} className={fieldErrorClass}>{error}</p>}
    </div>
  )
}

export function SyntheticSOS(props: Props) {
  const correction = props.correction
  return <IncidentForm key={correction ? `${correction.id}:${correction.can_correct}` : "new"} {...props} />
}

function IncidentForm({ correction, onUnauthorized, onCancel, onSaved, onAccessLost, refreshPending, retryRead }: Props) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const prefix = useId()
  const [base, setBase] = useState(correction)
  const [access, setAccess] = useState<Access>(correction?.can_correct === true ? "available" : correction ? "unavailable" : "loading")
  const [checkAttempt, setCheckAttempt] = useState(0)
  const [draft, setDraft] = useState(() => toDraft(correction?.current.payload))
  const [dirty, setDirty] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [validationAttempt, setValidationAttempt] = useState(0)
  const [message, setMessage] = useState("")
  const [phase, setPhase] = useState<Phase>("edit")
  const [review, setReview] = useState<Review>()
  const [receipt, setReceipt] = useState<Receipt>()
  const [comparison, setComparison] = useState<CorrectionDetail>()
  const [choices, setChoices] = useState<ConflictChoices>({})
  const [busy, setBusy] = useState(false)
  const operation = useRef<AbortController | null>(null)
  const reportId = useRef<string | undefined>(correction?.report_id)
  const stage = useRef<HTMLHeadingElement>(null)
  const summary = useRef<HTMLParagraphElement>(null)
  const correcting = Boolean(correction)
  const correctionAllowed = correction?.can_correct === true
  const eligible = access === "available" && (!correcting || correctionAllowed)
  const currentDraft = comparison && {
    ...toDraft(comparison.current.payload), confirmed: comparison.current.payload.location.confirmed,
  }
  const resolution = base && currentDraft && reconcileDraft(toDraft(base.current.payload), currentDraft, draft, choices)

  useUnsavedAccountChanges(eligible && dirty)
  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => { stage.current?.focus() }, [phase])
  useEffect(() => { if (message && phase === "edit") summary.current?.focus() }, [message, phase, validationAttempt])
  useEffect(() => {
    if (correcting) return
    const controller = new AbortController()
    async function checkEligibility() {
      try {
        const response = await fetch("/api/v1/incidents?page_size=1", { signal: controller.signal, credentials: "same-origin", cache: "no-store" })
        if (controller.signal.aborted) return
        if (response.status === 401 || response.status === 403) {
          setAccess("unavailable")
          onUnauthorized?.(response.status)
          return
        }
        if (!response.ok) throw new Error("Eligibility check failed")
        const result = await response.json()
        if (!controller.signal.aborted) setAccess(result?.can_create === true ? "available" : "unavailable")
      } catch {
        if (!controller.signal.aborted) setAccess("error")
      }
    }
    void checkEligibility()
    return () => controller.abort()
  }, [checkAttempt, correcting, onUnauthorized])

  function clearProtected(status: number) {
    setDraft(toDraft())
    setDirty(false)
    setReview(undefined)
    setComparison(undefined)
    setChoices({})
    setBase(undefined)
    setReceipt(undefined)
    setAccess("unavailable")
    onAccessLost?.()
    if (status === 401 || status === 403) onUnauthorized?.(status)
  }

  async function reloadCorrection(controller: AbortController) {
    if (!base) return
    setMessage("Reloading the current incident…")
    try {
      const { status, latest } = await beforeDeadline(controller, async () => {
        const response = await fetch(`/api/v1/incidents/${encodeURIComponent(base.id)}`, {
          signal: controller.signal, credentials: "same-origin", cache: "no-store",
        })
        return { status: response.status, latest: response.ok ? await response.json() as CorrectionDetail : undefined }
      })
      if (controller.signal.aborted) return
      if ([401, 403, 404].includes(status)) {
        clearProtected(status)
        return
      }
      if (latest?.id !== base.id || latest.report_id !== base.report_id || !latest.current?.payload ||
        !Number.isInteger(latest.report_version) || latest.report_version < base.report_version ||
        !Number.isInteger(latest.case_version) || latest.case_version < base.case_version) {
        throw new Error("Incident identity or versions did not match")
      }
      if (latest.can_correct !== true) {
        clearProtected(404)
        return
      }
      setComparison(latest)
      setMessage("")
    } catch {
      if (controller.signal.reason === deadlineExceeded) {
        setMessage("Reloading the incident timed out. Your draft is still here.")
      } else if (!controller.signal.aborted) {
        setMessage("Could not reload the incident. Your draft is still here.")
      }
    }
  }

  async function reload() {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true)
    try { await reloadCorrection(controller) }
    finally {
      operation.current = null
      if (!controller.signal.aborted || controller.signal.reason === deadlineExceeded) setBusy(false)
    }
  }

  async function send() {
    if (!review || operation.current || !eligible) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true)
    setMessage("")
    let confirmed = false
    try {
      const { status, result } = await beforeDeadline(controller, async () => {
        const response = await fetch("/api/v1/sos/synthetic/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
          body: review.body,
        })
        return { status: response.status, result: response.ok ? await response.json() : null }
      })
      if (controller.signal.aborted) return
      if ([401, 403, 404].includes(status)) {
        clearProtected(status)
      } else if (status === 409 && correcting) {
        setReview(undefined)
        setComparison(undefined)
        setChoices({})
        setPhase("conflict")
        await reloadCorrection(controller)
      } else if ([400, 409, 422].includes(status)) {
        setReview(undefined)
        setPhase("edit")
        setMessage(status === 409
          ? "The submission conflicted and no receipt was issued. Check your draft and review it again."
          : "The service rejected this submission. Check your entries and review them again.")
      } else if ((status === 200 || status === 201) && matchesReceipt(result, review)) {
        setReceipt(result)
        setReview(undefined)
        setDirty(false)
        setPhase("receipt")
        confirmed = true
      } else {
        setPhase("uncertain")
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === deadlineExceeded) setPhase("uncertain")
    } finally {
      operation.current = null
      if (!controller.signal.aborted || controller.signal.reason === deadlineExceeded) setBusy(false)
    }
    if (confirmed) onSaved?.()
  }

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    const changingCoordinates = key === "latitude" || key === "longitude"
    setDraft((previous) => ({ ...previous, [key]: value, ...(changingCoordinates && { confirmed: false }) }))
    setDirty(true)
    setErrors((previous) => ({ ...previous, [key]: undefined }))
  }

  function prepare(e: FormEvent) {
    e.preventDefault()
    if (!eligible || operation.current) return
    const issues = validate(draft, correcting)
    setErrors(issues)
    if (Object.keys(issues).length) {
      setMessage("Complete the highlighted fields before reviewing.")
      setValidationAttempt((attempt) => attempt + 1)
      return
    }
    setMessage("")
    reportId.current ??= crypto.randomUUID()
    setReview(buildReview(draft, reportId.current, base))
    setPhase("review")
  }

  function cancel() {
    if (busy || (dirty && !confirmDiscardAccountChanges())) return
    if (onCancel) onCancel()
    else navigate(incidentsPath + search)
  }

  function editAfterConflict() {
    if (!comparison || !resolution?.resolved) return
    setBase(comparison)
    setComparison(undefined)
    setChoices({})
    setDraft(resolution.merged)
    setPhase("edit")
    setMessage("Your draft now includes the latest incident changes and your choices. Confirm the location and review again.")
  }

  function fieldAttrs(key: keyof Draft) {
    const id = `${prefix}-${key}`
    return { id, "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${id}-error` : undefined }
  }

  function text(key: keyof typeof textFields, required = false, multiline = false) {
    const { label, max } = textFields[key]
    const attrs = {
      ...fieldAttrs(key), required, maxLength: max, value: draft[key],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update(key, event.target.value),
    }
    return (
      <Field id={attrs.id} label={label} error={errors[key]} required={required}>
        {multiline ? <textarea {...attrs} className={cn(textareaClass, controlClass)} /> : <Input {...attrs} className={controlClass} />}
      </Field>
    )
  }

  function number(key: "people_count" | "latitude" | "longitude" | "accuracy_m", label: string, min: number, max?: number) {
    const attrs = fieldAttrs(key)
    const required = key !== "accuracy_m"
    return (
      <Field id={attrs.id} label={label} error={errors[key]} required={required}>
        <Input {...attrs} type="number" min={min} max={max} step={key === "people_count" ? 1 : "any"}
          required={required} className={cn(controlClass, "tabular-nums")}
          value={draft[key]} onChange={(event) => update(key, event.target.value)} />
      </Field>
    )
  }

  function select(key: "reporter_type" | keyof typeof householdNeeds, label: string, options: Record<string, string>, required = false) {
    const attrs = fieldAttrs(key)
    return (
      <Field key={key} id={attrs.id} label={label} error={errors[key]} required={required}>
        <select {...attrs} required={required} className={cn(nativeSelectClass, controlClass)} value={draft[key]}
          onChange={(event) => update(key, event.target.value)}>
          {required && <option value="">Select a reporter type</option>}
          {Object.entries(options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </Field>
    )
  }

  const cancelButton = <Button type="button" variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
  const warning = (
    <p className={cn(warningBannerClass, "flex items-start gap-2.5")}>
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      Use synthetic data only. This submission is not a rescue request.
    </p>
  )

  return (
    <div className="grid min-w-0 max-w-4xl gap-5">
      {!correcting && (
        <Link to={incidentsPath + search} className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowLeft aria-hidden="true" className="size-4" /> Back to incidents
        </Link>
      )}
      <div className="flex flex-wrap items-center gap-2.5">
        {correcting
          ? <h2 className="text-lg font-semibold">Correct synthetic report</h2>
          : <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Add Incident</h1>}
        <StatusPill tone="amber" label="Synthetic" icon={<FlaskConical aria-hidden="true" />} />
      </div>
      {access === "loading" ? (
        <p role="status" className={panelClass}>Checking synthetic intake…</p>
      ) : access === "error" ? (
        <div role="alert" className={alertBannerClass}>
          <p>Could not check synthetic intake.</p>
          <Button type="button" variant="outline" className="mt-2" onClick={() => { setAccess("loading"); setCheckAttempt((attempt) => attempt + 1) }}>Try again</Button>
        </div>
      ) : !eligible ? (
        <div role="status" className={panelClass}>
          <p>{correcting ? "Synthetic correction is unavailable." : "Synthetic intake is unavailable."}</p>
          {correcting && <div>{cancelButton}</div>}
        </div>
      ) : phase === "receipt" && receipt ? (
        <section className={panelClass} aria-label="Synthetic receipt">
          <div className={cn(successBannerClass, "flex items-center gap-2.5")}>
            <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
            <h3 ref={stage} tabIndex={-1} className="text-sm font-semibold focus-visible:outline-2">Receipt confirmed</h3>
          </div>
          <p className="text-sm text-muted-foreground">The service received this synthetic report. This receipt does not signify rescue acceptance.</p>
          <dl className="grid gap-2 text-sm [overflow-wrap:anywhere]">
            <div><dt className="inline font-medium">Message: </dt><dd className="inline">{receipt.message_id}</dd></div>
            <div><dt className="inline font-medium">Report: </dt><dd className="inline">{receipt.report_id} · Version {receipt.report_version}</dd></div>
            <div><dt className="inline font-medium">Case: </dt><dd className="inline">{receipt.case_id} · Version {receipt.case_version}</dd></div>
            <div><dt className="inline font-medium">Received: </dt><dd className="inline"><time dateTime={receipt.received_at}>{new Date(receipt.received_at).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" })}</time></dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            {retryRead ? <>
              <p role="alert" className="w-full">Correction saved. The updated incident could not be loaded.</p>
              <Button type="button" onClick={retryRead}>Retry loading incident</Button>
            </> : refreshPending ? <p role="status">Refreshing incident…</p> : correcting && onCancel
              ? <Button type="button" onClick={onCancel}>View incident <ArrowRight aria-hidden="true" /></Button>
              : <Button asChild><Link to={`${incidentsPath}/${encodeURIComponent(receipt.case_id)}${search}`}>View incident <ArrowRight aria-hidden="true" /></Link></Button>}
          </div>
        </section>
      ) : phase === "conflict" ? (
        <section className={panelClass} aria-label="Correction conflict">
          <h3 ref={stage} tabIndex={-1} className="font-semibold focus-visible:outline-2">Correction conflicted</h3>
          <p className={alertBannerClass}>No receipt was issued. Compare the current incident with your draft before reviewing again.</p>
          {message && <p role={busy ? "status" : "alert"}>{message}</p>}
          {comparison && currentDraft && resolution && (
            <>
              <p className="text-sm">Fields you did not edit will use the current incident’s values.</p>
              {resolution.overlaps.length > 0 && (
                <section aria-label="Overlapping changes" className="grid min-w-0 gap-4">
                  <div>
                    <h4 className="text-sm font-semibold">Changed in both versions</h4>
                    <p className="text-sm text-muted-foreground">Choose which value to keep for each field below.</p>
                  </div>
                  {resolution.overlaps.map((field) => {
                    const label = reportLabel(field)
                    const id = `${prefix}-resolve-${field}`
                    return (
                      <fieldset key={field} className="grid min-w-0 gap-3 border-t border-border pt-3">
                        <legend className="pr-2 text-sm font-semibold">{label}</legend>
                        <dl className={cn(columnsClass, "text-sm [overflow-wrap:anywhere]")}>
                          <div className="min-w-0">
                            <dt className="text-muted-foreground">Current incident</dt>
                            <dd className="whitespace-pre-wrap">{reportValue(currentDraft, field) || "Not provided"}</dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-muted-foreground">Your draft</dt>
                            <dd className="whitespace-pre-wrap">{reportValue(draft, field) || "Not provided"}</dd>
                          </div>
                        </dl>
                        <Field id={id} label={`Resolve ${label}`}>
                          <select id={id} className={cn(nativeSelectClass, controlClass)} required value={choices[field] ?? ""}
                            onChange={(event) => {
                              const choice = event.target.value as ConflictChoices[ReportField] | ""
                              setChoices((previous) => ({ ...previous, [field]: choice || undefined }))
                            }}>
                            <option value="">Choose a value</option>
                            <option value="current">Keep current incident value</option>
                            <option value="draft">Keep my draft value</option>
                          </select>
                        </Field>
                      </fieldset>
                    )
                  })}
                </section>
              )}
              <details className="min-w-0 text-sm">
                <summary className="cursor-pointer font-medium underline-offset-4 hover:underline focus-visible:outline-2">Compare full reports</summary>
                <div className={cn(columnsClass, "mt-4")}>
                  <div className="grid min-w-0 content-start gap-4">
                    <p className="font-semibold">Current incident · Report version {comparison.report_version} · Case version {comparison.case_version}</p>
                    <ReportSummary draft={currentDraft} />
                  </div>
                  <div className="grid min-w-0 content-start gap-4">
                    <p className="font-semibold">Your draft</p>
                    <ReportSummary draft={draft} />
                    <p className="[overflow-wrap:anywhere]"><strong>Correction reason:</strong> {draft.correction_reason.trim()}</p>
                  </div>
                </div>
              </details>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {comparison
              ? <Button type="button" disabled={busy || !resolution?.resolved} onClick={editAfterConflict}>Continue editing draft</Button>
              : <Button type="button" disabled={busy} onClick={() => void reload()}>Reload current incident</Button>}
            {cancelButton}
          </div>
        </section>
      ) : phase === "review" || phase === "uncertain" ? (
        <section className={panelClass} aria-label="Incident review">
          {warning}
          <h3 ref={stage} tabIndex={-1} className="text-base font-semibold focus-visible:outline-2">
            {phase === "uncertain" ? "Awaiting confirmation" : correcting ? "Review correction" : "Review synthetic incident"}
          </h3>
          {phase === "uncertain" && <p role="alert" className={warningBannerClass}>Submission not confirmed. Retry the same message to check delivery. The reviewed content and IDs are retained.</p>}
          <ReportSummary draft={draft} />
          {correcting && <p className="text-sm [overflow-wrap:anywhere]"><strong>Correction reason:</strong> {draft.correction_reason.trim()}</p>}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button type="button" disabled={busy} onClick={() => void send()}>
              {busy ? "Submitting…" : phase === "uncertain" ? "Retry submission" : correcting ? "Submit synthetic correction" : "Submit synthetic SOS"}
            </Button>
            {phase === "review" && <Button type="button" variant="outline" disabled={busy} onClick={() => { setReview(undefined); setPhase("edit") }}>Edit report</Button>}
            {cancelButton}
          </div>
        </section>
      ) : (
        <form noValidate onSubmit={prepare} className={panelClass}>
          {warning}
          <h3 ref={stage} tabIndex={-1} className="text-base font-semibold focus-visible:outline-2">Report information</h3>
          <p className="text-sm text-muted-foreground">Fields marked * are required. Enter Unknown when a required reported detail is unavailable.</p>
          {message && <p ref={summary} role="alert" tabIndex={-1} className={alertBannerClass}>{message}</p>}

          <fieldset className="grid min-w-0 gap-4">
            <legend className="mb-3 text-sm font-semibold">Reporter</legend>
            <div className={columnsClass}>
              {select("reporter_type", "Reporter type", reporterTypes, true)}
              {text("reporter_name")}
              {text("contact")}
              {text("source", true)}
              {text("relationship", draft.reporter_type === "caregiver")}
            </div>
          </fieldset>

          <fieldset className="grid min-w-0 gap-4">
            <legend className="mb-3 text-sm font-semibold">Emergency</legend>
            <div className={columnsClass}>{text("emergency_type", true)}{text("hazards")}</div>
            {text("description", true, true)}
            <fieldset {...fieldAttrs("categories")} className="grid min-w-0 gap-2">
              <legend className="mb-2 text-sm font-medium">Assistance categories{requiredIndicator}</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {categories.map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" className={checkboxClass} checked={draft.categories.includes(key)}
                      onChange={(event) => update("categories", event.target.checked ? [...draft.categories, key] : draft.categories.filter((category) => category !== key))} />
                    {label}
                  </label>
                ))}
              </div>
              {errors.categories && <p id={`${prefix}-categories-error`} className={fieldErrorClass}>{errors.categories}</p>}
            </fieldset>
          </fieldset>

          <fieldset className="grid min-w-0 gap-4">
            <legend className="mb-3 text-sm font-semibold">Location</legend>
            <div className={columnsClass}>
              {text("location_label")}{text("address")}{text("locality")}{text("landmark")}
              {number("latitude", "Latitude", -90, 90)}
              {number("longitude", "Longitude", -180, 180)}
              {number("accuracy_m", "Accuracy (metres)", 0)}
            </div>
            <div>
              <label className="inline-flex items-center gap-2 text-sm">
                <input {...fieldAttrs("confirmed")} required type="checkbox" className={checkboxClass} checked={draft.confirmed}
                  onChange={(event) => update("confirmed", event.target.checked)} />
                Confirm location{requiredIndicator}
              </label>
              {errors.confirmed && <p id={`${prefix}-confirmed-error`} className={fieldErrorClass}>{errors.confirmed}</p>}
            </div>
          </fieldset>

          <fieldset className="grid min-w-0 gap-4">
            <legend className="mb-3 text-sm font-semibold">Household</legend>
            <div className={columnsClass}>
              {text("household_label")}{number("people_count", "People count", 1, 1000)}
            </div>
            <fieldset className="grid min-w-0 gap-3">
              <legend className="mb-2 text-sm font-medium">Reported household needs</legend>
              <div className={columnsClass}>
                {Object.entries(householdNeeds).map(([key, label]) => select(key as keyof typeof householdNeeds, key === "evacuation" ? "Evacuation need" : label, needOptions))}
              </div>
            </fieldset>
            {text("support_notes", false, true)}
          </fieldset>
          {correcting && text("correction_reason", true, true)}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button type="submit">Review report</Button>
            {cancelButton}
          </div>
        </form>
      )}
    </div>
  )
}
