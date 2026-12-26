import { useState, type Dispatch, type SetStateAction } from "react"
import { Anchor, ArrowRight, Building2, MapPin, UsersRound } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  controlClass,
  fieldClass,
  Meta,
  metricWidth,
  Notice,
  Panel,
  RowButton,
  splitClass,
  Status,
  type RecordAction,
} from "./workflow-ui"

export type Team = {
  id: string
  name: string
  location: string
  capacity: number
  committed: number
  verified: boolean
  available: boolean
  capabilities: string[]
}

export const initialTeams: Team[] = []

type TeamProps = {
  teams: Team[]
  setTeams: Dispatch<SetStateAction<Team[]>>
  onRecord: RecordAction
  allowed: boolean
}

export function Resources({ teams, setTeams, onRecord, allowed }: TeamProps) {
  const [selection, setSelection] = useState("")
  const [search, setSearch] = useState("")
  const [notice, setNotice] = useState("")
  const selectedRecord =
    teams.find((entry) => entry.id === selection) ?? teams.at(0)
  if (!selectedRecord)
    return (
      <Panel title="Teams and volunteers">
        <Notice>No resources registered.</Notice>
      </Panel>
    )
  const team = selectedRecord
  const query = search.toLowerCase().trim()
  const results = teams.filter((entry) =>
    [entry.name, entry.location, ...entry.capabilities].some((value) =>
      value.toLowerCase().includes(query)
    )
  )
  const free = team.capacity - team.committed

  function recordAvailability() {
    const next = !team.available
    setTeams((previous) =>
      previous.map((entry) =>
        entry.id === team.id ? { ...entry, available: next } : entry
      )
    )
    onRecord(
      next ? "Resource marked available" : "Resource marked unavailable",
      team.id
    )
    setNotice("Availability updated. Existing commitments are retained.")
  }

  return (
    <div className={splitClass}>
      <Panel
        title="Team roster"
        description="Verified skills, equipment and available transport seats."
      >
        <Input
          className="mb-3 h-9"
          type="search"
          placeholder="Search teams or skills"
          aria-label="Search teams or skills"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="grid gap-1">
          {results.map((entry) => (
            <RowButton
              key={entry.id}
              title={entry.name}
              subtitle={
                entry.location +
                " · " +
                (entry.capacity - entry.committed) +
                " free seats"
              }
              selected={entry.id === selection}
              badge={
                <Status tone={entry.available ? "teal" : "slate"}>
                  {entry.available ? "Available" : "Unavailable"}
                </Status>
              }
              onClick={() => {
                setSelection(entry.id)
                setNotice("")
              }}
            />
          ))}
          {results.length === 0 && <Notice>No teams match this search.</Notice>}
        </div>
      </Panel>
      <Panel
        title={team.name}
        description={team.id + " · " + team.location}
        actions={
          <Status tone={team.verified ? "teal" : "amber"}>
            {team.verified ? "Capabilities verified" : "Awaiting verification"}
          </Status>
        }
      >
        <div className="grid gap-5">
          <dl className="grid grid-cols-3 gap-3 rounded-lg border bg-muted/30 p-3">
            <Meta label="Total seats">{team.capacity}</Meta>
            <Meta label="Committed">{team.committed}</Meta>
            <Meta label="Free seats">{free}</Meta>
          </dl>
          <div>
            <div className="mb-2 flex justify-between gap-3 text-xs text-muted-foreground">
              <span>Transport commitments</span>
              <span>
                {team.committed} of {team.capacity} seats
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-teal-600"
                style={{ width: metricWidth(team.committed, team.capacity) }}
              />
            </div>
          </div>
          <div>
            <h3 className="mb-2 flex items-center gap-2 font-semibold">
              <Anchor
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />{" "}
              Skills and equipment
            </h3>
            <ul className="flex flex-wrap gap-2">
              {team.capabilities.map((skill) => (
                <li key={skill}>
                  <Status>{skill}</Status>
                </li>
              ))}
            </ul>
          </div>
          {notice && <Notice success>{notice}</Notice>}
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={!allowed}
              className={controlClass}
              onClick={recordAvailability}
            >
              {team.available ? "Mark unavailable" : "Mark available"}
            </Button>
            {!allowed && (
              <p className="mt-2 text-xs text-muted-foreground">
                Coordinator access required for changes.
              </p>
            )}
          </div>
        </div>
      </Panel>
    </div>
  )
}

