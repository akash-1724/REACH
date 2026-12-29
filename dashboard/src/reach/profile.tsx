import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { cn } from "cn"
import {
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  RotateCw,
} from "lucide-react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AccountPasswordField } from "./account-form"
import { GoogleEnrollment } from "./google-sign-in"
import { displayNameSchema } from "./account-validation"
import { confirmDiscardAccountChanges, useUnsavedAccountChanges } from "./use-unsaved-account-changes"
import {
  AccountStatusBadge,
  RoleBadge,
  alertBannerClass,
  fieldLabelClass,
  monoMetaClass,
  sectionPanelClass,
  successBannerClass,
} from "./ui-styles"

const profileSchema = z.object({
  username: z.string(), display_name: z.string().nullable(), role: z.string(),
  active: z.boolean(), created_at: z.string().nullable(), updated_at: z.string().nullable(),
  version: z.number().int().positive(),
})
type Profile = z.infer<typeof profileSchema>
type OnUnauthorized = (status: number) => void

async function request(url: string, onUnauthorized: OnUnauthorized, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, credentials: "same-origin", cache: "no-store" })
  if (response.status === 401 || response.status === 403) {
    if (!init.signal?.aborted) onUnauthorized(response.status)
    throw new Error("authorization")
  }
  return response
}

function formatTimestamp(value: string | null): string {
  if (!value) return "Unavailable"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })
}

