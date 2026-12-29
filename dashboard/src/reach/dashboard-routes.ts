import {
  BellRing,
  ClipboardCheck,
  LayoutDashboard,
  Siren,
  UserRound,
  Users,
} from "lucide-react"
import { matchRoutes } from "react-router-dom"

export const pages = {
  overview: {
    path: "/coordinator",
    title: "Overview",
    grants: ["incident:read"],
  },
  incidents: {
    path: "/coordinator/incidents",
    title: "SOS & Incidents",
    grants: ["incident:read"],
  },
  verification: {
    path: "/coordinator/verification",
    title: "Verification",
    grants: ["incident:read"],
    anyGrant: ["incident:verify", "incident:associate"],
  },
  alerts: {
    path: "/coordinator/alerts",
    title: "Priority & Alerts",
    grants: ["incident:read"],
    anyGrant: ["incident:alert-manage", "incident:priority-policy", "incident:priority-change"],
  },
  synthetic: {
    path: "/coordinator/incidents/synthetic",
    title: "Synthetic SOS",
    grants: ["incident:read", "sos:synthetic"],
  },
  incident: {
    path: "/coordinator/incidents/:id",
    title: "Incident details",
    grants: ["incident:read"],
  },
  users: {
    path: "/admin/users",
    title: "User Management",
    grants: ["account:list-users"],
  },
  create: {
    path: "/admin/users/new",
    title: "Create account",
    grants: ["account:list-users", "account:manage-users"],
  },
  user: {
    path: "/admin/users/:id",
    title: "Account details",
    grants: ["account:list-users"],
  },
  profile: {
    path: "/profile",
    title: "My profile",
    grants: ["account:read-self"],
  },
}

export const navigation = [
  { ...pages.overview, icon: LayoutDashboard, group: "", end: true },
  { ...pages.incidents, icon: Siren, group: "Incident operations", end: false },
  { ...pages.verification, icon: ClipboardCheck, group: "", end: true },
  { ...pages.alerts, icon: BellRing, group: "", end: true },
  { ...pages.users, icon: Users, group: "Administration", end: false },
  { ...pages.profile, icon: UserRound, group: "Account", end: true },
]

export function permitted(page: { grants: string[]; anyGrant?: string[] }, permissions: string[]) {
  return page.grants.every((grant) => permissions.includes(grant)) &&
    (!page.anyGrant || page.anyGrant.some(grant => permissions.includes(grant)))
}

export function home(permissions: string[]) {
  return (
    navigation.find((item) => permitted(item, permissions))?.path ??
    "/access-denied"
  )
}

export function canonical(path: string, permissions: string[]) {
  if (/^\/dashboard\/?$/i.test(path)) return home(permissions)
  return path
    .replace(/^\/dashboard\/users(?=\/|$)/i, pages.users.path)
    .replace(/^\/dashboard\/incidents(?=\/|$)/i, pages.incidents.path)
    .replace(/^\/dashboard\/verification(?=\/|$)/i, pages.verification.path)
    .replace(/^\/dashboard\/alerts(?=\/|$)/i, pages.alerts.path)
    .replace(/^\/dashboard\/profile\/?$/i, pages.profile.path)
}

export function pageAt(path: string) {
  return matchRoutes(Object.values(pages), { pathname: path })?.[0].route
}
