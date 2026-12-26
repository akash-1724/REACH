import { useCallback, useEffect, useRef, useState } from "react"
import type { FormEvent, MouseEvent } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

const roles = ["affected_individual", "authorised_caregiver", "rescue_team", "volunteer", "shelter_manager", "disaster_coordinator", "administrator"] as const
type Role = (typeof roles)[number]
const roleLabel = (role: string) => role.split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ")

export interface ManagedUser {
  id: string
  username: string
  display_name: string | null
  role: Role
  active: boolean
  version: number
  created_at: string | null
  updated_at: string | null
}

interface CommonProps { onUnauthorized: (status: number) => void }
export interface UsersPageProps extends CommonProps {
  onCreate: () => void
  onSelectUser: (id: string) => void
}
export interface CreateUserPageProps extends CommonProps {
  onCancel: () => void
  onCreated: (user: ManagedUser) => void
}
export interface UserDetailPageProps extends CommonProps {
  userId: string
  onBack: () => void
}

class RequestError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
async function request<T>(path: string, onUnauthorized: CommonProps["onUnauthorized"], init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/v1/admin/users${path}`, { ...init, credentials: "same-origin", cache: "no-store", headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers } })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new RequestError(0, "Cannot reach the account service. Try again.")
  }
  if (response.status === 401 || response.status === 403) {
    onUnauthorized(response.status)
    throw new RequestError(response.status, "Access to account management is unavailable.")
  }
  if (!response.ok) {
    const message = response.status === 409 ? "The request conflicts with current account data." : response.status === 404 ? "User not found." : response.status === 422 ? "Check the submitted values and try again." : "The account service could not complete the request. Try again."
    throw new RequestError(response.status, message)
  }
  try { return await response.json() as T } catch { throw new RequestError(0, "The account service returned an invalid response.") }
}
const messageOf = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again."
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString() : "Unavailable"
function RoleOptions() { return <>{roles.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</> }

export function UsersPage({ onUnauthorized, onCreate, onSelectUser }: UsersPageProps) {
  const [search, setSearch] = useState("")
  const [role, setRole] = useState("")
  const [active, setActive] = useState("")
  const [sort, setSort] = useState("username")
  const [direction, setDirection] = useState("asc")
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [result, setResult] = useState<{ items: ManagedUser[]; total: number } | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setResult(null); setError("")
    const query = new URLSearchParams({ page: String(page), page_size: "25", sort, direction })
    if (search.trim()) query.set("search", search.trim())
    if (role) query.set("role", role)
    if (active) query.set("active", active)
    request<{ items: ManagedUser[]; total: number }>(`?${query}`, onUnauthorized, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data) })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(messageOf(err)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [search, role, active, sort, direction, page, reload, onUnauthorized])
  function reset() { setSearch(""); setRole(""); setActive(""); setSort("username"); setDirection("asc"); setPage(1) }
  return <section>
    <h1>Users</h1><button type="button" onClick={onCreate}>Create account</button>
    <div>
      <label>Search <input value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></label>
      <label>Role <select value={role} onChange={(e) => { setRole(e.target.value); setPage(1) }}><option value="">All roles</option><RoleOptions /></select></label>
      <label>Status <select value={active} onChange={(e) => { setActive(e.target.value); setPage(1) }}><option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
      <label>Sort by <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1) }}><option value="username">Username</option><option value="display_name">Display name</option><option value="role">Role</option><option value="active">Status</option><option value="created_at">Created</option><option value="updated_at">Modified</option></select></label>
      <label>Order <select value={direction} onChange={(e) => { setDirection(e.target.value); setPage(1) }}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      <button type="button" onClick={reset}>Reset filters</button>
    </div>
    {loading && <p role="status">Loading users…</p>}
    {error && <div role="alert">{error} <button type="button" onClick={() => setReload((n) => n + 1)}>Retry</button></div>}
    {result && (result.items.length === 0 ? <p>No users match these filters.</p> : <table><thead><tr><th>Username</th><th>Display name</th><th>Role</th><th>Status</th><th>Created</th><th>Modified</th></tr></thead><tbody>{result.items.map((user) => <tr key={user.id}><td><button type="button" onClick={() => onSelectUser(user.id)}>{user.username}</button></td><td>{user.display_name || "—"}</td><td>{roleLabel(user.role)}</td><td>{user.active ? "Active" : "Inactive"}</td><td>{dateLabel(user.created_at)}</td><td>{dateLabel(user.updated_at)}</td></tr>)}</tbody></table>)}
    {result && <div><p>Page {page} · {result.total} matching users</p><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button type="button" disabled={page * 25 >= result.total} onClick={() => setPage(page + 1)}>Next</button></div>}
  </section>
}

const passwordSchema = z.string().refine((password) => {
  const length = [...password].length
  return length >= 12 && length <= 128
}, "Password must be between 12 and 128 characters.")
const displayNameSchema = z.string().trim().refine(
  (name) => [...name].length <= 100 && !/[\u0000-\u001f\u007f-\u009f]/u.test(name),
  "Display name must be at most 100 characters and contain no control characters.",
)
const createSchema = z.object({
  username: z.string().max(128).trim().regex(/^[a-zA-Z0-9._-]{3,64}$/, "Use 3 to 64 ASCII letters, digits, periods, underscores or hyphens."),
  display_name: displayNameSchema,
  password: passwordSchema,
  role: z.enum(roles),
})

export function CreateUserPage({ onUnauthorized, onCancel, onCreated }: CreateUserPageProps) {
  const { register, handleSubmit, resetField, formState: { errors, isSubmitting } } = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
    defaultValues: { username: "", display_name: "", password: "", role: "volunteer" },
  })
  const busy = useRef(false)
  const [error, setError] = useState("")
  const submit = handleSubmit(async (data) => {
    if (busy.current) return
    busy.current = true; setError("")
    try {
      const user = await request<ManagedUser>("", onUnauthorized, { method: "POST", body: JSON.stringify(data) })
      onCreated(user)
    } catch (err) { setError(err instanceof RequestError && err.status === 409 ? "That username is already in use." : messageOf(err)) }
    finally { resetField("password"); busy.current = false }
  })
  return <section className="grid gap-4"><h1 className="text-xl font-semibold">Create account</h1><form className="grid max-w-lg gap-4" noValidate onSubmit={submit}>
    <label className="grid gap-1">Username <Input {...register("username")} autoComplete="off" /></label>
    {errors.username && <p role="alert">{errors.username.message}</p>}
    <label className="grid gap-1">Password <Input type="password" {...register("password")} autoComplete="new-password" /></label>
    {errors.password && <p role="alert">{errors.password.message}</p>}
    <label className="grid gap-1">Display name <Input {...register("display_name")} /></label>
    {errors.display_name && <p role="alert">{errors.display_name.message}</p>}
    <label className="grid gap-1">Role <select {...register("role")}><RoleOptions /></select></label>
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-2"><Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Creating…" : "Create account"}</Button><Button type="button" variant="outline" disabled={isSubmitting} onClick={() => { resetField("password"); onCancel() }}>Cancel</Button></div>
  </form></section>
}

type Action = "role" | "status" | "password-reset"
export function UserDetailPage({ userId, onUnauthorized, onBack }: UserDetailPageProps) {
  const [user, setUser] = useState<ManagedUser | null>(null)
  const [displayName, setDisplayName] = useState("")
  const [newRole, setNewRole] = useState<Role>("volunteer")
  const [password, setPassword] = useState("")
  const [action, setAction] = useState<Action | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [conflict, setConflict] = useState(false)
  const [reload, setReload] = useState(0)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const path = `/${encodeURIComponent(userId)}`
  const applyUser = useCallback((data: ManagedUser) => { setUser(data); setDisplayName(data.display_name || ""); setNewRole(data.role) }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setUser(null); setError(""); setSuccess(""); setConflict(false); setAction(null); setPassword("")
    request<ManagedUser>(path, onUnauthorized, { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) applyUser(data) }).catch((err: unknown) => { if (!controller.signal.aborted) setError(messageOf(err)) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [path, onUnauthorized, reload, applyUser])
  async function mutate(suffix: string, method: string, body: object) {
    if (!user || pending || conflict) return
    setPending(true); setError(""); setSuccess("")
    try {
      const updated = await request<ManagedUser>(path + suffix, onUnauthorized, { method, body: JSON.stringify({ ...body, version: user.version }) })
      applyUser(updated); setAction(null); setSuccess("Account updated successfully.")
    } catch (err) {
      if (err instanceof RequestError && err.status === 409) { setConflict(true); setAction(null); setError("The account changed or this action conflicts with an account policy. Reload the current record before trying again.") }
      else setError(messageOf(err))
    } finally { setPassword(""); setPending(false) }
  }
  function openAction(next: Action, event: MouseEvent<HTMLButtonElement>) {
    trigger.current = event.currentTarget
    setError(""); setSuccess(""); setAction(next)
  }
  function cancelAction() {
    if (pending) return
    setAction(null); setError(""); setPassword("")
    if (user) setNewRole(user.role)
  }
  function confirm(event: FormEvent) {
    event.preventDefault()
    if (!user || !action) return
    if (action === "role") void mutate("/role", "PATCH", { role: newRole })
    if (action === "status") void mutate("/status", "PATCH", { active: !user.active })
    if (action === "password-reset") {
      const result = passwordSchema.safeParse(password)
      if (!result.success) { setError(result.error.issues[0].message); return }
      void mutate("/password-reset", "POST", { password: result.data })
    }
  }
  return <section><button type="button" onClick={onBack} disabled={pending}>Back to users</button><h1>User details</h1>
    {loading && <p role="status">Loading user…</p>}
    {error && !action && <div role="alert">{error} {conflict ? <button type="button" disabled={pending} onClick={() => setReload((n) => n + 1)}>Reload current record</button> : !user && <button type="button" onClick={() => setReload((n) => n + 1)}>Retry</button>}</div>}
    {success && <p role="status">{success}</p>}
    {user && <><dl><dt>Username</dt><dd>{user.username}</dd><dt>Role</dt><dd>{roleLabel(user.role)}</dd><dt>Status</dt><dd>{user.active ? "Active" : "Inactive"}</dd><dt>Created</dt><dd>{dateLabel(user.created_at)}</dd><dt>Modified</dt><dd>{dateLabel(user.updated_at)}</dd></dl>
      <form onSubmit={(e) => {
        e.preventDefault()
        const result = displayNameSchema.safeParse(displayName)
        if (!result.success) { setError(result.error.issues[0].message); return }
        void mutate("", "PATCH", { display_name: result.data })
      }}><label>Display name <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label><button type="submit" disabled={pending || conflict}>{pending && !action ? "Saving…" : "Save display name"}</button></form>
      <Button type="button" variant="outline" disabled={pending || conflict} onClick={(event) => openAction("role", event)}>Change role</Button>
      <Button type="button" variant="outline" disabled={pending || conflict} onClick={(event) => openAction("status", event)}>{user.active ? "Deactivate" : "Activate"} account</Button>
      <Button type="button" variant="outline" disabled={pending || conflict} onClick={(event) => openAction("password-reset", event)}>Reset password</Button>
      <Dialog open={Boolean(action)} onOpenChange={(open) => { if (!open) cancelAction() }}>
        <DialogContent showCloseButton={false} onCloseAutoFocus={(event) => {
          event.preventDefault()
          trigger.current?.focus()
        }}>
          <form onSubmit={confirm} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{action === "role" ? "Change role" : action === "status" ? (user.active ? "Deactivate account" : "Activate account") : "Reset password"} for {user.username}</DialogTitle>
              <DialogDescription>Confirm this account change. Existing sessions for this account will be revoked if the change is applied.</DialogDescription>
            </DialogHeader>
            {action === "role" && <label>Role <select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}><RoleOptions /></select></label>}
            {action === "password-reset" && <label>Password <Input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
            {error && <p role="alert">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={cancelAction}>Cancel</Button>
              <Button type="submit" disabled={pending || conflict || (action === "role" && newRole === user.role)}>{pending ? "Applying…" : "Confirm"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>}
  </section>
}
