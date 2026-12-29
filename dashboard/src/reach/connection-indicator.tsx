import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"

const POLL_INTERVAL_MS = 30_000
const PROBE_TIMEOUT_MS = 5_000

const connectionLabels = {
  checking: "Checking connection",
  connected: "Connected",
  disconnected: "Disconnected",
  reconnecting: "Reconnecting",
}

const dotColors = {
  checking: "bg-muted-foreground",
  connected: "bg-chart-1",
  disconnected: "bg-destructive",
  reconnecting: "bg-chart-3",
}

type ConnectionState = {
  status: keyof typeof connectionLabels
  lastConfirmed: Date | null
}

async function checkReadiness(signal: AbortSignal): Promise<boolean> {
  const response = await fetch("/api/v1/health/ready", {
    method: "GET",
    cache: "no-store",
    credentials: "omit",
    signal,
  })
  if (!response.ok) return false

  const payload: unknown = await response.json()
  return (
    typeof payload === "object" &&
    payload !== null &&
    "status" in payload &&
    payload.status === "ready"
  )
}

export function ConnectionIndicator() {
  const [{ status, lastConfirmed }, setConnection] = useState<ConnectionState>({
    status: "checking",
    lastConfirmed: null,
  })
  const retry = useRef<(() => void) | null>(null)

  useEffect(() => {
    let activeProbe: AbortController | null = null
    let pollTimer: number | undefined
    let timeoutTimer: number | undefined

    function probe() {
      if (activeProbe) return

      window.clearTimeout(pollTimer)
      const controller = new AbortController()
      activeProbe = controller
      setConnection((previous) =>
        previous.status === "disconnected"
          ? { ...previous, status: "reconnecting" }
          : previous
      )

      function finish(ready: boolean) {
        if (activeProbe !== controller) return

        activeProbe = null
        window.clearTimeout(timeoutTimer)
        const confirmedAt = ready ? new Date() : null
        setConnection((previous) => ({
          status: ready ? "connected" : "disconnected",
          lastConfirmed: confirmedAt ?? previous.lastConfirmed,
        }))
        if (!document.hidden) pollTimer = window.setTimeout(probe, POLL_INTERVAL_MS)
      }

      timeoutTimer = window.setTimeout(() => {
        controller.abort()
        finish(false)
      }, PROBE_TIMEOUT_MS)
      void checkReadiness(controller.signal).then(finish, () => finish(false))
    }

    function handleVisibility() {
      if (document.hidden) {
        window.clearTimeout(pollTimer)
      } else {
        probe()
      }
    }

    retry.current = probe
    document.addEventListener("visibilitychange", handleVisibility)
    handleVisibility()

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility)
      window.clearTimeout(pollTimer)
      window.clearTimeout(timeoutTimer)
      activeProbe?.abort()
      activeProbe = null
      retry.current = null
    }
  }, [])

  const canRetry = status === "disconnected" || status === "reconnecting"

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1">
      <div role="status" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-foreground">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dotColors[status]}`} />
          {connectionLabels[status]}
        </span>
        {canRetry && lastConfirmed && (
          <span className="text-muted-foreground">
            Last successful check:{" "}
            <time dateTime={lastConfirmed.toISOString()}>
              {lastConfirmed.toLocaleString()}
            </time>
          </span>
        )}
      </div>
      {canRetry && (
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label="Retry connection"
          aria-disabled={status === "reconnecting" || undefined}
          onClick={() => retry.current?.()}
        >
          Retry
        </Button>
      )}
    </div>
  )
}
