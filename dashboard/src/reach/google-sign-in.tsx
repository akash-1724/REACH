import { useEffect, useState, type FormEvent } from "react"
import { useSearchParams } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { alertBannerClass, fieldLabelClass } from "./ui-styles"

const endpoint = "/api/v1/auth/google"

export function useGoogleStatus(path: "availability" | "enrollment") {
  const [status, setStatus] = useState({ available: false, linked: false, approved: false })
  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await fetch(`${endpoint}/${path}`, { signal: controller.signal })
        if (!response.ok) return
        const body = await response.json()
        if (!controller.signal.aborted) {
          setStatus({ available: body.available === true, linked: body.linked === true, approved: body.approved === true })
        }
      } catch {
        // An unavailable optional provider must not block password sign-in.
      }
    })()
    return () => controller.abort()
  }, [path])
  return status
}

export function useGoogleResult() {
  const [params, setParams] = useSearchParams()
  const [result, setResult] = useState(() => params.get("google"))
  useEffect(() => {
    if (!params.has("google")) return
    const next = new URLSearchParams(params)
    next.delete("google")
    setParams(next, { replace: true })
  }, [params, setParams])
  return [result, () => setResult(null)] as const
}

export async function startGoogle(operation: "login" | "enroll", password?: string) {
  const unavailable = "Google sign-in is unavailable. Try again or use your REACH password."
  let response: Response
  try {
    response = await fetch(`${endpoint}/start/${operation}`, {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      ...(password === undefined ? {} : {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      }),
    })
  } catch {
    throw new Error(unavailable)
  }
  if (response.status === 409) throw new Error("Ask an administrator for a current Google linking approval.")
  if (response.status === 401) throw new Error("Check your REACH password and sign-in session.")
  if (!response.ok) throw new Error(unavailable)
  const { url } = await response.json().catch(() => { throw new Error(unavailable) })
  const destination = typeof url === "string" ? URL.parse(url) : null
  if (destination?.origin !== "https://accounts.google.com" || destination.pathname !== "/o/oauth2/v2/auth") {
    throw new Error("The Google sign-in link was invalid. Try again or use your REACH password.")
  }
  window.location.assign(destination.href)
}

export function GoogleEnrollment() {
  const { available, linked, approved } = useGoogleStatus("enrollment")
  const [result, clearResult] = useGoogleResult()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function enroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const password = String(new FormData(form).get("password") ?? "")
    form.reset()
    clearResult()
    if ([...password].length > 128) {
      setError("Your REACH password must be at most 128 characters.")
      return
    }
    setBusy(true)
    setError("")
    try {
      await startGoogle("enroll", password)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Google linking.")
      setBusy(false)
    }
  }

  if (!available && !result) return null
  const failure = result === "failed" ? "Google linking did not finish. Check that you chose the approved Google account and try again." :
    result === "cancelled" ? "Google linking was cancelled. Your REACH password still works." : ""
  return (
    <section aria-labelledby="google-enrollment" className="grid gap-5 border-t border-border p-5 sm:p-6 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-8">
      <div className="space-y-1">
        <h2 id="google-enrollment" className="text-base font-semibold">Google sign-in</h2>
        <p className="text-sm text-muted-foreground">An administrator must approve your Google account before you can link it.</p>
      </div>
      <div className="grid max-w-md gap-4">
        {linked && <p role="status" className="text-sm">Google account linked. You can sign in with Google or your REACH password.</p>}
        {(error || failure) && <p role="alert" className={alertBannerClass}>{error || failure}</p>}
        {available && !linked && !approved && <p className="text-sm text-muted-foreground">No current Google linking approval.</p>}
        {approved && (
          <form onSubmit={enroll} className="grid gap-4" aria-busy={busy}>
            <div className={fieldLabelClass}>
              <label htmlFor="google-reach-password">REACH password</label>
              <Input id="google-reach-password" name="password" type="password" autoComplete="current-password" disabled={busy} required />
            </div>
            <Button type="submit" variant="outline" className="w-fit" disabled={busy}>{busy ? "Opening Google…" : "Link Google account"}</Button>
          </form>
        )}
      </div>
    </section>
  )
}
