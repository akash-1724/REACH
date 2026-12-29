import { useContext, useEffect, useState } from "react"
import { IncidentContext, emptySelection } from "./incident-context"
import { Link, useLocation, useParams } from "react-router-dom"
import { ArrowLeft, FilePenLine, FlaskConical } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { pages } from "./dashboard-routes"
import {
  type Detail,
  type Revision,
  type Access,
  age,
  shown,
  timestamp,
  useIncidentRead,
} from "./incident-data"
import { effectiveRankChange, utc } from "./coordination-data"
import { SyntheticSOS } from "./incident-form"
import { StatusPill, alertBannerClass, sectionPanelClass } from "./ui-styles"

const sections = ["Overview", "Household", "Assistance Needs", "History"]
type ReviewDetail = Detail & {
  observed_at?: string
  coordination?: NonNullable<Detail["coordination"]> & {
    detected_at?: string | null
    alert_due_at?: string | null
  }
}

function Fields({
  fields,
}: {
  fields: Record<string, string | number | null | undefined>
}) {
  return (
    <dl className="grid gap-4">
      {Object.entries(fields).map(([label, value]) => (
        <div key={label} className="grid gap-0.5">
          <dt className="text-[13px] font-medium text-muted-foreground">
            {label}
          </dt>
          <dd className="whitespace-pre-wrap">
            {value === 0 ? 0 : value || "Unknown"}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Evidence({
  revision,
  title,
  section,
}: {
  revision: Revision
  title: string
  section: string
}) {
  const p = revision.payload
  const m = p.metadata
  const where = p.location
  return (
    <section className={`${sectionPanelClass} min-w-0 p-5`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <StatusPill
          tone="slate"
          label={`Revision ${revision.report_version}`}
        />
      </div>
      {section === "Overview" ? (
        <>
          <p className="mb-4 whitespace-pre-wrap">
            Description: {p.description}
          </p>
          <Fields
            fields={{
              "Emergency type": m?.emergency_type,
              "Reported categories": p.categories.map(shown).join(", "),
              People: p.people_count,
              Hazards: m?.hazards,
              "Reported location": where.label,
              Address: m?.address,
              Locality: m?.locality,
              Landmark: m?.landmark,
              Coordinates: `${where.latitude}, ${where.longitude} · ${where.confirmed ? "Confirmed by reporter" : "Awaiting confirmation"}`,
              "Accuracy (metres)": m?.accuracy_m,
              "Reported source": m?.source,
              "Service channel": shown(revision.channel),
              "Submitting actor": revision.actor_id,
              Created: timestamp(revision.created_at),
              Received: timestamp(revision.received_at),
            }}
          />
        </>
      ) : section === "Household" ? (
        <Fields
          fields={{
            "Reported household": p.household_label,
            "People reported": p.people_count,
            "Confirmed household": "Unknown",
            Reporter: m?.reporter_name,
            "Reporter type": m?.reporter_type,
            "Reported relationship": m?.relationship,
            Contact: p.contact,
          }}
        />
      ) : (
        <Fields
          fields={{
            "Requested assistance": p.categories.map(shown).join(", "),
            ...Object.fromEntries(
              [
                "medical",
                "mobility",
                "evacuation",
                "accessible_transport",
                "shelter",
              ].map((k) => [shown(k), shown(String(m?.[k] ?? "unknown"))])
            ),
            "Additional support": m?.support_notes,
          }}
        />
      )}
    </section>
  )
}

export function IncidentDetail({
  onUnauthorized,
  canSynthetic,
  canReview,
  canPrioritize,
}: Access) {
  const { id = "" } = useParams()
  const { search, hash } = useLocation()
  const [editing, setEditing] = useState(false)
  const [section, setSection] = useState(
    hash === "#history" ? "History" : "Overview"
  )
  const remember = useContext(IncidentContext)?.[1]
  const { data, error, loading, refresh, invalidate } = useIncidentRead<ReviewDetail>(
    `/${encodeURIComponent(id)}`,
    undefined,
    onUnauthorized
  )
  useEffect(() => {
    if (error === 404 || error === 401 || error === 403)
      remember?.(emptySelection)
  }, [error, remember])
  if (!data && loading) return <p role="status">Loading incident…</p>
  if (!data)
    return (
      <div role="alert" className={alertBannerClass}>
        {error === 404 ? "Incident not found." : "Could not load incident."}{" "}
        <Button variant="outline" onClick={refresh}>
          Try again
        </Button>
      </div>
    )
  const eligible = canSynthetic && data.synthetic && data.can_correct
  if (editing && eligible)
    return (
      <div className="incident-workspace">
        <SyntheticSOS
          correction={data}
          onUnauthorized={onUnauthorized}
          onAccessLost={() => {
            setEditing(false)
            remember?.(emptySelection)
            invalidate()
          }}
          refreshPending={loading}
          retryRead={error ? refresh : undefined}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setSection("Overview")
            refresh()
          }}
        />
      </div>
    )
  const review = data.coordination
  const workspaceQuery = `?scope=${data.scope_id}&case=${data.id}`
  return (
    <section className="incident-workspace grid grid-cols-1 gap-5">
      <Link
        className="flex w-fit items-center gap-2 text-muted-foreground hover:underline"
        to={pages.incidents.path + search}
      >
        <ArrowLeft size={16} />
        Back to incidents
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1>Incident details</h1>
            {data.synthetic && (
              <StatusPill
                icon={<FlaskConical />}
                tone="amber"
                label="Synthetic"
              />
            )}
          </div>
          <p>
            Case {data.id} · v{data.case_version}
          </p>
          <p className="text-muted-foreground">
            Report {data.report_id} · v{data.report_version}
          </p>
        </div>
        {eligible && (
          <Button disabled={loading} onClick={() => setEditing(true)}>
            <FilePenLine />
            Correct report
          </Button>
        )}
      </div>
      {loading && <p role="status">Refreshing incident…</p>}
      <div className="flex flex-wrap gap-2">
        <StatusPill
          tone="teal"
          label={`Delivery: ${shown(data.delivery_status)}`}
        />
        <StatusPill
          tone="slate"
          label={`Verification: ${shown(review?.verification)}`}
        />
        <StatusPill
          tone="blue"
          label={`Assignment: ${shown(data.team_acceptance_status)}`}
        />
        <StatusPill
          tone="slate"
          label={`Rescue: ${shown(data.rescue_progress)}`}
        />
        <StatusPill tone="neutral" label="Case: Unknown" />
      </div>
      {review && (
        <div className="flex flex-wrap items-center gap-3 border-y py-3">
          <div className="mr-auto grid gap-1 text-sm">
            <strong>
              Urgency: {review.urgency ?? "Unconfirmed"}
              {review.effective_rank != null &&
                ` · Queue #${review.effective_rank}`}
            </strong>
            {review.due_at && (
              <span>Follow-up due {timestamp(review.due_at)}</span>
            )}
            {review.alert_id && (
              <>
                <StatusPill
                  tone="rose"
                  label={review.escalated ? "Escalated" : "Overdue"}
                />
                <span>Original alert deadline: {utc(review.alert_due_at)}</span>
                <span>Detected at: {utc(review.detected_at)}</span>
                <span>Overdue age: {age(review.alert_due_at ?? null, data.observed_at ?? "")}</span>
              </>
            )}
            {review.members.length > 1 && (
              <div className="grid gap-1">
                <span>Linked cases</span>
                {review.members
                  .filter((member) => member !== id)
                  .map((member) => (
                    <Link
                      className="underline"
                      key={member}
                      to={`${pages.incidents.path}/${member}${search}`}
                    >
                      {member}
                    </Link>
                  ))}
              </div>
            )}
          </div>
          {canReview && (
            <Button asChild variant="outline">
              <Link to={pages.verification.path + workspaceQuery}>
                Review information
              </Link>
            </Button>
          )}
          {canPrioritize && (
            <Button asChild variant="outline">
              <Link
                to={`${pages.alerts.path}?scope=${data.scope_id}&case=${review.anchor_id}`}
              >
                Priority &amp; alerts
              </Link>
            </Button>
          )}
        </div>
      )}
      <Tabs
        value={section}
        onValueChange={setSection}
        className="min-w-0 gap-5"
      >
        <TabsList
          variant="line"
          aria-label="Incident evidence"
          className="grid h-auto! w-full grid-cols-2 gap-y-3 border-b pb-2 sm:flex sm:w-fit"
        >
          {sections.map((s) => (
            <TabsTrigger
              key={s}
              value={s}
              className="h-auto min-h-9 px-1 text-[13px] text-muted-foreground sm:px-4 sm:text-sm"
            >
              {s}
            </TabsTrigger>
          ))}
        </TabsList>
        {sections.slice(0, 3).map((s) => (
          <TabsContent key={s} value={s}>
            {s === "Assistance Needs" && (
              <div className={`${sectionPanelClass} mb-4 p-5`}>
                <Fields
                  fields={{
                    "Verified needs":
                      data.verified_needs.map(shown).join(", ") ||
                      (review?.verified_needs?.length === 0
                        ? "None confirmed"
                        : "Unknown"),
                    ...(review && review.members.length > 1
                      ? { "Combined resource demand": "Unconfirmed. Verified needs apply to this report only." }
                      : {}),
                  }}
                />
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {data.original ? <Evidence
                title="Original report"
                section={s}
                revision={data.original}
              /> : <p role="status">Original report and first service receipt unavailable.</p>}
              <Evidence
                title="Current report"
                section={s}
                revision={data.current}
              />
            </div>
          </TabsContent>
        ))}
        <TabsContent value="History">
          {!!review?.history?.length && (
            <>
              <h2 className="my-3 font-semibold">Coordinator decisions</h2>
              <ol className={`${sectionPanelClass} divide-y px-5`}>
                {review.history.map((event) => (
                  <li key={event.action_id} className="grid gap-2 py-4">
                    <div className="flex flex-wrap justify-between gap-2">
                      <strong>{shown(event.kind)}</strong>
                      <time dateTime={event.at}>{timestamp(event.at)}</time>
                    </div>
                    <p>{event.reason}</p>
                    <p className="text-sm text-muted-foreground">
                      Actor: {event.actor_id ?? "Alert evaluator"}
                    </p>
                    {event.other_id && <p>Compared case: {event.other_id === data.id ? event.case_id : event.other_id}</p>}
                    {typeof event.details.urgency === "string" && (
                      <p>Urgency: {String(event.details.previous_urgency ?? "Unconfirmed")} → {event.details.urgency}</p>
                    )}
                    {effectiveRankChange(event) && (
                      <p>Queue position: {effectiveRankChange(event)}</p>
                    )}
                    {Array.isArray(event.details.verified_needs) && (
                      <p>Verified needs: {event.details.verified_needs.map(shown).join(", ") || "None confirmed"}</p>
                    )}
                  </li>
                ))}
              </ol>
              <h2 className="my-3 font-semibold">Source history</h2>
            </>
          )}
          <ol className={`${sectionPanelClass} divide-y px-5`}>
            {data.history.map((event) => (
              <li key={event.id} className="grid gap-2 py-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{shown(event.kind)}</strong>
                  <time dateTime={event.occurred_at}>
                    {timestamp(event.occurred_at)}
                  </time>
                </div>
                <p className="text-muted-foreground">
                  Actor: {event.actor_id} · Case v{event.case_version} · Report
                  version: {event.report_version ?? "Unknown"}
                </p>
                {event.reason && <p>Reason: {event.reason}</p>}
                {eligible &&
                  event.kind === "conflict" &&
                  event.conflict_evidence && (
                    <div className="grid gap-2 border-l-2 border-input pl-4">
                      <h3 className="font-semibold">Rejected correction</h3>
                      <Fields
                        fields={{
                          "Attempted message":
                            event.conflict_evidence.message_id,
                          "Expected case version":
                            event.conflict_evidence.expected_case_version,
                          "Proposed people count":
                            event.conflict_evidence.people_count,
                          "Proposed needs": event.conflict_evidence.categories
                            .map(shown)
                            .join(", "),
                        }}
                      />
                    </div>
                  )}
              </li>
            ))}
          </ol>
          {!data.history.length && <p>No history available</p>}
        </TabsContent>
      </Tabs>
    </section>
  )
}
