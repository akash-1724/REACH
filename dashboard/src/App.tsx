import { useEffect, useState, useSyncExternalStore } from "react"
import {
  ArrowUpRight,
  BadgeCheck,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Cross,
  HeartPulse,
  House,
  LayoutDashboard,
  Map,
  Monitor,
  Moon,
  Radio,
  ShieldCheck,
  Sun,
  UsersRound,
  Waves,
} from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"

import { CommandOverview } from "./reach/command-overview"
import { IncidentWorkspace } from "./reach/incidents"
import { initialIncidents, type AuditEvent, type Incident } from "./reach/model"
import { ReachMap } from "./reach/reach-map"
import { Workspaces } from "./reach/workspaces"
import "./reach/operations.css"

const navigation = [
  {
    label: "Command",
    pages: [
      {
        id: "overview",
        name: "Overview",
        title: "Command overview",
        icon: LayoutDashboard,
        description:
          "Monitor incidents, coordinate rescue teams, and track shelter capacity.",
      },
      {
        id: "incidents",
        name: "SOS incidents",
        title: "SOS incidents",
        icon: Cross,
        description:
          "Review incoming reports, verify needs, and prioritise case follow-up.",
      },
      {
        id: "map",
        name: "Incident map",
        title: "Incident map",
        icon: Map,
        description:
          "Explore reported incidents, field teams, and shelter locations on the map.",
      },
      {
        id: "verification",
        name: "Verification",
        title: "Information verification",
        icon: BadgeCheck,
        description:
          "Review stale, conflicting, or incomplete observations with their original sources.",
      },
    ],
  },
  {
    label: "Field operations",
    pages: [
      {
        id: "resources",
        name: "Resources",
        title: "Resource registry",
        icon: UsersRound,
        description:
          "Review verified capabilities, equipment, availability, and team commitments.",
      },
      {
        id: "plans",
        name: "Rescue plans",
        title: "Rescue plans",
        icon: ClipboardList,
        description:
          "Match confirmed needs to teams, track stage dependencies, and review handoffs.",
      },
      {
        id: "shelters",
        name: "Shelters",
        title: "Shelter coordination",
        icon: House,
        description:
          "Check suitability, available places, reservations, and admissions.",
      },
      {
        id: "welfare",
        name: "Welfare checks",
        title: "Welfare checks",
        icon: HeartPulse,
        description:
          "Review consented check-ins and record follow-up on missed reporting windows.",
      },
    ],
  },
  {
    label: "System",
    pages: [
      {
        id: "analysis",
        name: "Shortages & scenarios",
        title: "Shortages and scenarios",
        icon: ChartNoAxesCombined,
        description:
          "Inspect current resource gaps and review scenario results.",
      },
      {
        id: "connectivity",
        name: "Connectivity",
        title: "Connectivity and relay",
        icon: Radio,
        description:
          "Inspect SOS acknowledgements, pending updates, and reported Android telemetry.",
      },
      {
        id: "audit",
        name: "Access & audit",
        title: "Access and audit",
        icon: ShieldCheck,
        description:
          "Review role scope and the history of consequential actions.",
      },
    ],
  },
]

const pages = navigation.flatMap((group) => group.pages)
const workspaceIds = new Set(
  pages
    .filter(({ id }) => !["overview", "incidents", "map"].includes(id))
    .map(({ id }) => id)
)
const themes = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const
const roles = [
  "Disaster coordinator",
  "Field responder",
  "Shelter manager",
  "Administrator",
]

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  return () => window.removeEventListener("hashchange", onChange)
}
function getPage() {
  return window.location.hash.slice(1) || "overview"
}