export function ProfilePage({ onUnauthorized, onPasswordChanged }: {
  onUnauthorized: OnUnauthorized
  onPasswordChanged: () => void
}) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [displayName, setDisplayName] = useState("")
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState("")
  const [passwordKey, setPasswordKey] = useState(0)
  const savingProfile = useRef(false)
  const changingPassword = useRef(false)
  const displayNameDirty = Boolean(profile && displayName !== (profile.display_name ?? ""))
  useUnsavedAccountChanges(displayNameDirty || Boolean(currentPassword || newPassword || confirmPassword))

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void request("/api/v1/account/profile", onUnauthorized, { signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("load")
        const result = profileSchema.parse(await response.json())
        if (signal.aborted) return
        setProfile(result)
        setDisplayName(result.display_name ?? "")
        setConflict(false)
        setNotice("")
      })
      .catch((err: unknown) => {
        if (!signal.aborted && !(err instanceof Error && err.message === "authorization")) setError("Could not load your profile. Try again.")
      })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [onUnauthorized, reload])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile || conflict || loading || savingProfile.current) return
    const result = displayNameSchema.safeParse(displayName)
    if (!result.success) {
      setError(result.error.issues[0].message)
      return
    }
    savingProfile.current = true
    setSaving(true); setError(""); setNotice("")
    try {
      const response = await request("/api/v1/account/profile", onUnauthorized, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: result.data || null, version: profile.version }),
      })
      if (response.status === 409) {
        setConflict(true)
        setError("Your profile changed elsewhere. Reload the profile before saving; your edits will be discarded on reload.")
      } else if (response.status === 422) setError("Please check your display name and try again.")
      else if (!response.ok) setError("Could not save your profile. Try again.")
      else {
        const result = profileSchema.parse(await response.json())
        setProfile(result); setDisplayName(result.display_name ?? ""); setNotice("Profile saved.")
      }
    } catch (err) {
      if (!(err instanceof Error && err.message === "authorization")) setError("Could not save your profile. Try again.")
    } finally { setSaving(false); savingProfile.current = false }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (changingPassword.current) return
    setPasswordError("")
    if ([...currentPassword].length > 128) {
      setPasswordError("Current password must be at most 128 characters."); return
    }
    if (newPassword !== confirmPassword) { setPasswordError("New passwords do not match."); return }
    if ([...newPassword].length < 12 || [...newPassword].length > 128) {
      setPasswordError("New password must be between 12 and 128 characters."); return
    }
    changingPassword.current = true
    setPasswordBusy(true)
    try {
      const response = await request("/api/v1/auth/password", onUnauthorized, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      })
      if (response.status === 204) onPasswordChanged()
      else if (response.status === 400) setPasswordError("Password change rejected. Check your current password and choose a different new password.")
      else if (response.status === 422) setPasswordError("Check your password values and try again.")
      else setPasswordError("Could not change your password. Try again.")
    } catch (err) {
      if (!(err instanceof Error && err.message === "authorization")) setPasswordError("Could not change your password. Try again.")
    } finally {
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("")
      setPasswordKey((key) => key + 1)
      setPasswordBusy(false)
      changingPassword.current = false
    }
  }

  return (
    <section
      aria-labelledby="profile-heading"
      className="mx-auto w-full max-w-4xl space-y-6"
    >
      <header className="space-y-1">
        <h1
          id="profile-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          My profile
        </h1>
        <p className="text-sm text-muted-foreground">
          Review your account details, update your display name, or change your
          password.
        </p>
      </header>

      {loading && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-border bg-muted/60 px-3.5 py-2.5 text-sm text-foreground"
        >
          <LoaderCircle
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin text-primary"
          />
          <span>Loading profile…</span>
        </p>
      )}

      {error && (
        <p
          role="alert"
          className={cn(alertBannerClass, "flex items-start gap-2.5")}
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>{error}</span>
        </p>
      )}

      {notice && (
        <p
          role="status"
          className={cn(successBannerClass, "flex items-start gap-2.5")}
        >
          <CheckCircle2
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>{notice}</span>
        </p>
      )}

      {(!profile || conflict) && !loading && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => {
            if (displayNameDirty && !confirmDiscardAccountChanges()) return
            setLoading(true)
            setError("")
            setReload((value) => value + 1)
          }}>
            <RotateCw aria-hidden="true" data-icon="inline-start" />
            Reload profile
          </Button>
        </div>
      )}

      {profile && (
        <div className={cn(sectionPanelClass, "divide-y divide-border")}>
          <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-8">
            <div className="space-y-1">
              <h2
                id="account-details-heading"
                className="text-base font-semibold text-foreground"
              >
                Account details
              </h2>
              <p className="text-sm text-muted-foreground">
                Read-only identity, role, and lifecycle timestamps.
              </p>
            </div>
            <dl
              aria-labelledby="account-details-heading"
              className="min-w-0 divide-y divide-border/70"
            >
              <div className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:items-center sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Username
                </dt>
                <dd className="min-w-0 font-mono text-sm break-all text-foreground">
                  {profile.username}
                </dd>
              </div>
              <div className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:items-center sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Role
                </dt>
                <dd className="min-w-0">
                  <RoleBadge role={profile.role} />
                </dd>
              </div>
              <div className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:items-center sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Status
                </dt>
                <dd className="min-w-0">
                  <AccountStatusBadge active={profile.active} />
                </dd>
              </div>
              <div className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:items-center sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Created
                </dt>
                <dd className={cn(monoMetaClass, "min-w-0 break-words")}>
                  {formatTimestamp(profile.created_at)}
                </dd>
              </div>
              <div className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:items-center sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Modified
                </dt>
                <dd className={cn(monoMetaClass, "min-w-0 break-words")}>
                  {formatTimestamp(profile.updated_at)}
                </dd>
              </div>
            </dl>
          </div>

          <form
            onSubmit={save}
            className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-8"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">
                Profile details
              </h2>
              <p className="text-sm text-muted-foreground">
                Shown alongside your account in dashboard workflows.
              </p>
            </div>
            <div className="grid w-full max-w-md min-w-0 gap-4">
              <div className="grid gap-1.5">
                <label
                  htmlFor="profile-display-name"
                  className={fieldLabelClass}
                >
                  Display name
                </label>
                <Input
                  id="profile-display-name"
                  disabled={saving || loading}
                  value={displayName}
                  onChange={event => setDisplayName(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={saving || loading || conflict} type="submit">
                  {saving && (
                    <LoaderCircle
                      aria-hidden="true"
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  )}
                  {saving ? "Saving…" : "Save profile"}
                </Button>
              </div>
            </div>
          </form>

          <form
            onSubmit={changePassword}
            className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-8"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">
                Change password
              </h2>
              <p className="text-sm text-muted-foreground">
                Update the password used to sign in to this account.
              </p>
            </div>
            <div className="grid w-full max-w-md min-w-0 gap-4">
              {passwordError && (
                <p
                  role="alert"
                  className={cn(alertBannerClass, "flex items-start gap-2.5")}
                >
                  <CircleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>{passwordError}</span>
                </p>
              )}
              <AccountPasswordField
                id="current-password"
                label="Current password"
                autoComplete="current-password"
                visibilityReset={passwordKey}
                disabled={passwordBusy}
                required
                value={currentPassword}
                onChange={event => setCurrentPassword(event.target.value)}
              />
              <AccountPasswordField
                id="new-password"
                label="New password"
                autoComplete="new-password"
                visibilityReset={passwordKey}
                disabled={passwordBusy}
                aria-describedby="profile-password-help"
                required
                value={newPassword}
                onChange={event => setNewPassword(event.target.value)}
              />
              <AccountPasswordField
                id="confirm-password"
                label="Confirm new password"
                autoComplete="new-password"
                visibilityReset={passwordKey}
                disabled={passwordBusy}
                required
                value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)}
              />
              <p
                id="profile-password-help"
                className="text-xs leading-relaxed text-muted-foreground"
              >
                Use 12 to 128 characters. You will need to sign in again.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={passwordBusy}>
                  {passwordBusy && (
                    <LoaderCircle
                      aria-hidden="true"
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  )}
                  {passwordBusy ? "Changing password…" : "Change password"}
                </Button>
              </div>
            </div>
          </form>
          <GoogleEnrollment />
        </div>
      )}
    </section>
  )
}
