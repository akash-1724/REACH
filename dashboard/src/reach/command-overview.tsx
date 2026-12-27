import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleAlert,
  Clock3,
  LifeBuoy,
  MapPin,
  Radio,
  UsersRound,
  Waves,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { ReachMap } from "./reach-map"
import { priorityOrder, type Incident } from "./model"

export function PriorityBadge({
  priority,
}: {
  priority: Incident["priority"]
}) {
  return (
    <span className={"reach-priority reach-priority-" + priority.toLowerCase()}>
      <span />
      {priority}
    </span>
  )
}

export function CommandOverview({
  incidents,
  selectedId,
  selectIncident,
  openIncident,
}: {
  incidents: Incident[]
  selectedId: string
  selectIncident: (id: string) => void
  openIncident: (id: string) => void
}) {
  const queue = [...incidents].sort(
    (a, b) =>
      priorityOrder[a.priority] - priorityOrder[b.priority] ||
      Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) ||
      a.time.localeCompare(b.time)
  )
  const metrics = [
    {
      title: "Open incidents",
      value: incidents.length,
      detail:
        incidents.filter((item) => item.status === "Awaiting review").length +
        " awaiting review",
      icon: LifeBuoy,
      tone: "teal",
    },
    {
      title: "Critical priority",
      value: incidents.filter((item) => item.priority === "Critical").length,
      detail: "Requires immediate review",
      icon: CircleAlert,
      tone: "rose",
    },
    {
      title: "People reported",
      value: incidents.reduce((count, item) => count + item.people, 0),
      detail: "Across open incident reports",
      icon: UsersRound,
      tone: "blue",
    },
    {
      title: "Overdue cases",
      value: incidents.filter((item) => item.overdue).length,
      detail: "Need coordinator follow-up",
      icon: Clock3,
      tone: "amber",
    },
  ]
  return (
    <div className="grid gap-5">
      <section
        className="grid grid-cols-2 gap-3 min-[1150px]:grid-cols-4"
        aria-label="Incident metrics"
      >
        {metrics.map(({ title, value, detail, icon: Icon, tone }) => (
          <div key={title} className="reach-metric">
            <span className={"reach-metric-icon reach-tone-" + tone}>
              <Icon size={18} aria-hidden="true" />
            </span>
            <span className="text-sm font-medium text-muted-foreground">
              {title}
            </span>
            <strong className="text-[31px] leading-none font-semibold tracking-[-.055em] tabular-nums">
              {incidents.length ? value : "—"}
            </strong>
            <span className="text-xs leading-normal text-muted-foreground">
              {incidents.length ? detail : "No records"}
            </span>
          </div>
        ))}
      </section>
      <div className="reach-command-grid">
        <section
          className="reach-panel min-w-0 overflow-hidden"
          aria-labelledby="area-map"
        >
          <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4">
            <div>
              <h2
                id="area-map"
                className="text-base font-semibold tracking-tight"
              >
                Incident map
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Incident, responder and shelter locations
              </p>
            </div>
            <a
              href="#map"
              className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-xs font-semibold text-primary hover:underline"
            >
              Open map <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          </header>
          <ReachMap />
        </section>
        <section
          className="reach-panel flex min-w-0 flex-col"
          aria-labelledby="priority-queue"
        >
          <header className="flex items-start justify-between gap-3 border-b px-4 py-4">
            <div>
              <h2
                id="priority-queue"
                className="text-base font-semibold tracking-tight"
              >
                Priority queue
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Urgency, overdue status, and receipt time
              </p>
            </div>
            <span className="reach-count">
              {incidents.length ? incidents.length + " open" : "Empty"}
            </span>
          </header>
          <ul className="grid flex-1" aria-label="Priority incidents">
            {queue.length === 0 && (
              <li className="p-6 text-sm text-muted-foreground">
                No incidents in the queue.
              </li>
            )}
            {queue.slice(0, 4).map((incident) => (
              <li
                key={incident.id}
                className="min-w-0 border-b last:border-b-0"
              >
                <button
                  type="button"
                  className="reach-queue-row"
                  aria-pressed={selectedId === incident.id}
                  onClick={() => selectIncident(incident.id)}
                >
                  <span className="flex min-w-0 items-center justify-between gap-2">
                    <span className="font-semibold">{incident.title}</span>
                    <PriorityBadge priority={incident.priority} />
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin size={13} aria-hidden="true" />
                      {incident.location}
                    </span>
                    <span className="font-mono">{incident.id}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
            <a
              className="text-xs font-semibold text-primary hover:underline"
              href="#incidents"
            >
              Full queue
            </a>
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedId}
              onClick={() => openIncident(selectedId)}
            >
              Open selected <ArrowRight aria-hidden="true" />
            </Button>
          </footer>
        </section>
      </div>
      <section
        className="grid gap-3 md:grid-cols-3"
        aria-label="Operational workspaces"
      >
        {[
          {
            title: "Field response",
            copy: "Team availability, rescue stages and handoffs",
            href: "plans",
            icon: LifeBuoy,
          },
          {
            title: "Shelter coordination",
            copy: "Suitability, reservations and occupied places",
            href: "shelters",
            icon: Waves,
          },
          {
            title: "Communications",
            copy: "SOS receipt, relay delivery and field telemetry",
            href: "connectivity",
            icon: Radio,
          },
        ].map(({ title, copy, href, icon: Icon }) => (
          <a
            className="reach-panel group flex min-w-0 items-center gap-3 p-4 hover:border-primary/50"
            href={"#" + href}
            key={href}
          >
            <span className="reach-metric-icon reach-tone-teal">
              <Icon size={18} aria-hidden="true" />
            </span>
            <span className="grid gap-0.5">
              <span className="text-sm font-semibold">{title}</span>
              <span className="text-xs text-muted-foreground">{copy}</span>
            </span>
            <ArrowDownRight
              className="ml-auto size-4 shrink-0 text-muted-foreground group-hover:text-primary"
              aria-hidden="true"
            />
          </a>
        ))}
      </section>
    </div>
  )
}