type BookingStatus =
  "Pending proposal" | "Reserved" | "Admitted" | "Cancelled" | "Departed"
type Shelter = {
  id: string
  name: string
  location: string
  capacity: number
  occupancy: number
  suitable: boolean
  features: string[]
}
type Booking = {
  id: string
  shelter: string
  caseId: string
  places: number
  status: BookingStatus
}

const shelterRecords: Shelter[] = []

export const initialBookings: Booking[] = []

type BookingProps = {
  bookings: Booking[]
  setBookings: Dispatch<SetStateAction<Booking[]>>
  onRecord: RecordAction
  allowed: boolean
}

export function Shelters({
  bookings,
  setBookings,
  onRecord,
  allowed,
}: BookingProps) {
  const [selection, setSelection] = useState("")
  const [notice, setNotice] = useState("")
  const [caseId, setCaseId] = useState("")
  const [places, setPlaces] = useState(2)
  const selectedRecord =
    shelterRecords.find((entry) => entry.id === selection) ??
    shelterRecords.at(0)
  if (!selectedRecord)
    return (
      <Panel title="Shelter capacity">
        <Notice>No shelters registered.</Notice>
      </Panel>
    )
  const shelter = selectedRecord
  const local = bookings.filter((booking) => booking.shelter === selection)
  const occupied =
    shelter.occupancy +
    local.reduce(
      (sum, entry) => sum + (entry.status === "Admitted" ? entry.places : 0),
      0
    )
  const reserved = local.reduce(
    (sum, entry) => sum + (entry.status === "Reserved" ? entry.places : 0),
    0
  )
  const available = shelter.capacity - occupied - reserved
  const hasLiveBooking = bookings.some(
    (booking) =>
      booking.caseId === caseId &&
      ["Pending proposal", "Reserved", "Admitted"].includes(booking.status)
  )
  const validPlaces =
    Number.isInteger(places) && places > 0 && places <= available

  function changeBooking(booking: Booking, next: BookingStatus) {
    if (
      next === "Reserved" &&
      (!shelter.suitable || booking.places > available)
    ) {
      setNotice(
        "This proposal remains pending until suitability and capacity are verified."
      )
      return
    }
    setBookings((records) =>
      records.map((entry) =>
        entry.id === booking.id ? { ...entry, status: next } : entry
      )
    )
    onRecord("Shelter booking · " + next, booking.id + " · " + booking.caseId)
    setNotice("Booking " + booking.id + " is now " + next.toLowerCase() + ".")
  }

  function makeProposal() {
    const id = crypto.randomUUID()
    setBookings((rows) => [
      ...rows,
      { id, shelter: selection, caseId, places, status: "Pending proposal" },
    ])
    onRecord("Shelter booking proposed", id + " · " + caseId)
    setNotice(
      "Proposal saved. Available places change after reservation confirmation."
    )
  }

  return (
    <div className={splitClass}>
      <Panel
        title="Shelter directory"
        description="Capacity and suitability are tracked separately."
      >
        <div className="grid gap-1">
          {shelterRecords.map((entry) => (
            <RowButton
              key={entry.id}
              title={entry.name}
              subtitle={
                entry.location + " · " + entry.capacity + " operational places"
              }
              selected={entry.id === selection}
              badge={
                <Status tone={entry.suitable ? "teal" : "amber"}>
                  {entry.suitable ? "Verified" : "Unverified"}
                </Status>
              }
              onClick={() => {
                setSelection(entry.id)
                setNotice("")
              }}
            />
          ))}
        </div>
      </Panel>
      <Panel
        title={shelter.name}
        description={shelter.id + " · " + shelter.location}
        actions={
          <Status tone={shelter.suitable ? "teal" : "amber"}>
            {shelter.suitable ? "Suitability verified" : "Review required"}
          </Status>
        }
      >
        <div className="grid gap-5">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-4">
            <Meta label="Operational">{shelter.capacity}</Meta>
            <Meta label="Occupied">{occupied}</Meta>
            <Meta label="Reserved">{reserved}</Meta>
            <Meta label="Available">{available}</Meta>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <Building2
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            {shelter.features.map((feature) => (
              <Status key={feature}>{feature}</Status>
            ))}
          </div>
          <div className="grid gap-2">
            <h3 className="font-semibold">Reservations and arrivals</h3>
            {local.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No bookings for this shelter.
              </p>
            )}
            {local.map((booking) => (
              <div
                key={booking.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
              >
                <div>
                  <p className="font-medium">
                    {booking.id} · {booking.caseId}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {booking.places} places
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Status
                    tone={
                      booking.status === "Pending proposal" ? "amber" : "slate"
                    }
                  >
                    {booking.status}
                  </Status>
                  {booking.status === "Pending proposal" && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        !allowed ||
                        !shelter.suitable ||
                        booking.places > available
                      }
                      onClick={() => changeBooking(booking, "Reserved")}
                    >
                      Confirm reservation
                    </Button>
                  )}
                  {booking.status === "Reserved" && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!allowed}
                      onClick={() => changeBooking(booking, "Admitted")}
                    >
                      Record arrival
                    </Button>
                  )}
                  {(booking.status === "Pending proposal" ||
                    booking.status === "Reserved") && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={!allowed}
                      onClick={() => changeBooking(booking, "Cancelled")}
                    >
                      Cancel booking
                    </Button>
                  )}
                  {booking.status === "Admitted" && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!allowed}
                      onClick={() => changeBooking(booking, "Departed")}
                    >
                      Record departure
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <form
            className="flex flex-wrap items-end gap-3 border-t pt-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (allowed && validPlaces && !hasLiveBooking) makeProposal()
            }}
          >
            <label className="grid flex-1 gap-1 text-xs text-muted-foreground">
              Case reference
              <select
                className={fieldClass}
                value={caseId}
                onChange={(event) => setCaseId(event.target.value)}
              >
                <option value="">Select a case</option>
              </select>
            </label>
            <label className="grid w-20 gap-1 text-xs text-muted-foreground">
              Places
              <Input
                className="h-9"
                type="number"
                min={1}
                max={Math.max(1, available)}
                value={Number.isNaN(places) ? "" : places}
                onChange={(event) => setPlaces(event.target.valueAsNumber)}
              />
            </label>
            <Button
              type="submit"
              disabled={!allowed || !validPlaces || hasLiveBooking}
            >
              Propose booking
            </Button>
          </form>
          {hasLiveBooking && (
            <Notice>This case already has a pending or active booking.</Notice>
          )}
          {!allowed && (
            <Notice>
              Coordinator or shelter manager access is required for changes.
            </Notice>
          )}
          {notice && <Notice success>{notice}</Notice>}
        </div>
      </Panel>
    </div>
  )
}

