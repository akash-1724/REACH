import { useCallback, useContext, useEffect, useId, useRef, useState } from "react"
import type { FormEvent, MouseEvent } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { cn } from "cn"
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  KeyRoundIcon,
  LoaderCircleIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  UserCheckIcon,
  UserCogIcon,
  UserMinusIcon,
} from "lucide-react"
import { useForm } from "react-hook-form"
import { useSearchParams } from "react-router-dom"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AccountPasswordField } from "./account-form"
import { displayNameSchema } from "./account-validation"
import { UsersDirectoryContext } from "./users-directory-context"
import { confirmDiscardAccountChanges, useUnsavedAccountChanges } from "./use-unsaved-account-changes"
import {
  AccountStatusBadge,
  RoleBadge,
  alertBannerClass,
  fieldLabelClass,
  monoMetaClass,
  nativeSelectClass,
  sectionPanelClass,
  successBannerClass,
} from "./ui-styles"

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
  canManage?: boolean
  onCreate: () => void
  onSelectUser: (id: string) => void
}
export interface CreateUserPageProps extends CommonProps {
  onCancel: () => void
  onCreated: (user: ManagedUser) => void
}
export interface UserDetailPageProps extends CommonProps {
  canManage?: boolean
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
    if (!init.signal?.aborted) onUnauthorized(response.status)
    throw new RequestError(response.status, "Access to account management is unavailable.")
  }
  if (!response.ok) {
    const message = response.status === 409 ? "The request conflicts with current account data." : response.status === 404 ? "User not found." : response.status === 422 ? "Check the submitted values and try again." : "The account service could not complete the request. Try again."
    throw new RequestError(response.status, message)
  }
  try { return await response.json() as T } catch { throw new RequestError(0, "The account service returned an invalid response.") }
}
const messageOf = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again."
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }) : "Unavailable"
function RoleOptions() { return <>{roles.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</> }

const sorts = ["username", "display_name", "role", "active", "created_at", "updated_at"] as const
type DirectoryResult = { items: ManagedUser[]; total: number }
type DirectoryResponse = { key: string } & ({ result: DirectoryResult; error?: never } | { error: string; result?: never })
const accountSummaries = [
  { label: "Total accounts", query: "page_size=1" },
  { label: "Active accounts", query: "page_size=1&active=true" },
  { label: "Inactive accounts", query: "page_size=1&active=false" },
]

export function UsersPage({ onUnauthorized, onCreate, onSelectUser, canManage = true }: UsersPageProps) {
  const searchId = useId()
  const directory = useContext(UsersDirectoryContext)
  const [localSearch, setLocalSearch] = useState("")
  const search = directory?.search ?? localSearch
  const setSearch = directory?.setSearch ?? setLocalSearch
  const [params, setParams] = useSearchParams()
  const role = roles.find((value) => params.get("role") === value) ?? ""
  const active = ["true", "false"].find((value) => params.get("active") === value) ?? ""
  const sort = sorts.find((value) => params.get("sort") === value) ?? "username"
  const direction = params.get("direction") === "desc" ? "desc" : "asc"
  const requestedPage = Number(params.get("page"))
  const page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1_000_000 ? requestedPage : 1
  const [reload, setReload] = useState(0)
  const [response, setResponse] = useState<DirectoryResponse | null>(null)
  const [summaryReload, setSummaryReload] = useState(0)
  const [totals, setTotals] = useState<(number | null)[] | null>(null)
  const query = new URLSearchParams({ page: String(page), page_size: "25", sort, direction })
  if (search.trim()) query.set("search", search.trim())
  if (role) query.set("role", role)
  if (active) query.set("active", active)
  const queryString = query.toString()
  const queryKey = `${reload}:${queryString}`
  const currentResponse = response?.key === queryKey ? response : null
  const result = currentResponse?.result
  const error = currentResponse?.error
  const loading = !currentResponse
  useEffect(() => {
    const controller = new AbortController()
    request<DirectoryResult>(`?${queryString}`, onUnauthorized, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        if (!Array.isArray(data?.items) || !Number.isSafeInteger(data.total) || data.total < 0) {
          throw new RequestError(0, "The account service returned an invalid response.")
        }
        setResponse({ key: queryKey, result: data })
      })
      .catch((err: unknown) => { if (!controller.signal.aborted) setResponse({ key: queryKey, error: messageOf(err) }) })
    return () => controller.abort()
  }, [queryString, queryKey, onUnauthorized])
  useEffect(() => {
    const controller = new AbortController()
    const reportUnauthorized = (status: number) => {
      if (!controller.signal.aborted) {
        controller.abort()
        onUnauthorized(status)
      }
    }
    void Promise.all(accountSummaries.map(async ({ query }) => {
      try {
        const { total } = await request<DirectoryResult>(`?${query}`, reportUnauthorized, { signal: controller.signal })
        return Number.isSafeInteger(total) && total >= 0 ? total : null
      } catch { return null }
    })).then((data) => { if (!controller.signal.aborted) setTotals(data) })
    return () => controller.abort()
  }, [summaryReload, onUnauthorized])

  function updateControls(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (next.toString() !== params.toString()) setParams(next, { replace: true })
  }
  function reset() {
    setSearch("")
    updateControls({ role: "", active: "", sort: "", direction: "", page: "" })
  }
  return <section className="grid gap-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Users</h1>
        <p className="text-sm text-muted-foreground">Browse operator accounts, assigned roles, and access status.</p>
      </div>
      {canManage && <Button type="button" onClick={onCreate}>
        <PlusIcon data-icon="inline-start" aria-hidden="true" />
        Create account
      </Button>}
    </header>
    <div className="grid gap-3">
      <dl className="grid gap-3 sm:grid-cols-3">
        {accountSummaries.map(({ label }, index) => (
          <div key={label} className={cn(sectionPanelClass, "grid gap-1 px-5 py-4")}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className={totals?.[index] == null ? "text-sm text-muted-foreground" : "text-3xl font-bold tabular-nums"}>
              {totals === null ? "Checking…" : totals[index] ?? "Unavailable"}
            </dd>
          </div>
        ))}
      </dl>
      {totals?.some((total) => total === null) && (
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => {
          setTotals(null)
          setSummaryReload((value) => value + 1)
        }}>
          <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
          Retry account totals
        </Button>
      )}
    </div>
    <div className={cn(sectionPanelClass, "overflow-hidden")}>
      <div className="grid gap-3 border-b border-border bg-muted/25 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(13rem,1.35fr)_repeat(4,minmax(0,1fr))_auto] xl:items-end">
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={searchId} className={fieldLabelClass}>Search</label>
          <div className="relative flex items-center">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
            <Input
              id={searchId}
              value={search}
              maxLength={100}
              placeholder="Search users"
              className="bg-card pl-8"
              onChange={(e) => { setSearch(e.target.value); updateControls({ page: "" }) }}
            />
          </div>
        </div>
        <label className={cn(fieldLabelClass, "min-w-0")}>
          <span>Role</span>
          <select className={nativeSelectClass} value={role} onChange={(e) => updateControls({ role: e.target.value, page: "" })}>
            <option value="">All roles</option>
            <RoleOptions />
          </select>
        </label>
        <label className={cn(fieldLabelClass, "min-w-0")}>
          <span>Status</span>
          <select className={nativeSelectClass} value={active} onChange={(e) => updateControls({ active: e.target.value, page: "" })}>
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </label>
        <label className={cn(fieldLabelClass, "min-w-0")}>
          <span>Sort by</span>
          <select className={nativeSelectClass} value={sort} onChange={(e) => updateControls({ sort: e.target.value, page: "" })}>
            <option value="username">Username</option>
            <option value="display_name">Display name</option>
            <option value="role">Role</option>
            <option value="active">Status</option>
            <option value="created_at">Created</option>
            <option value="updated_at">Modified</option>
          </select>
        </label>
        <label className={cn(fieldLabelClass, "min-w-0")}>
          <span>Order</span>
          <select className={nativeSelectClass} value={direction} onChange={(e) => updateControls({ direction: e.target.value, page: "" })}>
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
        <Button type="button" variant="outline" className="w-full self-end xl:w-auto" onClick={reset}>
          <RotateCcwIcon data-icon="inline-start" aria-hidden="true" />
          Reset filters
        </Button>
      </div>
      {loading && (
        <div className="flex items-center gap-2.5 px-4 py-10 text-sm text-muted-foreground">
          <LoaderCircleIcon aria-hidden="true" className="size-4 shrink-0 animate-spin text-primary" />
          <p role="status">Loading users…</p>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className={cn(alertBannerClass, "flex flex-wrap items-center justify-between gap-3 rounded-none border-x-0 border-t-0 px-4 py-3")}
        >
          <span className="flex items-start gap-2 font-medium">
            <AlertCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => setReload((n) => n + 1)}>
            <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}
      {result && (result.items.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <p className="text-sm font-medium text-foreground">{result.total === 0 ? "No users match these filters." : "No users on this page."}</p>
          <p className="mt-1 text-xs text-muted-foreground">{result.total === 0 ? "Adjust the search query or reset filters to see more accounts." : "Go back a page or reset filters to see matching accounts."}</p>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/35 hover:bg-muted/35">
              <TableHead className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase first:pl-4 last:pr-4">Username</TableHead>
              <TableHead className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase first:pl-4 last:pr-4">Display name</TableHead>
              <TableHead className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase first:pl-4 last:pr-4">Role</TableHead>
              <TableHead className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase first:pl-4 last:pr-4">Status</TableHead>
              <TableHead className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase first:pl-4 last:pr-4">Created</TableHead>
              <TableHead className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase first:pl-4 last:pr-4">Modified</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.items.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="px-3 py-3 first:pl-4 last:pr-4">
                  <button
                    type="button"
                    onClick={() => onSelectUser(user.id)}
                    className="cursor-pointer rounded-sm text-left font-medium text-primary underline-offset-4 transition-colors outline-none hover:text-primary/80 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {user.username}
                  </button>
                </TableCell>
                <TableCell className="px-3 py-3 text-foreground first:pl-4 last:pr-4">
                  {user.display_name || <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="px-3 py-3 first:pl-4 last:pr-4">
                  <RoleBadge role={user.role} />
                </TableCell>
                <TableCell className="px-3 py-3 first:pl-4 last:pr-4">
                  <AccountStatusBadge active={user.active} />
                </TableCell>
                <TableCell className={cn("px-3 py-3 first:pl-4 last:pr-4", monoMetaClass)}>{dateLabel(user.created_at)}</TableCell>
                <TableCell className={cn("px-3 py-3 first:pl-4 last:pr-4", monoMetaClass)}>{dateLabel(user.updated_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ))}
      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-4 py-3">
          <p className={monoMetaClass}>Page {page} · {result.total} matching users</p>
          <div className="flex items-center gap-2">
             <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => updateControls({ page: String(page - 1) })}>
              <ChevronLeftIcon data-icon="inline-start" aria-hidden="true" />
              Previous
            </Button>
             <Button type="button" variant="outline" size="sm" disabled={page >= 1_000_000 || page * 25 >= result.total} onClick={() => updateControls({ page: String(page + 1) })}>
              Next
              <ChevronRightIcon data-icon="inline-end" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  </section>
}