function OperationsSidebar({ page }: { page: string }) {
  const { isMobile, setOpenMobile } = useSidebar()
  const { theme, setTheme } = useTheme()
  const ThemeIcon =
    themes.find((option) => option.value === theme)?.icon ?? Monitor
  return (
    <Sidebar
      collapsible="icon"
      className="reach-side"
      aria-label="REACH navigation"
    >
      <SidebarHeader className="relative px-4 pt-5 pb-5 group-data-[collapsible=icon]:px-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="lg"
              className="gap-3 px-1.5"
              tooltip="REACH"
            >
              <a
                href="#overview"
                onClick={() => setOpenMobile(false)}
                aria-label="REACH command overview"
              >
                <span className="reach-brand">
                  <Waves size={20} aria-hidden="true" />
                </span>
                <span className="grid gap-1 group-data-[collapsible=icon]:hidden">
                  <span className="text-base leading-none font-semibold tracking-[.09em]">
                    REACH
                  </span>
                  <span className="text-[11px] leading-none text-slate-400">
                    Disaster operations
                  </span>
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {isMobile && (
          <SidebarTrigger
            className="absolute top-6 right-3"
            aria-label="Close navigation"
          />
        )}
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Operations">
          {navigation.map(({ label, pages: links }) => (
            <SidebarGroup
              key={label}
              className="px-3 pt-2 pb-3 group-data-[collapsible=icon]:px-2"
            >
              <SidebarGroupLabel className="h-6 px-2.5 text-[10px] font-semibold tracking-[.12em] text-slate-400 uppercase">
                {label}
              </SidebarGroupLabel>
              <SidebarMenu className="gap-0.5">
                {links.map(({ id, name, icon: Icon }) => (
                  <SidebarMenuItem key={id}>
                    <SidebarMenuButton
                      asChild
                      isActive={page === id}
                      tooltip={name}
                      className="h-9 gap-3 px-2.5 text-[13px] text-slate-300"
                    >
                      <a
                        href={"#" + id}
                        aria-current={page === id ? "page" : undefined}
                        onClick={() => setOpenMobile(false)}
                      >
                        <Icon aria-hidden="true" />
                        <span>{name}</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter className="border-t border-white/10 px-3 py-3 group-data-[collapsible=icon]:px-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  tooltip="Appearance"
                  className="h-9 px-2.5 text-slate-300"
                >
                  <ThemeIcon aria-hidden="true" />
                  <span>Appearance</span>
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                side={isMobile ? "top" : "right"}
                sideOffset={10}
              >
                <DropdownMenuRadioGroup value={theme}>
                  {themes.map(({ value, label, icon: Icon }) => (
                    <DropdownMenuRadioItem
                      key={value}
                      value={value}
                      onSelect={() => setTheme(value)}
                    >
                      <Icon />
                      {label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

export default function App({
  accountEmail,
  onSignOut,
  signingOut,
  signOutError,
}: {
  accountEmail: string
  onSignOut: () => void
  signingOut: boolean
  signOutError: string
}) {
  const current = useSyncExternalStore(subscribeToHash, getPage)
  const page = pages.find(({ id }) => id === current) ?? pages[0]
  const [incidents, setIncidents] = useState<Incident[]>(initialIncidents)
  const [selectedId, setSelectedId] = useState("")
  const [role, setRole] = useState(roles[0])
  const [audit, setAudit] = useState<AuditEvent[]>([])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page.id])

  function record(action: string, record: string) {
    const time = new Intl.DateTimeFormat("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date())
    setAudit((events) => [{ action, record, time, actor: role }, ...events])
  }

  function openIncident(id: string) {
    setSelectedId(id)
    window.location.hash = "incidents"
  }

  return (
    <SidebarProvider className="reach-shell">
      <OperationsSidebar page={page.id} />
      <SidebarInset className="min-w-0">
        <header className="reach-topbar">
          <div className="flex min-w-0 items-center gap-2 text-sm sm:gap-3">
            <SidebarTrigger
              aria-label="Toggle navigation"
              className="-ml-1 size-8 shrink-0"
            />
            <span className="hidden h-4 border-l sm:block" aria-hidden="true" />
            <span className="hidden text-muted-foreground md:inline">
              Operations
            </span>
            <ChevronRight
              className="hidden size-3.5 text-muted-foreground md:block"
              aria-hidden="true"
            />
            <span className="truncate font-medium">{page.name}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger
                aria-label="Preview role"
                className="hidden h-8 bg-card text-xs sm:flex"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              title={accountEmail}
              disabled={signingOut}
              onClick={onSignOut}
            >
              Sign out
            </Button>
          </div>
        </header>
        <div className="reach-main">
          {signOutError && (
            <p className="mb-4 text-sm text-destructive" role="alert">
              {signOutError}
            </p>
          )}
          <div className="reach-heading">
            <div>
              <h1 className="text-[32px] leading-tight font-semibold tracking-[-.047em] sm:text-[37px]">
                {page.title}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {page.description}
              </p>
            </div>
            {page.id === "overview" && (
              <Button asChild size="lg" className="w-fit">
                <a href="#incidents">
                  <ClipboardCheck aria-hidden="true" />
                  Open SOS queue
                  <ArrowUpRight aria-hidden="true" />
                </a>
              </Button>
            )}
          </div>
          {page.id === "overview" && (
            <CommandOverview
              incidents={incidents}
              selectedId={selectedId}
              selectIncident={setSelectedId}
              openIncident={openIncident}
            />
          )}
          <div hidden={page.id !== "incidents"}>
            <IncidentWorkspace
              canReview={role === "Disaster coordinator"}
              incidents={incidents}
              selectedId={selectedId}
              selectIncident={setSelectedId}
              updateIncident={(updated) =>
                setIncidents((items) =>
                  items.map((item) => (item.id === updated.id ? updated : item))
                )
              }
              onRecord={record}
            />
          </div>
          {page.id === "map" && <ReachMap full />}
          <div hidden={!workspaceIds.has(page.id)}>
            <Workspaces
              page={page.id}
              onRecord={record}
              audit={audit}
              role={role}
            />
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
