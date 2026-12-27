import { z } from "zod"

const principalSchema = z.object({
  id: z.uuid(),
  username: z.string(),
  role: z.string(),
  permissions: z.array(z.string()),
})

export type Principal = z.infer<typeof principalSchema>

export class AuthError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function unavailable() {
  return new AuthError(503, "Cannot reach the REACH sign-in service. Try again.")
}

async function authRequest(route: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`/api/v1/auth/${route}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
    })
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw unavailable()
  }
}

export async function currentUser(signal?: AbortSignal): Promise<Principal | null> {
  const response = await authRequest("me", { signal })
  if (response.status === 401) return null
  if (!response.ok) throw unavailable()
  try {
    return principalSchema.parse(await response.json())
  } catch {
    throw unavailable()
  }
}

export async function login(credentials: { username: string; password: string }): Promise<Principal> {
  const response = await authRequest("login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  })
  if (response.status === 401) throw new AuthError(401, "The username or password is incorrect.")
  if (response.status === 422) throw new AuthError(422, "Check your username and password and try again.")
  if (response.status === 403) throw new AuthError(403, "Open REACH at the configured local dashboard address.")
  if (response.status === 429) throw new AuthError(429, "Too many attempts. Wait before trying again.")
  if (response.status !== 204) throw unavailable()
  const principal = await currentUser()
  if (principal === null) throw new AuthError(401, "Sign-in could not be confirmed. Try again.")
  return principal
}

export async function logout(): Promise<void> {
  const response = await authRequest("logout", { method: "POST" })
  if (response.status !== 204 && response.status !== 401) throw unavailable()
}