const passwordSchema = z.string().refine((password) => {
  const length = [...password].length
  return length >= 12 && length <= 128
}, "Password must be between 12 and 128 characters.")
const createSchema = z.object({
  username: z.string().max(128).trim().regex(/^[a-zA-Z0-9._-]{3,64}$/, "Use 3 to 64 ASCII letters, digits, periods, underscores or hyphens."),
  display_name: displayNameSchema,
  password: passwordSchema,
  role: z.enum(roles),
})

export function CreateUserPage({ onUnauthorized, onCancel, onCreated }: CreateUserPageProps) {
  const { register, handleSubmit, reset, resetField, formState: { errors, isSubmitting, isDirty } } = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
    defaultValues: { username: "", display_name: "", password: "", role: "volunteer" },
  })
  const busy = useRef(false)
  const [error, setError] = useState("")
  const [passwordKey, setPasswordKey] = useState(0)
  useUnsavedAccountChanges(isDirty)
  const submit = (event: FormEvent<HTMLFormElement>) => void handleSubmit(async (data) => {
    if (busy.current) return
    busy.current = true; setError("")
    try {
      const user = await request<ManagedUser>("", onUnauthorized, { method: "POST", body: JSON.stringify(data) })
      reset()
      onCreated(user)
    } catch (err) { setError(err instanceof RequestError && err.status === 409 ? "That username is already in use." : messageOf(err)) }
    finally { resetField("password"); setPasswordKey((key) => key + 1); busy.current = false }
  })(event)
  return <section className="grid max-w-2xl gap-5">
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Create account</h1>
      <p className="text-sm text-muted-foreground">Provision a new REACH account with an initial password and role.</p>
    </header>
    <form className={cn(sectionPanelClass, "overflow-hidden")} noValidate onSubmit={submit}>
      <div className="grid gap-5 p-5 sm:p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="grid min-w-0 content-start gap-1.5">
            <label className={fieldLabelClass}>
              <span>Username</span>
              <Input {...register("username")} autoComplete="off" aria-invalid={Boolean(errors.username)} />
            </label>
            {errors.username ? (
              <p role="alert" className="text-xs font-medium text-destructive">{errors.username.message}</p>
            ) : (
              <p className="text-xs text-muted-foreground">3 to 64 ASCII letters, digits, periods, underscores, or hyphens.</p>
            )}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <label className={fieldLabelClass}>
              <span>Display name</span>
              <Input {...register("display_name")} aria-invalid={Boolean(errors.display_name)} />
            </label>
            {errors.display_name && (
              <p role="alert" className="text-xs font-medium text-destructive">{errors.display_name.message}</p>
            )}
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="grid min-w-0 content-start gap-1.5">
            <AccountPasswordField visibilityReset={passwordKey} label="Password" {...register("password")} autoComplete="new-password" aria-invalid={Boolean(errors.password)} />
            {errors.password ? (
              <p role="alert" className="text-xs font-medium text-destructive">{errors.password.message}</p>
            ) : (
              <p className="text-xs text-muted-foreground">Use 12 to 128 characters.</p>
            )}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <label className={fieldLabelClass}>
              <span>Role</span>
              <select className={nativeSelectClass} {...register("role")}>
                <RoleOptions />
              </select>
            </label>
          </div>
        </div>
        {error && (
          <div
            role="alert"
            className={cn(alertBannerClass, "flex items-start gap-2")}
          >
            <AlertCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/25 px-5 py-3.5 sm:px-6">
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => {
          if (!isDirty || confirmDiscardAccountChanges()) { reset(); onCancel() }
        }}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <LoaderCircleIcon data-icon="inline-start" aria-hidden="true" className="animate-spin" />}
          {isSubmitting ? "Creating…" : "Create account"}
        </Button>
      </div>
    </form>
  </section>
}