const planRecords: {
  caseId: string
  title: string
  people: number
  startTeam: string
  version: string
  needs: string[]
  shelterRequired: boolean
}[] = []

type PlanState = {
  team: string
  accepted: boolean
  transported: boolean
  received: boolean
  incoming: string
  outgoingConfirmed: boolean
  incomingConfirmed: boolean
}
const initialPlanStates: Record<string, PlanState> = Object.fromEntries(
  planRecords.map((item) => [
    item.caseId,
    {
      team: item.startTeam,
      accepted: false,
      transported: false,
      received: false,
      incoming: "",
      outgoingConfirmed: false,
      incomingConfirmed: false,
    },
  ])
)

export function RescuePlans({
  teams,
  bookings,
  onRecord,
  allowed,
  responder,
}: {
  teams: Team[]
  bookings: Booking[]
  onRecord: RecordAction
  allowed: boolean
  responder: boolean
}) {
  const [selection, setSelection] = useState("")
  const [states, setStates] = useState(initialPlanStates)
  const [notice, setNotice] = useState("")
  const selectedRecord =
    planRecords.find((entry) => entry.caseId === selection) ?? planRecords.at(0)
  if (!selectedRecord)
    return (
      <Panel title="Active rescue plans">
        <Notice>No rescue plans available.</Notice>
      </Panel>
    )
  const plan = selectedRecord
  const state = states[selection]
  const owner = teams.find((team) => team.id === state.team)
  const hasReservation = bookings.some(
    (entry) =>
      entry.caseId === selection &&
      ["Reserved", "Admitted"].includes(entry.status)
  )
  const transportReady = !plan.shelterRequired || hasReservation
  const eligible = (team: Team) =>
    team.verified &&
    team.available &&
    team.capacity - team.committed >= plan.people &&
    plan.needs.every((need) => team.capabilities.includes(need))
  const candidates = teams.filter(
    (team) => team.id !== state.team && eligible(team)
  )
  const activeIncoming = candidates.find((team) => team.id === state.incoming)

  function change(action: string, next: Partial<PlanState>) {
    setStates((previous) => ({
      ...previous,
      [selection]: { ...previous[selection], ...next },
    }))
    onRecord(action, plan.caseId + " · " + plan.version)
    setNotice(action + ".")
  }

  return (
    <div className={splitClass}>
      <Panel
        title="Active rescue plans"
        description="Select a case to inspect its stages and responsibility."
      >
        <div className="grid gap-1">
          {planRecords.map((entry) => (
            <RowButton
              key={entry.caseId}
              title={entry.title}
              subtitle={entry.caseId + " · " + entry.people + " people"}
              selected={entry.caseId === selection}
              badge={
                <Status tone={states[entry.caseId].received ? "teal" : "amber"}>
                  {states[entry.caseId].received ? "Completed" : "Open"}
                </Status>
              }
              onClick={() => {
                setSelection(entry.caseId)
                setNotice("")
              }}
            />
          ))}
        </div>
      </Panel>
      <div className="grid gap-4">
        <Panel
          title={plan.title}
          description={plan.caseId + " · Plan " + plan.version}
          actions={
            <Status tone={state.accepted ? "teal" : "amber"}>
              {state.accepted ? "Team accepted" : "Awaiting team acceptance"}
            </Status>
          }
        >
          <div className="grid gap-4">
            <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3">
              <Meta label="People requiring transport">{plan.people}</Meta>
              <Meta
                label={state.accepted ? "Responsible team" : "Proposed team"}
              >
                {owner?.name ?? "Unassigned"}
              </Meta>
            </dl>
            <div>
              <h3 className="mb-2 font-semibold">Verified requirements</h3>
              <div className="flex flex-wrap gap-2">
                {plan.needs.map((need) => (
                  <Status key={need}>{need}</Status>
                ))}
              </div>
            </div>
            <ol className="grid gap-2">
              {[
                {
                  name: "Confirm access route",
                  detail: "Route reviewed by coordinator",
                  status: "Complete",
                  tone: "teal",
                },
                {
                  name: "Transport households",
                  detail: plan.shelterRequired
                    ? "Requires verified route and suitable shelter reservation"
                    : "Requires verified route and team acceptance",
                  status: state.transported
                    ? "Complete"
                    : state.accepted && transportReady
                      ? "Ready"
                      : "Blocked",
                  tone:
                    state.transported || (state.accepted && transportReady)
                      ? "teal"
                      : "amber",
                },
                {
                  name: "Confirm destination handoff",
                  detail: "Requires confirmed transport completion",
                  status: state.received
                    ? "Complete"
                    : state.transported
                      ? "Ready"
                      : "Blocked",
                  tone: state.received || state.transported ? "teal" : "amber",
                },
              ].map((stage, index) => (
                <li
                  key={stage.name}
                  className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                >
                  <span
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-30 flex-1">
                    <p className="font-semibold">{stage.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {stage.detail}
                    </p>
                  </div>
                  <Status tone={stage.tone === "teal" ? "teal" : "amber"}>
                    {stage.status}
                  </Status>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              {!state.accepted && (
                <Button
                  type="button"
                  disabled={!responder || !owner?.available}
                  onClick={() =>
                    change("Team acceptance recorded", { accepted: true })
                  }
                >
                  Record acceptance
                </Button>
              )}
              {state.accepted && !state.transported && (
                <Button
                  type="button"
                  disabled={!responder || !transportReady || !owner?.available}
                  onClick={() =>
                    change("Transport stage completed", { transported: true })
                  }
                >
                  Complete transport stage
                </Button>
              )}
              {state.transported && !state.received && (
                <Button
                  type="button"
                  disabled={!responder}
                  onClick={() =>
                    change("Destination confirmed", { received: true })
                  }
                >
                  Confirm destination
                </Button>
              )}
            </div>
            {notice && <Notice success>{notice}</Notice>}
          </div>
        </Panel>
        <Panel
          title="Team eligibility and handoff"
          description="Capacity and all verified capabilities must match the current plan."
        >
          <div className="grid gap-3">
            {teams.map((team) => {
              const active = team.id === state.team
              const exclusions = [
                !team.verified && "Capabilities unverified",
                !team.available && "Unavailable",
                team.capacity - team.committed < plan.people &&
                  "Insufficient free seats",
                ...plan.needs
                  .filter((need) => !team.capabilities.includes(need))
                  .map((need) => "Missing " + need.toLowerCase()),
              ].filter(Boolean)
              return (
                <div
                  key={team.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <div>
                    <p className="flex items-center gap-2 font-medium">
                      <UsersRound className="size-4" aria-hidden="true" />{" "}
                      {team.name}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {exclusions.length
                        ? exclusions.join(" · ")
                        : "Verified capabilities and free seats"}
                    </p>
                  </div>
                  <Status
                    tone={active || !exclusions.length ? "teal" : "slate"}
                  >
                    {active
                      ? "Current selection"
                      : exclusions.length
                        ? "Ineligible"
                        : "Eligible"}
                  </Status>
                </div>
              )
            })}
            {!state.transported && candidates.length > 0 && (
              <div className="flex flex-wrap items-end gap-2 border-t pt-3">
                <label className="grid min-w-40 flex-1 gap-1 text-xs text-muted-foreground">
                  {state.accepted ? "Receiving team" : "Proposed team"}
                  <select
                    className={fieldClass}
                    value={state.incoming}
                    onChange={(event) => {
                      const value = event.target.value
                      setStates((previous) => ({
                        ...previous,
                        [selection]: {
                          ...previous[selection],
                          incoming: value,
                          outgoingConfirmed: false,
                          incomingConfirmed: false,
                        },
                      }))
                    }}
                  >
                    <option value="">Select eligible team</option>
                    {candidates.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!state.accepted && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!allowed || !activeIncoming}
                    onClick={() =>
                      change("Team proposed", {
                        team: state.incoming,
                        incoming: "",
                      })
                    }
                  >
                    Propose team <ArrowRight aria-hidden="true" />
                  </Button>
                )}
              </div>
            )}
            {state.accepted && !state.transported && activeIncoming && (
              <>
                <Notice>
                  {owner?.name} retains responsibility until both teams confirm
                  and the coordinator validates the handoff.
                </Notice>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!responder || state.outgoingConfirmed}
                    onClick={() =>
                      change("Outgoing team acknowledged handoff", {
                        outgoingConfirmed: true,
                      })
                    }
                  >
                    {state.outgoingConfirmed
                      ? "Outgoing confirmed"
                      : "Confirm outgoing"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!responder || state.incomingConfirmed}
                    onClick={() =>
                      change("Receiving team acknowledged handoff", {
                        incomingConfirmed: true,
                      })
                    }
                  >
                    {state.incomingConfirmed
                      ? "Receiving confirmed"
                      : "Confirm receiving"}
                  </Button>
                  <Button
                    type="button"
                    disabled={
                      !allowed ||
                      !state.outgoingConfirmed ||
                      !state.incomingConfirmed
                    }
                    onClick={() =>
                      change("Handoff validated", {
                        team: state.incoming,
                        incoming: "",
                        outgoingConfirmed: false,
                        incomingConfirmed: false,
                      })
                    }
                  >
                    Validate handoff
                  </Button>
                </div>
              </>
            )}
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <MapPin className="size-3.5" aria-hidden="true" /> {plan.title}
              coordination area
            </p>
          </div>
        </Panel>
      </div>
    </div>
  )
}
