import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom"
import { CheckCircle2, LoaderCircle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { currentUser, login, logout, type Principal } from "./auth-api"
import { SignIn } from "./sign-in"
import { Welcome } from "./public-entry"
import { ProfilePage } from "./profile"
import { UsersPage, CreateUserPage, UserDetailPage } from "./user-management"
import { UsersDirectoryProvider } from "./users-directory-provider"
import { IncidentDirectory, IncidentDetail, SyntheticSOS } from "./live-incidents"
import { alertBannerClass, RoleBadge, sectionPanelClass, StatusPill } from "./ui-styles"
import { canonical, home, pageAt, pages, permitted } from "./dashboard-routes"
import { DashboardShell } from "./dashboard-shell"
import { confirmVoluntaryLogout } from "./use-unsaved-account-changes"
import { IncidentMemory } from "./incident-memory"

const Coordination = lazy(async () => ({ default: (await import("./coordination")).Coordination }))

type SessionState =
  | { kind: "checking" | "signed-out" | "unavailable" }
  | { kind: "active"; principal: Principal }

const permissionLabels: Record<string, string> = {
  "account:read-self": "View your account",
  "account:change-own-password": "Change your own password",
  "account:edit-self": "Edit your own profile",
  "account:admin-check": "Administrator access check",
  "account:list-users": "View user directory",
  "account:manage-users": "Create and manage user accounts",
  "incident:read": "View incident directory and details",
  "incident:verify": "Review and verify reported needs",
  "incident:associate": "Compare and link incidents",
  "incident:priority-policy": "Configure priority and follow-up intervals",
  "incident:priority-change": "Confirm urgency and adjust queue order",
  "incident:alert-manage": "Manage overdue follow-up",
  "sos:submit": "Submit SOS reports",
  "sos:synthetic": "Submit synthetic SOS reports",
}

function Overview({ principal }: { principal: Principal }) {
  return (
    <div className="grid gap-6">
      <h1>Coordination dashboard</h1>
      <section className={`${sectionPanelClass} p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Signed-in account</h2>
          <StatusPill tone="teal" label="Active session" icon={<CheckCircle2 />} />
        </div>
        <div className="mt-5 grid gap-6 border-t pt-5 md:grid-cols-[minmax(0,1fr)_2fr]">
          <dl className="space-y-2">
            <dt className="text-muted-foreground">Username</dt>
            <dd className="break-all font-medium">{principal.username}</dd>
            <dt className="mt-5 text-muted-foreground">Role</dt>
            <dd><RoleBadge role={principal.role} /></dd>
          </dl>
          <div>
            <h3 className="font-semibold">Current permissions</h3>
            <ul className="mt-2 divide-y" aria-label="Current permissions">
              {principal.permissions.map(permission => (
                <li key={permission} className="flex items-center gap-3 py-3">
                  <CheckCircle2 aria-hidden className="size-4 shrink-0 text-green-700 dark:text-green-300" />
                  {permissionLabels[permission] ?? permission}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  )
}

function DetailRoute({ onUnauthorized, canManage }: { onUnauthorized: (status: number) => void; canManage: boolean }) {
  const { id = "" } = useParams()
  const navigate = useNavigate()
  const { search } = useLocation()
  return <UserDetailPage key={id} userId={id} canManage={canManage} onUnauthorized={onUnauthorized} onBack={() => navigate(pages.users.path + search)} />
}

export function AuthenticatedDashboard() {
  const location = useLocation()
  const navigate = useNavigate()
  const [state, setState] = useState<SessionState>({ kind: "checking" })
  const [probe, setProbe] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState(false)
  const logoutBusy = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    void currentUser(controller.signal).then(
      principal => {
        if (!controller.signal.aborted) setState(principal ? { kind: "active", principal } : { kind: "signed-out" })
      },
      () => { if (!controller.signal.aborted) setState({ kind: "unavailable" }) },
    )
    return () => controller.abort()
  }, [probe])

  const endSession = useCallback(() => {
    setLogoutError(false)
    setState({ kind: "signed-out" })
    navigate("/login", { replace: true })
  }, [navigate])

  const handleUnauthorized = useCallback((status: number) => {
    if (status === 401) return endSession()
    navigate("/access-denied", { replace: true })
    setState({ kind: "checking" })
    setProbe(value => value + 1)
  }, [endSession, navigate])

  async function signOut() {
    if (logoutBusy.current || !confirmVoluntaryLogout()) return
    logoutBusy.current = true
    setSigningOut(true)
    setLogoutError(false)
    try {
      await logout()
      endSession()
    } catch {
      setLogoutError(true)
    } finally {
      logoutBusy.current = false
      setSigningOut(false)
    }
  }

  if (state.kind === "checking" || state.kind === "unavailable") {
    return (
      <main className="grid min-h-svh place-items-center p-5">
        {state.kind === "checking" ? (
          <p className="flex items-center gap-3" role="status"><LoaderCircle className="animate-spin" /> Checking sign-in…</p>
        ) : (
          <section className={`${sectionPanelClass} grid max-w-md gap-5 p-6`}>
            <h1>REACH sign-in unavailable</h1>
            <p role="alert" className={alertBannerClass}>Cannot reach the REACH sign-in service. Try again.</p>
            <Button onClick={() => { setState({ kind: "checking" }); setProbe(value => value + 1) }}>
              <RefreshCw /> Try again
            </Button>
          </section>
        )}
      </main>
    )
  }
  if (state.kind !== "active") {
    if (location.pathname === "/") return <Welcome />
    if (location.pathname !== "/login") {
      return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />
    }
    return <SignIn onSubmit={async credentials => {
      const principal = await login(credentials)
      setState({ kind: "active", principal })
    }} />
  }

  const { principal } = state
  const { permissions } = principal
  // A callback that could not recover its attempt cannot tell enrollment from sign-in.
  if (location.pathname === "/login" && new URLSearchParams(location.search).get("google") === "failed") {
    return <Navigate replace to="/profile?google=failed" />
  }
  const from: unknown = location.state?.from
  if (location.pathname === "/login" && typeof from === "string" && /^\/(?![\\/])/.test(from)) {
    const target = new URL(from, window.location.origin)
    const pathname = canonical(target.pathname, permissions)
    const destination = pageAt(pathname)
    if (target.origin === window.location.origin && destination && permitted(destination, permissions)) {
      return <Navigate replace to={{ pathname, search: target.search, hash: target.hash }} />
    }
  }
  const path = canonical(location.pathname, permissions)
  if (path !== location.pathname) return <Navigate replace to={{ pathname: path, search: location.search, hash: location.hash }} />
  const page = pageAt(path)
  if (!page && path !== "/access-denied") return <Navigate replace to={home(permissions)} />
  const allowed = page && permitted(page, permissions)
  const canManage = permissions.includes("account:manage-users")
  const users = pages.users.path
  const detail = (id: string) => navigate(`${users}/${encodeURIComponent(id)}${location.search}`)
  return (
    <DashboardShell principal={principal} title={allowed ? page.title : "Access denied"} signingOut={signingOut} signOut={signOut}>
      {logoutError && <p role="alert" className={alertBannerClass}>Could not sign out. Try again.</p>}
      <UsersDirectoryProvider key={principal.id}>
        <IncidentMemory>
        {!allowed ? <section className={`${sectionPanelClass} p-6`}><h1>Access denied</h1><p className="mt-3">Your account does not have access to this page.</p></section> :
          <Routes>
            <Route path={pages.overview.path} element={<Overview principal={principal} />} />
            <Route path={pages.incidents.path} element={<IncidentDirectory canSynthetic={permitted(pages.synthetic, permissions)} onUnauthorized={handleUnauthorized} />} />
            <Route path={pages.synthetic.path} element={<div className="incident-workspace"><SyntheticSOS onUnauthorized={handleUnauthorized} /></div>} />
            <Route path={pages.incident.path} element={<IncidentDetail key={path} canSynthetic={permitted(pages.synthetic, permissions)} canReview={permitted(pages.verification,permissions)} canPrioritize={permitted(pages.alerts,permissions)} onUnauthorized={handleUnauthorized} />} />
            {(["verification","alerts"] as const).map(mode =>
              <Route key={mode} path={pages[mode].path} element={
                <Suspense fallback={<p role="status">Loading workspace…</p>}>
                   <Coordination key={mode} mode={mode} permissions={permissions} onUnauthorized={handleUnauthorized}/>
                </Suspense>
              }/>
            )}
            <Route path={pages.profile.path} element={<ProfilePage onUnauthorized={handleUnauthorized} onPasswordChanged={endSession} />} />
            <Route path={users} element={<UsersPage canManage={canManage} onUnauthorized={handleUnauthorized} onCreate={() => navigate(`${pages.create.path}${location.search}`)} onSelectUser={detail} />} />
            <Route path={pages.create.path} element={<CreateUserPage onUnauthorized={handleUnauthorized} onCancel={() => navigate(users + location.search)} onCreated={user => detail(user.id)} />} />
            <Route path={pages.user.path} element={<DetailRoute canManage={canManage} onUnauthorized={handleUnauthorized} />} />
          </Routes>}
        </IncidentMemory>
      </UsersDirectoryProvider>
    </DashboardShell>
  )
}
