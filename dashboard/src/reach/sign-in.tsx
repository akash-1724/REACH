import { useRef, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import {
  ArrowRight,
  Eye,
  EyeOff,
  History,
  LoaderCircle,
  Waves,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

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
  const inFlight = useRef(false)
  const { register, handleSubmit, resetField, formState: { errors } } = useForm<Credentials>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  })

  const submit = handleSubmit(async (credentials) => {
    if (inFlight.current || serviceError) return
    inFlight.current = true
    setPending(true)
    setError("")
    try {
      await onSubmit(credentials)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Try again.")
    } finally {
      resetField("password")
      inFlight.current = false
      setPending(false)
    }
  })

  return (
    <main className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,.9fr)_minmax(0,1fr)]">
      <aside className="relative flex flex-col justify-between overflow-hidden bg-[#102b3b] px-7 py-7 text-white sm:px-12 lg:p-14">
        <div
          className="pointer-events-none absolute -right-32 -bottom-64 hidden size-[40rem] rounded-full border border-teal-300/14 shadow-[0_0_0_40px_#69d7c50c,0_0_0_88px_#69d7c507] lg:block"
          aria-hidden="true"
        />
        <div className="relative flex items-center gap-3">
          <span className="grid size-[38px] shrink-0 place-items-center rounded-[10px] bg-[#83dfcb] text-[#113744]">
            <Waves size={20} aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold tracking-[.12em]">REACH</p>
            <p className="text-xs text-slate-300">Disaster operations</p>
          </div>
        </div>
      </aside>
      <section
        className="flex items-center justify-center px-5 py-10 sm:px-10"
        aria-labelledby="sign-in-heading"
      >
        <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm sm:p-9">
          <h1
            id="sign-in-heading"
            className="text-3xl font-semibold tracking-tight"
          >
            Sign in
          </h1>
          <form className="mt-6 grid gap-4" onSubmit={submit} noValidate aria-busy={pending}>
            <div className="grid gap-2">
              <label htmlFor="reach-username" className="text-sm font-medium">Username</label>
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
                className="h-10"
              />
              {errors.username && (
                <p id="reach-username-error" role="alert" className="text-sm text-destructive">{errors.username.message}</p>
              )}
            </div>
            <label
              htmlFor="reach-password"
              className="grid gap-2 text-sm font-medium"
            >
              Password
            </label>
            <div className="relative -mt-2">
              <Input
                id="reach-password"
                type={visible ? "text" : "password"}
                required
                autoComplete="current-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? "reach-password-error" : undefined}
                {...register("password")}
                className="h-10 pr-11"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-1 right-1"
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
              <p id="reach-password-error" role="alert" className="text-sm text-destructive">{errors.password.message}</p>
            )}
            {(error || serviceError) && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {serviceError || error}
                {serviceError && retry && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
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
              className="mt-1 h-10 w-full"
              disabled={pending || Boolean(serviceError)}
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
        </div>
      </section>
    </main>
  )
}