type Action = "role" | "status" | "password-reset"
export function UserDetailPage(props: UserDetailPageProps) {
  return <UserDetailRecord key={props.userId} {...props} />
}

function UserDetailRecord({ userId, onUnauthorized, onBack, canManage = true }: UserDetailPageProps) {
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
  const [passwordKey, setPasswordKey] = useState(0)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const submitting = useRef(false)
  const dirty = Boolean(canManage && user && (displayName !== (user.display_name ?? "") || newRole !== user.role || password))
  useUnsavedAccountChanges(dirty)
  const path = `/${encodeURIComponent(userId)}`
  const applyUser = useCallback((data: ManagedUser) => { setUser(data); setDisplayName(data.display_name || ""); setNewRole(data.role) }, [])
  useEffect(() => {
    const controller = new AbortController()
    request<ManagedUser>(path, onUnauthorized, { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) applyUser(data) }).catch((err: unknown) => { if (!controller.signal.aborted) setError(messageOf(err)) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [path, onUnauthorized, reload, applyUser])
  function reloadRecord() {
    if (dirty && !confirmDiscardAccountChanges()) return
    setLoading(true); setUser(null); setError(""); setSuccess(""); setConflict(false); setAction(null); setPassword("")
    setReload((value) => value + 1)
  }
  async function mutate(suffix: string, method: string, body: object) {
    if (!canManage || !user || submitting.current || conflict) return
    submitting.current = true
    setPending(true); setError(""); setSuccess("")
    try {
      const updated = await request<ManagedUser>(path + suffix, onUnauthorized, { method, body: JSON.stringify({ ...body, version: user.version }) })
      setUser(updated); setNewRole(updated.role); setAction(null); setSuccess("Account updated successfully.")
      if (!suffix || displayName === (user.display_name ?? "")) setDisplayName(updated.display_name ?? "")
    } catch (err) {
      if (err instanceof RequestError && err.status === 409) { setConflict(true); setAction(null); setError("The account changed or this action conflicts with an account policy. Reload the current record before trying again.") }
      else setError(messageOf(err))
    } finally {
      setPassword(""); setPasswordKey((key) => key + 1); setPending(false)
      submitting.current = false
    }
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
  return <section className="grid max-w-3xl gap-5">
    <div className="grid gap-2">
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={() => {
          if (!dirty || confirmDiscardAccountChanges()) onBack()
        }} disabled={pending} className="-ml-2 text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon data-icon="inline-start" aria-hidden="true" />
          Back to users
        </Button>
      </div>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">User details</h1>
        {user && <p className={monoMetaClass}>Version {user.version}</p>}
      </header>
    </div>
    {loading && (
      <div className={cn(sectionPanelClass, "flex items-center gap-2.5 p-5 text-sm text-muted-foreground")}>
        <LoaderCircleIcon aria-hidden="true" className="size-4 shrink-0 animate-spin text-primary" />
        <p role="status">Loading user…</p>
      </div>
    )}
    {error && !action && (
      <div
        role="alert"
        className={cn(alertBannerClass, "flex flex-wrap items-center justify-between gap-3")}
      >
        <span className="flex items-start gap-2 font-medium">
          <AlertCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </span>
        {conflict ? (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={reloadRecord}>
            <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
            Reload current record
          </Button>
        ) : !user && (
          <Button type="button" variant="outline" size="sm" onClick={reloadRecord}>
            <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
            Retry
          </Button>
        )}
      </div>
    )}
    {success && (
      <div className={cn(successBannerClass, "flex items-center gap-2 font-medium")}>
        <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0" />
        <p role="status">{success}</p>
      </div>
    )}
    {user && <>
      <div className={cn(sectionPanelClass, "divide-y divide-border overflow-hidden")}>
        <div className="p-5 sm:p-6">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Account record</h2>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Username</dt>
              <dd className="mt-1 font-medium break-all text-foreground">{user.username}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Role</dt>
              <dd className="mt-1"><RoleBadge role={user.role} /></dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Status</dt>
              <dd className="mt-1"><AccountStatusBadge active={user.active} /></dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Created</dt>
              <dd className={cn("mt-1", monoMetaClass)}>{dateLabel(user.created_at)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Modified</dt>
              <dd className={cn("mt-1", monoMetaClass)}>{dateLabel(user.updated_at)}</dd>
            </div>
            {!canManage && <div>
              <dt className="text-xs font-medium text-muted-foreground">Display name</dt>
              <dd className="mt-1 break-words">{user.display_name || "—"}</dd>
            </div>}
          </dl>
        </div>
        {canManage && <><form
          className="grid gap-3 p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault()
            const result = displayNameSchema.safeParse(displayName)
            if (!result.success) { setError(result.error.issues[0].message); return }
            void mutate("", "PATCH", { display_name: result.data })
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className={cn(fieldLabelClass, "min-w-0 flex-1")}>
              <span>Display name</span>
              <Input disabled={pending} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </label>
            <Button type="submit" disabled={pending || conflict}>
              {pending && !action && <LoaderCircleIcon data-icon="inline-start" aria-hidden="true" className="animate-spin" />}
              {pending && !action ? "Saving…" : "Save display name"}
            </Button>
          </div>
        </form>
        <div className="grid gap-3 bg-muted/20 p-5 sm:p-6">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Account actions</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Role, status, and password changes require confirmation and revoke active sessions.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={pending || conflict} onClick={(event) => openAction("role", event)}>
              <UserCogIcon data-icon="inline-start" aria-hidden="true" />
              Change role
            </Button>
            <Button type="button" variant={user.active ? "destructive" : "outline"} disabled={pending || conflict} onClick={(event) => openAction("status", event)}>
              {user.active ? <UserMinusIcon data-icon="inline-start" aria-hidden="true" /> : <UserCheckIcon data-icon="inline-start" aria-hidden="true" />}
              {user.active ? "Deactivate" : "Activate"} account
            </Button>
            <Button type="button" variant="outline" disabled={pending || conflict} onClick={(event) => openAction("password-reset", event)}>
              <KeyRoundIcon data-icon="inline-start" aria-hidden="true" />
              Reset password
            </Button>
          </div>
        </div></>}
      </div>
      <Dialog open={canManage && Boolean(action)} onOpenChange={(open) => { if (!open) cancelAction() }}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-md"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            trigger.current?.focus()
          }}
        >
          <form onSubmit={confirm} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{action === "role" ? "Change role" : action === "status" ? (user.active ? "Deactivate account" : "Activate account") : "Reset password"} for {user.username}</DialogTitle>
              <DialogDescription>Confirm this account change. Existing sessions for this account will be revoked if the change is applied.</DialogDescription>
            </DialogHeader>
            {action === "role" && (
              <label className={fieldLabelClass}>
                <span>Role</span>
                <select disabled={pending} className={nativeSelectClass} value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
                  <RoleOptions />
                </select>
              </label>
            )}
            {action === "password-reset" && (
              <div className="grid gap-1.5">
                <AccountPasswordField visibilityReset={passwordKey} label="Password" autoComplete="new-password" disabled={pending} required value={password} onChange={(e) => setPassword(e.target.value)} />
                <p className="text-xs text-muted-foreground">Use 12 to 128 characters.</p>
              </div>
            )}
            {error && (
              <div
                role="alert"
                className={cn(alertBannerClass, "flex items-start gap-2 px-3 py-2 text-xs font-medium")}
              >
                <AlertCircleIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={cancelAction}>Cancel</Button>
              <Button
                type="submit"
                variant={action === "status" && user.active ? "destructive" : "default"}
                disabled={pending || conflict || (action === "role" && newRole === user.role)}
              >
                {pending && <LoaderCircleIcon data-icon="inline-start" aria-hidden="true" className="animate-spin" />}
                {pending ? "Applying…" : "Confirm"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>}
  </section>
}
