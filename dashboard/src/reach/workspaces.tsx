import { useState } from "react"
import {
  initialBookings,
  initialTeams,
  Resources,
  RescuePlans,
  Shelters,
} from "./field-operations"
import type { AuditEvent } from "./model"
import { Audit, Verification, Welfare } from "./review-operations"
import { Notice, Panel, type RecordAction } from "./workflow-ui"

function Connectivity() {
  return (
    <div className="grid gap-4">
      <Panel title="SOS delivery trace">
        <Notice>No delivery events available.</Notice>
      </Panel>
      <Panel title="Battery-aware field telemetry">
        <Notice>No device telemetry available.</Notice>
      </Panel>
    </div>
  )
}

function Analysis() {
  return (
    <div className="grid gap-4">
      <Panel title="Current resource gaps">
        <Notice>No resource or demand data available.</Notice>
      </Panel>
      <Panel title="Scenario comparison">
        <Notice>No scenario results available.</Notice>
      </Panel>
    </div>
  )
}

export function Workspaces({
  page,
  onRecord,
  audit,
  role,
}: {
  page: string
  onRecord: RecordAction
  audit: AuditEvent[]
  role: string
}) {
  const [teams, setTeams] = useState(initialTeams)
  const [bookings, setBookings] = useState(initialBookings)
  const coordinator = role === "Disaster coordinator"
  return (
    <>
      <div hidden={page !== "resources"}>
        <Resources
          teams={teams}
          setTeams={setTeams}
          onRecord={onRecord}
          allowed={coordinator}
        />
      </div>
      <div hidden={page !== "plans"}>
        <RescuePlans
          teams={teams}
          bookings={bookings}
          onRecord={onRecord}
          allowed={coordinator}
          responder={coordinator || role === "Field responder"}
        />
      </div>
      <div hidden={page !== "shelters"}>
        <Shelters
          bookings={bookings}
          setBookings={setBookings}
          onRecord={onRecord}
          allowed={coordinator || role === "Shelter manager"}
        />
      </div>
      <div hidden={page !== "welfare"}>
        <Welfare onRecord={onRecord} allowed={coordinator} />
      </div>
      <div hidden={page !== "verification"}>
        <Verification onRecord={onRecord} allowed={coordinator} />
      </div>
      <div hidden={page !== "analysis"}>
        <Analysis />
      </div>
      <div hidden={page !== "connectivity"}>
        <Connectivity />
      </div>
      <div hidden={page !== "audit"}>
        <Audit audit={audit} role={role} />
      </div>
    </>
  )
}
