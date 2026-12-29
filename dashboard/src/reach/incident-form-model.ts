export const categories = [
  ["medical_assistance", "Medical assistance"],
  ["evacuation", "Evacuation"],
  ["other", "Other"],
] as const

export const householdNeeds = {
  medical: "Medical",
  mobility: "Mobility",
  evacuation: "Evacuation",
  accessible_transport: "Accessible transport",
  shelter: "Shelter",
} as const

export const reporterTypes = {
  individual: "Individual",
  caregiver: "Caregiver",
  other: "Other",
  unknown: "Unknown",
} as const

export const needOptions = { unknown: "Unknown", yes: "Yes", no: "No" } as const
type Need = keyof typeof householdNeeds

export const textFields = {
  reporter_name: { label: "Reporter name", max: 100 },
  contact: { label: "Contact", max: 200 },
  source: { label: "Reported source", max: 100 },
  relationship: { label: "Caregiver relationship", max: 100 },
  emergency_type: { label: "Emergency type", max: 100 },
  description: { label: "Distress description", max: 4000 },
  hazards: { label: "Hazards", max: 1000 },
  location_label: { label: "Location label", max: 200 },
  address: { label: "Address", max: 200 },
  locality: { label: "Locality", max: 200 },
  landmark: { label: "Landmark", max: 200 },
  household_label: { label: "Household label", max: 100 },
  support_notes: { label: "Additional support needs", max: 1000 },
  correction_reason: { label: "Correction reason", max: 100 },
} as const

type TextField = keyof typeof textFields
type NumberField = "people_count" | "latitude" | "longitude" | "accuracy_m"
type Metadata = Partial<Record<Exclude<TextField, "contact" | "description" | "location_label" | "household_label" | "correction_reason"> | Need | "reporter_type", string | null>> & {
  accuracy_m?: number | null
}

interface Payload {
  description: string
  categories: readonly string[]
  people_count: number
  location: { latitude: number; longitude: number; confirmed: boolean; label?: string | null }
  household_label?: string | null
  contact?: string | null
  metadata?: Metadata | null
}

export interface CorrectionDetail {
  id: string
  case_version: number
  report_id: string
  report_version: number
  can_correct: boolean
  current: { payload: Payload }
}

interface Envelope {
  schema_version: 2
  message_id: string
  report_id: string
  report_version: number
  expected_case_version?: number
  correction_reason?: string
  created_at: string
  payload: Payload
}

export type Review = Pick<Envelope, "message_id" | "report_id" | "report_version"> & {
  caseId?: string
  caseVersion: number
  body: string
}

export interface Receipt {
  message_id: string
  report_id: string
  report_version: number
  case_id: string
  case_version: number
  received_at: string
}

export type Draft = Record<TextField | NumberField | Need | "reporter_type", string> & {
  categories: readonly string[]
  confirmed: boolean
}
export type Errors = Partial<Record<keyof Draft, string>>
export type ReportField = Exclude<keyof Draft, "confirmed" | "correction_reason">
export type ConflictChoices = Partial<Record<ReportField, "current" | "draft">>

export function toDraft(payload?: Payload): Draft {
  const metadata = payload?.metadata
  return {
    reporter_name: metadata?.reporter_name ?? "",
    reporter_type: metadata?.reporter_type ?? (payload ? "unknown" : ""),
    contact: payload?.contact ?? "",
    source: metadata?.source ?? "",
    relationship: metadata?.relationship ?? "",
    emergency_type: metadata?.emergency_type ?? "",
    description: payload?.description ?? "",
    hazards: metadata?.hazards ?? "",
    categories: payload?.categories ?? [],
    people_count: String(payload?.people_count ?? ""),
    latitude: String(payload?.location.latitude ?? ""),
    longitude: String(payload?.location.longitude ?? ""),
    confirmed: false,
    location_label: payload?.location.label ?? "",
    address: metadata?.address ?? "",
    locality: metadata?.locality ?? "",
    landmark: metadata?.landmark ?? "",
    accuracy_m: String(metadata?.accuracy_m ?? ""),
    household_label: payload?.household_label ?? "",
    medical: metadata?.medical ?? "unknown",
    mobility: metadata?.mobility ?? "unknown",
    evacuation: metadata?.evacuation ?? "unknown",
    accessible_transport: metadata?.accessible_transport ?? "unknown",
    shelter: metadata?.shelter ?? "unknown",
    support_notes: metadata?.support_notes ?? "",
    correction_reason: "",
  }
}

const nullable = (value: string) => value.trim() || null

function comparisonValue(draft: Draft, field: ReportField) {
  if (field === "categories") return JSON.stringify([...draft.categories].sort())
  const value = nullable(draft[field])
  if (value !== null && (field === "people_count" || field === "latitude" || field === "longitude" || field === "accuracy_m")) {
    return Number(value)
  }
  return value
}

