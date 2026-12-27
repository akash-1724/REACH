import { useEffect, useRef, useState } from "react"
import { Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { currentUser, login, logout, type Principal } from "./auth-api"
import { SignIn } from "./sign-in"
import { ProfilePage } from "./profile"
import { UsersPage, CreateUserPage, UserDetailPage } from "./user-management"
import { IncidentDirectory, IncidentDetail, SyntheticSOS } from "./live-incidents"

type SessionState =
  | { kind: "checking" }
  | { kind: "signed-out" }
  | { kind: "active"; principal: Principal }
  | { kind: "unavailable" }

const permissionLabels: Record<string, string> = {
  "account:read-self": "View your account",
  "account:change-own-password": "Change your own password (API)",
  "account:admin-check": "Administrator access check",
}

function DetailRoute({ onUnauthorized }: { onUnauthorized: (status: number) => void }) {
  const { id = "" } = useParams()
  const navigate = useNavigate()
  return <UserDetailPage userId={id} onUnauthorized={onUnauthorized} onBack={() => navigate("/dashboard/users")} />
}

export function AuthenticatedDashboard() {
  const navigate = useNavigate()
  const [state, setState] = useState<SessionState>({ kind: "checking" })
  const [probe, setProbe] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState(false)
  const logoutBusy = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    void currentUser(controller.signal).then(
      (principal) => {
        if (!controller.signal.aborted) setState(principal ? { kind: "active", principal } : { kind: "signed-out" })
      },
      () => { if (!controller.signal.aborted) setState({ kind: "unavailable" }) },
    )
    return () => controller.abort()
  }, [probe])

  async function signOut() {
    if (logoutBusy.current) return
    logoutBusy.current = true
    setSigningOut(true)
    setLogoutError(false)
    try {
      await logout()
      setState({ kind: "signed-out" })
    } catch {
      setLogoutError(true)
    } finally {
      logoutBusy.current = false
      setSigningOut(false)
    }
  }

  if (state.kind === "checking") {
    return <main className="grid min-h-svh place-items-center"><p role="status">Checking sign-in…</p></main>
  }

  if (state.kind === "unavailable") {
    return (
      <main className="mx-auto grid max-w-md gap-4 px-6 py-12">
        <h1 className="text-2xl font-semibold">REACH sign-in unavailable</h1>
        <p role="alert">Cannot reach the REACH sign-in service. Try again.</p>
        <Button onClick={() => {
          setState({ kind: "checking" })
          setProbe((value) => value + 1)
        }}>Try again</Button>
      </main>
    )
  }

  if (state.kind === "signed-out") {
    return (
      <Routes>
        <Route path="/login" element={<SignIn onSubmit={async (credentials) => {
          setState({ kind: "active", principal: await login(credentials) })
        }} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  const { principal } = state
  const canListUsers = principal.permissions.includes("account:list-users")
  const canManageUsers = principal.permissions.includes("account:manage-users")
  const canReadIncidents = principal.permissions.includes("incident:read")
  const canSynthetic = principal.permissions.includes("sos:synthetic")
  function handleUnauthorized(status: number) {
    if (status === 401) setState({ kind: "signed-out" })
    else {
      navigate("/dashboard", { replace: true })
      setState({ kind: "checking" })
      setProbe((value) => value + 1)
    }
  }
  return (
    <Routes>
      <Route path="/dashboard/*" element={(
        <div className="min-h-svh md:grid md:grid-cols-[14rem_1fr]">
          <aside className="border-b p-4 md:border-b-0 md:border-r">
            <p className="text-sm font-semibold tracking-widest">REACH</p>
            <nav aria-label="Dashboard navigation" className="mt-4 flex flex-wrap gap-4 md:flex-col">
              <Link to="/dashboard">Overview</Link>
              <Link to="/dashboard/profile">My profile</Link>
              {canReadIncidents && <Link to="/dashboard/incidents">Incidents</Link>}
              {canListUsers && <Link to="/dashboard/users">Users</Link>}
            </nav>
          </aside>
          <div>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
            <details>
              <summary className="cursor-pointer">Signed in as {principal.username}</summary>
              <Link to="/dashboard/profile">Account profile</Link>
            </details>
            <div><Button variant="outline" onClick={signOut} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</Button></div>
          </header>
          {logoutError && <p role="alert" className="px-6 pt-4 text-destructive">Could not sign out. Try again.</p>}
          <main className="account-workflows mx-auto grid max-w-5xl gap-6 px-6 py-8">
          <Routes>
          <Route index element={<>
          <h1 className="text-3xl font-semibold tracking-tight">Coordination dashboard</h1>
          <section className="grid gap-3 rounded-xl border bg-card p-6" aria-labelledby="identity-heading">
            <h2 id="identity-heading" className="font-semibold">Signed-in account</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Username</dt><dd>{principal.username}</dd>
              <dt className="text-muted-foreground">Role</dt><dd className="capitalize">{principal.role.replaceAll("_", " ")}</dd>
            </dl>
            <h3 className="text-sm font-medium">Current permissions</h3>
            <ul className="list-inside list-disc text-sm" aria-label="Current permissions">
              {principal.permissions.map((permission) => <li key={permission}>{permissionLabels[permission] ?? permission}</li>)}
            </ul>
          </section>
          </>} />
          <Route path="incidents" element={canReadIncidents ? <IncidentDirectory canSynthetic={canSynthetic} /> : <Navigate to="/dashboard" replace />} />
          <Route path="incidents/synthetic" element={canReadIncidents && canSynthetic ? <SyntheticSOS /> : <Navigate to="/dashboard" replace />} />
          <Route path="incidents/:id" element={canReadIncidents ? <IncidentDetail /> : <Navigate to="/dashboard" replace />} />
          <Route path="profile" element={<ProfilePage onUnauthorized={handleUnauthorized} onPasswordChanged={() => setState({ kind: "signed-out" })} />} />
          <Route path="users" element={canListUsers ? <UsersPage onUnauthorized={handleUnauthorized} onCreate={() => navigate("/dashboard/users/new")} onSelectUser={(id) => navigate(`/dashboard/users/${encodeURIComponent(id)}`)} /> : <Navigate to="/dashboard" replace />} />
          <Route path="users/new" element={canManageUsers ? <CreateUserPage onUnauthorized={handleUnauthorized} onCancel={() => navigate("/dashboard/users")} onCreated={(user) => navigate(`/dashboard/users/${encodeURIComponent(user.id)}`)} /> : <Navigate to="/dashboard" replace />} />
          <Route path="users/:id" element={canListUsers ? <DetailRoute onUnauthorized={handleUnauthorized} /> : <Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </main></div></div>
      )} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}
