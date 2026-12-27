import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { z } from "zod"

const profileSchema = z.object({
  username: z.string(), display_name: z.string().nullable(), role: z.string(),
  active: z.boolean(), created_at: z.string().nullable(), updated_at: z.string().nullable(),
  version: z.number().int().positive(),
})
type Profile = z.infer<typeof profileSchema>

export function ProfilePage({ onUnauthorized, onPasswordChanged }: {
  onUnauthorized: (status: number) => void
  onPasswordChanged: () => void
}) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [displayName, setDisplayName] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState("")

  async function request(url: string, init: RequestInit = {}) {
    const response = await fetch(url, { ...init, credentials: "same-origin", cache: "no-store" })
    if (response.status === 401 || response.status === 403) {
      onUnauthorized(response.status)
      throw new Error("authorization")
    }
    return response
  }

  async function load(signal?: AbortSignal) {
    setLoading(true)
    setError("")
    try {
      const response = await request("/api/v1/account/profile", { signal })
      if (!response.ok) throw new Error("load")
      const result = profileSchema.parse(await response.json())
      if (signal?.aborted) return
      setProfile(result)
      setDisplayName(result.display_name ?? "")
      setConflict(false)
      setNotice("")
    } catch (err) {
      if (!signal?.aborted && !(err instanceof Error && err.message === "authorization")) setError("Could not load your profile. Try again.")
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
    // Load once; subsequent reloads are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile || conflict || saving) return
    const value = displayName.trim()
    if ([...value].length > 100 || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) {
      setError("Display name must be at most 100 characters and contain no control characters.")
      return
    }
    setSaving(true); setError(""); setNotice("")
    try {
      const response = await request("/api/v1/account/profile", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: value || null, version: profile.version }),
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
    } finally { setSaving(false) }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (passwordBusy) return
    setPasswordError("")
    if ([...currentPassword].length > 128) {
      setPasswordError("Current password must be at most 128 characters."); return
    }
    if (newPassword !== confirmPassword) { setPasswordError("New passwords do not match."); return }
    if ([...newPassword].length < 12 || [...newPassword].length > 128) {
      setPasswordError("New password must be between 12 and 128 characters."); return
    }
    setPasswordBusy(true)
    try {
      const response = await request("/api/v1/auth/password", {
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
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setPasswordBusy(false)
    }
  }

  return <section aria-labelledby="profile-heading">
    <h1 id="profile-heading">My profile</h1>
    {loading && <p role="status">Loading profile…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {(!profile || conflict) && !loading && <button type="button" onClick={() => void load()}>Reload profile</button>}
    {profile && <>
      <dl>
        <dt>Username</dt><dd>{profile.username}</dd>
        <dt>Role</dt><dd>{profile.role}</dd>
        <dt>Status</dt><dd>{profile.active ? "Active" : "Inactive"}</dd>
        <dt>Created</dt><dd>{profile.created_at ?? "Unavailable"}</dd>
        <dt>Last modified</dt><dd>{profile.updated_at ?? "Unavailable"}</dd>
      </dl>
      <form onSubmit={save}>
        <label htmlFor="profile-display-name">Display name</label>
        <input id="profile-display-name" value={displayName} onChange={event => setDisplayName(event.target.value)} />
        <button disabled={saving || loading || conflict} type="submit">{saving ? "Saving…" : "Save profile"}</button>
      </form>
      <form onSubmit={changePassword}>
        <h2>Change password</h2>
        {passwordError && <p role="alert">{passwordError}</p>}
        <label htmlFor="current-password">Current password</label>
        <input id="current-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} />
        <label htmlFor="new-password">New password</label>
        <input id="new-password" type="password" autoComplete="new-password" required value={newPassword} onChange={event => setNewPassword(event.target.value)} />
        <label htmlFor="confirm-password">Confirm new password</label>
        <input id="confirm-password" type="password" autoComplete="new-password" required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} />
        <p>Use 12 to 128 characters. You will need to sign in again.</p>
        <button type="submit" disabled={passwordBusy}>{passwordBusy ? "Changing password…" : "Change password"}</button>
      </form>
    </>}
  </section>
}