export function reconcileDraft(original: Draft, current: Draft, draft: Draft, choices: ConflictChoices) {
  const merged = { ...current, confirmed: false, correction_reason: draft.correction_reason }
  const overlaps: ReportField[] = []

  function mergeField<K extends ReportField>(field: K) {
    const before = comparisonValue(original, field)
    const after = comparisonValue(current, field)
    const edited = comparisonValue(draft, field)
    if (edited === before || edited === after) return
    if (before !== after) {
      overlaps.push(field)
      if (choices[field] !== "draft") return
    }
    merged[field] = draft[field]
  }

  for (const field of Object.keys(original) as (keyof Draft)[]) {
    if (field !== "confirmed" && field !== "correction_reason") mergeField(field)
  }
  return { merged, overlaps, resolved: overlaps.every((field) => choices[field] !== undefined) }
}

export function validate(draft: Draft, correction: boolean): Errors {
  const errors: Errors = {}
  if (!draft.reporter_type) errors.reporter_type = "Select a reporter type or Unknown."
  if (!nullable(draft.source)) errors.source = "Enter the reported source or Unknown."
  if (draft.reporter_type === "caregiver" && !nullable(draft.relationship)) {
    errors.relationship = "Enter the caregiver relationship or Unknown."
  }
  if (!nullable(draft.emergency_type)) errors.emergency_type = "Enter an emergency type or Unknown."
  if (!nullable(draft.description)) errors.description = "Enter a distress description."
  if (!draft.categories.length) errors.categories = "Select at least one assistance category."
  const people = Number(draft.people_count)
  if (!Number.isInteger(people) || people < 1 || people > 1000) errors.people_count = "Enter a whole number from 1 to 1000."
  const latitude = Number(draft.latitude)
  if (!nullable(draft.latitude) || !Number.isFinite(latitude) || Math.abs(latitude) > 90) {
    errors.latitude = "Enter a latitude from −90 to 90."
  }
  const longitude = Number(draft.longitude)
  if (!nullable(draft.longitude) || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    errors.longitude = "Enter a longitude from −180 to 180."
  }
  const accuracy = Number(draft.accuracy_m)
  if (!Number.isFinite(accuracy) || accuracy < 0) errors.accuracy_m = "Enter a nonnegative accuracy in metres."
  if (!draft.confirmed) errors.confirmed = "Confirm the manually entered coordinates."
  if (correction && !nullable(draft.correction_reason)) errors.correction_reason = "Explain why you are correcting this report."
  for (const field of Object.keys(textFields) as TextField[]) {
    const { max } = textFields[field]
    if ([...draft[field].trim()].length > max) errors[field] = `Use ${max} characters or fewer.`
  }
  return errors
}

export function buildReview(draft: Draft, reportId: string, base?: CorrectionDetail): Review {
  const envelope: Envelope = {
    schema_version: 2,
    message_id: crypto.randomUUID(),
    report_id: reportId,
    report_version: base ? base.report_version + 1 : 1,
    created_at: new Date().toISOString(),
    ...(base && { expected_case_version: base.case_version, correction_reason: draft.correction_reason.trim() }),
    payload: {
      description: draft.description.trim(),
      categories: draft.categories,
      people_count: Number(draft.people_count),
      location: {
        latitude: Number(draft.latitude),
        longitude: Number(draft.longitude),
        confirmed: true,
        label: nullable(draft.location_label),
      },
      contact: nullable(draft.contact),
      household_label: nullable(draft.household_label),
      metadata: {
        reporter_name: nullable(draft.reporter_name),
        reporter_type: draft.reporter_type,
        source: draft.source.trim(),
        relationship: nullable(draft.relationship),
        emergency_type: draft.emergency_type.trim(),
        hazards: nullable(draft.hazards),
        address: nullable(draft.address),
        locality: nullable(draft.locality),
        landmark: nullable(draft.landmark),
        accuracy_m: nullable(draft.accuracy_m) === null ? null : Number(draft.accuracy_m),
        medical: draft.medical,
        mobility: draft.mobility,
        evacuation: draft.evacuation,
        accessible_transport: draft.accessible_transport,
        shelter: draft.shelter,
        support_notes: nullable(draft.support_notes),
      },
    },
  }
  return {
    message_id: envelope.message_id,
    report_id: envelope.report_id,
    report_version: envelope.report_version,
    caseId: base?.id,
    caseVersion: (base?.case_version ?? 0) + 1,
    body: JSON.stringify(envelope),
  }
}

function serviceTimestamp(value: string) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value)
  if (!parts || !Number.isFinite(Date.parse(value))) return false
  const [, year, month, day] = parts
  const calendar = new Date(`${year}-${month}-${day}T00:00:00Z`)
  return calendar.getUTCDate() === Number(day)
}

export function matchesReceipt(value: unknown, review: Review): value is Receipt {
  if (!value || typeof value !== "object") return false
  const receipt = value as Partial<Receipt>
  return receipt.message_id === review.message_id &&
    receipt.report_id === review.report_id &&
    receipt.report_version === review.report_version &&
    receipt.case_version === review.caseVersion &&
    typeof receipt.case_id === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(receipt.case_id) &&
    (!review.caseId || receipt.case_id === review.caseId) &&
    typeof receipt.received_at === "string" && serviceTimestamp(receipt.received_at)
}
