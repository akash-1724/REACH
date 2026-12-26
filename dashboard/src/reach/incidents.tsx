import { useState, type FormEvent } from "react"
import {
  ArrowDownUp,
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileText,
  History,
  MapPin,
  Radio,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

import type { Incident } from "./model"

type IncidentWorkspaceProps = {
  canReview: boolean
  incidents: Incident[]
  selectedId: string
  selectIncident: (id: string) => void
  updateIncident: (incident: Incident) => void
  onRecord: (action: string, record: string) => void
}

type Response = {
  received: boolean
  offered: boolean
  accepted: boolean
  completed: boolean
}
type HistoryEntry = { action: string; detail: string }
type CaseNotes = {
  review?: {
    mode: string
    note: string
    report: Incident
  }
  priorityReason?: string
  response?: Response
  history?: HistoryEntry[]
}

const priorities: Incident["priority"][] = ["Critical", "High", "Moderate"]
const priorityStyles: Record<Incident["priority"], string> = {
  Critical:
    "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300",
  High: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
  Moderate:
    "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
}

const selectStyles = "h-9 w-full rounded-lg bg-background"
const panelStyles = "min-w-0 gap-0 rounded-xl border shadow-none ring-0"
const sectionStyles = "space-y-3 rounded-lg border bg-card p-3.5 sm:p-4"

function PriorityBadge({ priority }: { priority: Incident["priority"] }) {
  return (
    <Badge variant="outline" className={priorityStyles[priority]}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {priority}
    </Badge>
  )
}

function Queue({
  incidents,
  selectedId,
  selectIncident,
}: Pick<
  IncidentWorkspaceProps,
  "incidents" | "selectedId" | "selectIncident"
>) {
  const [query, setQuery] = useState("")
  const [priority, setPriority] = useState("all")
  const [status, setStatus] = useState("all")
  const search = query.trim().toLowerCase()
  const filtered = incidents
    .filter((caseRecord) => {
      const searchable = [
        caseRecord.id,
        caseRecord.title,
        caseRecord.location,
        caseRecord.category,
      ]
      return (
        searchable.some((field) => field.toLowerCase().includes(search)) &&
        (priority === "all" || caseRecord.priority === priority) &&
        (status === "all" ||
          caseRecord.status === status ||
          (status === "overdue" && caseRecord.overdue))
      )
    })
    .sort(
      (first, second) =>
        priorities.indexOf(first.priority) -
          priorities.indexOf(second.priority) ||
        Number(Boolean(second.overdue)) - Number(Boolean(first.overdue))
    )

  return (
    <Card className={panelStyles}>
      <CardHeader className="border-b pb-3.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight">
            Priority queue
          </h2>
          <Badge variant="secondary">
            {filtered.length} of {incidents.length}
          </Badge>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ArrowDownUp aria-hidden="true" className="size-3.5" /> Urgency first,
          then overdue
        </p>
        <div className="relative mt-2">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
          />
          <Input
            aria-label="Search incidents"
            placeholder="Find a case or location"
            className="h-9 pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Select value={priority} onValueChange={setPriority}>
            <SelectTrigger
              aria-label="Filter priority"
              className={selectStyles}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              {priorities.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger
              aria-label="Filter case status"
              className={selectStyles}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="Awaiting review">Awaiting review</SelectItem>
              <SelectItem value="Dispatched">Dispatched</SelectItem>
              <SelectItem value="Monitoring">Monitoring</SelectItem>
              <SelectItem value="overdue">Overdue only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {filtered.length > 0 ? (
          <ul aria-label="Matching incidents" className="divide-y">
            {filtered.map((incident) => (
              <li key={incident.id}>
                <button
                  type="button"
                  aria-current={incident.id === selectedId ? "true" : undefined}
                  onClick={() => selectIncident(incident.id)}
                  className={cn(
                    "flex w-full min-w-0 flex-col gap-2 border-l-[3px] border-transparent px-3 py-3.5 text-left transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-4",
                    incident.id === selectedId &&
                      "border-teal-600 bg-teal-50/80 hover:bg-teal-50 dark:border-teal-400 dark:bg-teal-950/40 dark:hover:bg-teal-950/60"
                  )}
                >
                  <span className="flex w-full flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-wide text-muted-foreground">
                      {incident.id}
                    </span>
                    <PriorityBadge priority={incident.priority} />
                  </span>
                  <span className="flex w-full items-start justify-between gap-2 text-sm leading-snug font-semibold">
                    {incident.title}
                    <ChevronRight
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    />
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <MapPin aria-hidden="true" className="size-3.5" />{" "}
                      {incident.location}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock3 aria-hidden="true" className="size-3.5" />{" "}
                      {incident.time}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted-foreground">
                      {incident.status}
                    </span>
                    {incident.overdue && (
                      <span className="font-medium text-red-700 dark:text-red-300">
                        Overdue
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="space-y-2 px-4 py-6 text-center text-sm">
            <p className="text-muted-foreground">
              No cases match these filters.
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setPriority("all")
                setStatus("all")
              }}
            >
              Clear filters
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function IntakeDialog({
  incident,
  onSave,
}: {
  incident: Incident
  onSave: (updated: Incident, mode: string, note: string) => void
}) {
  const [open, setOpen] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const category = String(values.get("category")).trim()
    const location = String(values.get("location")).trim()
    const note = String(values.get("note")).trim()
    const people = Number(values.get("people"))
    if (
      !category ||
      !location ||
      !note ||
      !Number.isInteger(people) ||
      people < 1
    )
      return
    onSave(
      { ...incident, category, location, people },
      String(values.get("mode")),
      note
    )
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="h-9">
          <ShieldCheck /> Review intake
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Review SOS intake</DialogTitle>
          <DialogDescription>
            Verify the working fields for {incident.id}. The original report
            stays in the case history.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="review-categories" className="font-medium">
              Assistance categories
            </label>
            <Input
              id="review-categories"
              name="category"
              defaultValue={incident.category}
              required
              pattern=".*\S.*"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
            <div className="grid gap-1.5">
              <label htmlFor="review-location" className="font-medium">
                Location
              </label>
              <Input
                id="review-location"
                name="location"
                defaultValue={incident.location}
                required
                pattern=".*\S.*"
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="review-people" className="font-medium">
                People affected
              </label>
              <Input
                id="review-people"
                name="people"
                type="number"
                min={1}
                defaultValue={incident.people}
                required
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="review-mode" className="font-medium">
              Review method
            </label>
            <Select name="mode" defaultValue="Reviewed suggestions">
              <SelectTrigger id="review-mode" className={selectStyles}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Reviewed suggestions">
                  Reviewed suggestions
                </SelectItem>
                <SelectItem value="Manual override">Manual override</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="review-note" className="font-medium">
              Review note
            </label>
            <Input
              id="review-note"
              name="note"
              required
              pattern=".*\S.*"
              placeholder="Evidence checked or reason for correction"
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit">Save review</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PriorityDialog({
  incident,
  onSave,
}: {
  incident: Incident
  onSave: (updated: Incident, reason: string) => void
}) {
  const [open, setOpen] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const priority = priorities.find(
      (option) => option === values.get("priority")
    )
    const reason = String(values.get("reason")).trim()
    if (!priority || !reason) return
    onSave({ ...incident, priority }, reason)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Set urgency
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set incident urgency</DialogTitle>
          <DialogDescription>
            The queue uses this urgency and keeps the coordinator’s rationale.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="next-priority" className="font-medium">
              Priority
            </label>
            <Select name="priority" defaultValue={incident.priority}>
              <SelectTrigger id="next-priority" className={selectStyles}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {priorities.map((priority) => (
                  <SelectItem key={priority} value={priority}>
                    {priority}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="priority-reason" className="font-medium">
              Rationale
            </label>
            <Input
              id="priority-reason"
              name="reason"
              required
              pattern=".*\S.*"
              placeholder="Why is this priority appropriate?"
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit">Save priority</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CaseTimeline({
  response,
  canOffer,
  recordResponse,
}: {
  response: Response
  canOffer: boolean
  recordResponse: (action: "offer" | "accept" | "complete") => void
}) {
  const steps = [
    {
      key: "receipt",
      title: "Service receipt",
      body: response.received
        ? "Matching service acknowledgement"
        : "Waiting for service acknowledgement",
      done: response.received,
    },
    {
      key: "acceptance",
      title: "Team acceptance",
      body: response.accepted
        ? "responder accepted"
        : response.offered
          ? "Offer awaiting responder decision"
          : "No response offer recorded",
      done: response.accepted,
    },
    {
      key: "completion",
      title: "Case completion",
      body: response.completed
        ? "outcome recorded"
        : "No completion evidence recorded",
      done: response.completed,
    },
  ]
  return (
    <section className={sectionStyles}>
      <h3 className="flex items-center gap-2 font-semibold">
        <Radio
          aria-hidden="true"
          className="size-4 text-teal-700 dark:text-teal-300"
        />{" "}
        Response milestones
      </h3>
      <ol className="grid gap-2 sm:grid-cols-3">
        {steps.map((step) => (
          <li
            key={step.key}
            className="grid content-start gap-1.5 rounded-lg border bg-muted/30 p-2.5"
          >
            <span className="flex items-start gap-1.5 text-xs font-semibold">
              {step.done ? (
                <Check
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-teal-700 dark:text-teal-300"
                />
              ) : (
                <Clock3
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
              )}
              {step.title}
            </span>
            <span className="text-xs leading-relaxed text-muted-foreground">
              {step.body}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        {!response.offered && (
          <Button
            variant="outline"
            size="sm"
            disabled={!canOffer}
            onClick={() => recordResponse("offer")}
          >
            Stage response offer
          </Button>
        )}
        {response.offered && !response.accepted && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => recordResponse("accept")}
          >
            Record acceptance
          </Button>
        )}
        {response.accepted && !response.completed && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => recordResponse("complete")}
          >
            Record completion
          </Button>
        )}
        {!canOffer && !response.offered && (
          <span className="text-xs text-muted-foreground">
            Review the intake before offering a response.
          </span>
        )}
      </div>
    </section>
  )
}

export function IncidentWorkspace({
  incidents,
  selectedId,
  selectIncident,
  updateIncident,
  onRecord,
  canReview,
}: IncidentWorkspaceProps) {
  const [caseNotes, setCaseNotes] = useState<Record<string, CaseNotes>>({})
  const incident =
    incidents.find((item) => item.id === selectedId) ?? incidents[0]
  if (!incident) {
    return (
      <Card className={panelStyles}>
        <CardContent>No cases are available for this workspace.</CardContent>
      </Card>
    )
  }

  const notes = caseNotes[incident.id] ?? {}
  const response = notes.response ?? {
    received: true,
    offered:
      incident.status === "Dispatched" || incident.status === "Monitoring",
    accepted: incident.status === "Monitoring",
    completed: false,
  }
  const original = notes.review?.report ?? incident

  function record(changes: CaseNotes, action: string, detail: string) {
    setCaseNotes((previous) => {
      const current = previous[incident.id] ?? {}
      return {
        ...previous,
        [incident.id]: {
          ...current,
          ...changes,
          history: [{ action, detail }, ...(current.history ?? [])],
        },
      }
    })
    onRecord(action, incident.id + " · " + detail)
  }

  function updateResponse(action: "offer" | "accept" | "complete") {
    switch (action) {
      case "offer":
        if (!response.received || !notes.review || response.offered) return
        record(
          { response: { ...response, offered: true } },
          "Response offer staged",
          "responder · awaiting acceptance"
        )
        break
      case "accept":
        if (!response.offered || response.accepted) return
        updateIncident({ ...incident, status: "Dispatched" })
        record(
          { response: { ...response, accepted: true } },
          "Team acceptance recorded",
          "responder explicitly accepted the offer"
        )
        break
      case "complete":
        if (!response.accepted || response.completed) return
        updateIncident({ ...incident, status: "Monitoring" })
        record(
          { response: { ...response, completed: true } },
          "Case completion recorded",
          "completion evidence"
        )
        break
    }
  }

  function chooseCase(id: string) {
    selectIncident(id)
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() =>
        document
          .getElementById("incident-case-detail")
          ?.scrollIntoView({ block: "start" })
      )
    }
  }

  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(14rem,0.8fr)_minmax(0,1.58fr)]">
      <Queue
        incidents={incidents}
        selectedId={incident.id}
        selectIncident={chooseCase}
      />
      <Card
        id="incident-case-detail"
        className={cn(panelStyles, "scroll-mt-20")}
      >
        <CardHeader className="gap-2.5 border-b pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground">
              {incident.id}
            </span>
            <PriorityBadge priority={incident.priority} />
            <Badge variant="secondary">{incident.status}</Badge>
            {incident.overdue && (
              <Badge
                variant="outline"
                className="border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
              >
                <CircleAlert aria-hidden="true" /> Overdue
              </Badge>
            )}
          </div>
          <h2 className="text-xl leading-tight font-semibold tracking-tight sm:text-2xl">
            {incident.title}
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground sm:text-sm">
            <span className="flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="size-4" />{" "}
              {incident.location}
            </span>
            <span className="flex items-center gap-1.5">
              <Users aria-hidden="true" className="size-4" /> {incident.people}{" "}
              affected
            </span>
            <span className="flex items-center gap-1.5">
              <Clock3 aria-hidden="true" className="size-4" /> {incident.time}
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-3.5 sm:p-4">
          <Tabs key={incident.id} defaultValue="summary">
            <TabsList className="h-auto max-w-full flex-wrap justify-start">
              <TabsTrigger value="summary">Case summary</TabsTrigger>
              <TabsTrigger value="duplicates">Duplicate review</TabsTrigger>
              <TabsTrigger value="history">History</TabsTrigger>
            </TabsList>
            <TabsContent value="summary" className="space-y-3 pt-2">
              {!canReview && (
                <p className="rounded-lg border bg-muted p-2 text-xs text-muted-foreground">
                  This role can view case details. Incident review and changes
                  require the coordinator role.
                </p>
              )}
              <fieldset disabled={!canReview} className="min-w-0 space-y-3">
                <section className={sectionStyles}>
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div>
                      <h3 className="flex items-center gap-2 font-semibold">
                        <FileText
                          aria-hidden="true"
                          className="size-4 text-teal-700 dark:text-teal-300"
                        />{" "}
                        SOS intake
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Source report
                      </p>
                    </div>
                    <IntakeDialog
                      incident={incident}
                      onSave={(updated, mode, note) => {
                        updateIncident(updated)
                        record(
                          { review: { mode, note, report: original } },
                          "Intake review saved",
                          mode + ": " + note
                        )
                      }}
                    />
                  </div>
                  <p className="leading-relaxed text-muted-foreground">
                    {original.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{incident.category}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {notes.review
                        ? notes.review.mode
                        : "suggestion · awaiting verification"}
                    </span>
                  </div>
                  {notes.review && (
                    <div className="rounded-md bg-teal-50 p-2.5 text-xs text-teal-900 dark:bg-teal-950/50 dark:text-teal-200">
                      <div className="font-medium">Coordinator note</div>
                      <p className="mt-1">{notes.review.note}</p>
                      <p className="mt-1">
                        Original fields · {original.category} ·{" "}
                        {original.people} people · {original.location}
                      </p>
                    </div>
                  )}
                </section>
                <section className={sectionStyles}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">Urgency and waiting</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {incident.overdue
                          ? "Follow-up window exceeded"
                          : "Follow-up window open"}{" "}
                        · receipt time {incident.time}
                      </p>
                    </div>
                    <PriorityDialog
                      incident={incident}
                      onSave={(updated, reason) => {
                        updateIncident(updated)
                        record(
                          { priorityReason: reason },
                          "Urgency reviewed",
                          updated.priority + " · " + reason
                        )
                      }}
                    />
                  </div>
                  {notes.priorityReason && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {notes.priorityReason}
                    </p>
                  )}
                </section>
                <CaseTimeline
                  response={response}
                  canOffer={response.received && Boolean(notes.review)}
                  recordResponse={updateResponse}
                />
              </fieldset>
            </TabsContent>
            <TabsContent value="duplicates" className="pt-2">
              <p className="p-4 text-sm text-muted-foreground">
                No duplicate candidates available.
              </p>
            </TabsContent>
            <TabsContent value="history" className="pt-2">
              <section className={sectionStyles}>
                <h3 className="flex items-center gap-2 font-semibold">
                  <History
                    aria-hidden="true"
                    className="size-4 text-teal-700 dark:text-teal-300"
                  />{" "}
                  Case history
                </h3>
                <ol className="space-y-2.5">
                  {(notes.history ?? []).map(({ action, detail }, index) => (
                    <li
                      key={action + index}
                      className="flex gap-2.5 rounded-lg border p-2.5"
                    >
                      <ArrowRight
                        aria-hidden="true"
                        className="mt-0.5 size-3.5 shrink-0 text-teal-700 dark:text-teal-300"
                      />
                      <div>
                        <p className="text-xs font-semibold">{action}</p>
                        <p className="mt-1 text-xs break-words text-muted-foreground">
                          {detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
