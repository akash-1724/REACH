import { useRef, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  History,
  LoaderCircle,
} from "lucide-react"
import { Brand, RescueScene } from "./public-entry"
import { startGoogle, useGoogleStatus, useGoogleResult } from "./google-sign-in"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  alertBannerClass,
  fieldLabelClass,
  sectionPanelClass,
} from "./ui-styles"

const MAX_PASSWORD_LENGTH = 128

const loginSchema = z.object({
  username: z.string().max(128).trim().min(1, "Enter your username."),
  // Match Python's code-point count rather than JavaScript's UTF-16 length.
  password: z.string().min(1, "Enter your password.").refine(
    (password) => [...password].length <= MAX_PASSWORD_LENGTH,
    `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
  ),
})

type Credentials = z.infer<typeof loginSchema>

export function SignIn({
  onSubmit,
  serviceError = "",
  retry,
}: {
  onSubmit: (credentials: Credentials) => Promise<void>
  serviceError?: string
  retry?: () => void
}) {
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [googlePending, setGooglePending] = useState(false)
  const { available: googleAvailable } = useGoogleStatus("availability")
  const [googleResult, clearGoogleResult] = useGoogleResult()
  const inFlight = useRef(false)
  const { register, handleSubmit, resetField, formState: { errors } } = useForm<Credentials>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  })

  async function submit(credentials: Credentials) {
    if (inFlight.current || serviceError) return
    inFlight.current = true
    setPending(true)
    setError("")
    clearGoogleResult()
    try {
      await onSubmit(credentials)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Try again.")
    } finally {
      resetField("password")
      inFlight.current = false
      setPending(false)
    }
  }

  async function googleSignIn() {
    if (inFlight.current || serviceError) return
    inFlight.current = true
    setGooglePending(true)
    setError("")
    clearGoogleResult()
    try {
      await startGoogle("login")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Google sign-in.")
      inFlight.current = false
      setGooglePending(false)
    }
  }

  const googleMessage = googleResult === "failed" ? "Google sign-in did not finish. Try again or use your REACH password." :
    googleResult === "cancelled" ? "Google sign-in was cancelled. You can sign in with your REACH password." : ""

  return (
    <main className="grid min-h-svh grid-rows-[auto_1fr] bg-background text-foreground lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1fr)] lg:grid-rows-none">
      <aside className="flex flex-col justify-between border-b border-sidebar-border bg-sidebar px-6 py-4 text-sidebar-foreground sm:px-10 lg:border-r lg:border-b-0 lg:p-12">
        <a href="/" aria-label="REACH home" className="w-fit"><Brand /></a>

        <div className="hidden max-w-lg space-y-3 py-8 lg:block">
          <div className="mb-7 overflow-hidden rounded-xl"><RescueScene /></div>
          <p className="text-2xl font-semibold tracking-tight">Emergency response coordination</p>
          <p className="text-sm leading-relaxed text-sidebar-foreground/75">
            Review SOS reports and follow incidents with your response team.
          </p>
        </div>

      </aside>

      <section
        className="flex items-center justify-center px-5 py-10 sm:px-10 lg:p-12"
        aria-labelledby="sign-in-heading"
      >
        <div className={`${sectionPanelClass} w-full max-w-[26rem] p-6 sm:p-8`}>
          <div className="space-y-1.5">
            <h1
              id="sign-in-heading"
              className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              Sign in
            </h1>
            <p className="text-sm text-muted-foreground">Use your assigned test account and synthetic data only. This site cannot dispatch help.</p>
          </div>

          <form className="mt-6 grid gap-4" onSubmit={event => handleSubmit(submit)(event)} noValidate aria-busy={pending}>
            <div className={fieldLabelClass}>
              <label htmlFor="reach-username">Username</label>
              <Input
                id="reach-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={128}
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? "reach-username-error" : undefined}
                {...register("username")}
                className="h-10 bg-background/40 dark:bg-input/30"
              />
              {errors.username && (
                <p id="reach-username-error" role="alert" className="text-sm font-normal text-destructive">
                  {errors.username.message}
                </p>
              )}
            </div>

            <div className={fieldLabelClass}>
              <label htmlFor="reach-password">Password</label>
              <div className="relative">
                <Input
                  id="reach-password"
                  type={visible ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "reach-password-error" : undefined}
                  {...register("password")}
                  className="h-10 bg-background/40 pr-11 dark:bg-input/30"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-1 right-1 text-muted-foreground hover:text-foreground"
                  aria-label={visible ? "Hide password" : "Show password"}
                  aria-controls="reach-password"
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? (
                    <EyeOff aria-hidden="true" />
                  ) : (
                    <Eye aria-hidden="true" />
                  )}
                </Button>
              </div>
              {errors.password && (
                <p id="reach-password-error" role="alert" className="text-sm font-normal text-destructive">
                  {errors.password.message}
                </p>
              )}
            </div>

            {(error || serviceError || googleMessage) && (
              <div
                role="alert"
                className={`${alertBannerClass} grid gap-2.5`}
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{serviceError || error || googleMessage}</span>
                </div>
                {serviceError && retry && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-fit"
                    onClick={retry}
                  >
                    <History aria-hidden="true" />
                    Try again
                  </Button>
                )}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              className="mt-2 h-10 w-full"
              disabled={pending || googlePending || Boolean(serviceError)}
            >
              {pending ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />{" "}
                  Signing in
                </>
              ) : (
                <>
                  Sign in <ArrowRight aria-hidden="true" />
                </>
              )}
            </Button>
          </form>
          {googleAvailable && (
            <Button type="button" variant="outline" size="lg" className="mt-3 h-10 w-full"
              disabled={pending || googlePending || Boolean(serviceError)} onClick={() => void googleSignIn()}>
              {googlePending ? "Opening Google…" : "Continue with Google"}
            </Button>
          )}
        </div>
      </section>
    </main>
  )
}
