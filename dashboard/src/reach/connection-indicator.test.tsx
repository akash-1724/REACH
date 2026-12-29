// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ConnectionIndicator } from "./connection-indicator"

const fetchReadiness = vi.fn<typeof fetch>()
const readyUrl = "/api/v1/health/ready"
const pollInterval = 30_000
const probeTimeout = 5_000
let tabHidden: boolean

function ready() {
  return Response.json({ status: "ready" })
}

function pendingResponse() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((complete) => {
    resolve = complete
  })
  return { promise, resolve }
}

function status() {
  return screen.getByRole("status").textContent
}

function retryButton() {
  return screen.getByRole("button", { name: "Retry connection" })
}

async function advance(ms: number) {
  await act(async () => vi.advanceTimersByTimeAsync(ms))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-12-28T10:00:00Z"))
  tabHidden = false
  vi.spyOn(document, "hidden", "get").mockImplementation(() => tabHidden)
  fetchReadiness.mockReset()
  vi.stubGlobal("fetch", fetchReadiness)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("ConnectionIndicator", () => {
  it("checks the uncached readiness endpoint before claiming a connection", async () => {
    const request = pendingResponse()
    fetchReadiness.mockReturnValueOnce(request.promise)
    const { container } = render(<ConnectionIndicator />)

    expect(status()).toBe("Checking connection")
    expect(container.querySelector("time")).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
    expect(fetchReadiness).toHaveBeenCalledExactlyOnceWith(
      readyUrl,
      expect.objectContaining({ method: "GET", cache: "no-store", credentials: "omit" })
    )

    await act(async () => request.resolve(ready()))
    expect(status()).toBe("Connected")
  })

  it.each([
    ["invalid JSON", () => new Response("not JSON")],
    ["null JSON", () => Response.json(null)],
    ["a liveness payload", () => Response.json({ status: "ok" })],
    ["an unavailable database", () => Response.json({ status: "ready" }, { status: 503 })],
  ])("shows Disconnected and no timestamp for %s", async (_label, response) => {
    fetchReadiness.mockResolvedValueOnce(response())
    const { container } = render(<ConnectionIndicator />)
    await advance(0)

    expect(status()).toBe("Disconnected")
    expect(container.querySelector("time")).toBeNull()
    expect(retryButton().getAttribute("aria-disabled")).toBeNull()
  })

  it("preserves the last confirmed time through failure and refreshes it on recovery", async () => {
    const firstConfirmation = new Date().toISOString()
    const recovery = pendingResponse()
    fetchReadiness
      .mockResolvedValueOnce(ready())
      .mockRejectedValueOnce(new TypeError("Network error"))
      .mockReturnValueOnce(recovery.promise)
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
    const { container } = render(<ConnectionIndicator />)
    await advance(pollInterval)

    expect(status()).toContain("Disconnected")
    expect(status()).toContain("Last successful check:")
    expect(container.querySelector("time")?.dateTime).toBe(firstConfirmation)

    fireEvent.click(retryButton())
    expect(status()).toContain("Reconnecting")
    expect(container.querySelector("time")?.dateTime).toBe(firstConfirmation)
    expect(retryButton().getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(retryButton())
    expect(fetchReadiness).toHaveBeenCalledTimes(3)

    const recoveredAt = new Date().toISOString()
    await act(async () => recovery.resolve(ready()))
    expect(status()).toBe("Connected")
    await advance(pollInterval)
    expect(container.querySelector("time")?.dateTime).toBe(recoveredAt)
  })

  it("times out even during JSON parsing and ignores a superseded result", async () => {
    let resolveJson!: (payload: unknown) => void
    const response = ready()
    vi.spyOn(response, "json").mockReturnValueOnce(
      new Promise((resolve) => {
        resolveJson = resolve
      })
    )
    const retryRequest = pendingResponse()
    fetchReadiness.mockResolvedValueOnce(response).mockReturnValueOnce(retryRequest.promise)
    render(<ConnectionIndicator />)

    await advance(probeTimeout - 1)
    expect(status()).toBe("Checking connection")
    await advance(1)
    expect(fetchReadiness.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(status()).toBe("Disconnected")

    fireEvent.click(retryButton())
    await act(async () => resolveJson({ status: "ready" }))
    expect(status()).toBe("Reconnecting")
    await act(async () => retryRequest.resolve(ready()))
    expect(status()).toBe("Connected")
  })

  it("pauses polling while hidden and rechecks when the tab returns", async () => {
    fetchReadiness.mockResolvedValueOnce(new Response(null, { status: 503 }))
    const recovery = pendingResponse()
    fetchReadiness.mockReturnValueOnce(recovery.promise)
    render(<ConnectionIndicator />)
    await advance(0)

    tabHidden = true
    fireEvent(document, new Event("visibilitychange"))
    await advance(pollInterval * 3)
    expect(fetchReadiness).toHaveBeenCalledTimes(1)
    expect(status()).toBe("Disconnected")

    tabHidden = false
    fireEvent(document, new Event("visibilitychange"))
    expect(status()).toBe("Reconnecting")
    fireEvent(document, new Event("visibilitychange"))
    expect(fetchReadiness).toHaveBeenCalledTimes(2)
    await act(async () => recovery.resolve(ready()))
    expect(status()).toBe("Connected")
  })

  it("waits for visibility before starting an initially hidden tab's first check", async () => {
    tabHidden = true
    fetchReadiness.mockResolvedValueOnce(ready())
    render(<ConnectionIndicator />)
    await advance(pollInterval)
    expect(fetchReadiness).not.toHaveBeenCalled()
    expect(status()).toBe("Checking connection")

    tabHidden = false
    fireEvent(document, new Event("visibilitychange"))
    await advance(0)
    expect(status()).toBe("Connected")
  })

  it("keeps an unauthorized readiness response and its retry independent of authentication", async () => {
    fetchReadiness.mockResolvedValueOnce(new Response(null, { status: 401 }))
    fetchReadiness.mockResolvedValueOnce(ready())
    render(
      <>
        <h1>Signed-in workspace</h1>
        <ConnectionIndicator />
      </>
    )
    await advance(0)
    expect(status()).toBe("Disconnected")
    fireEvent.click(retryButton())
    await advance(0)
    expect(status()).toBe("Connected")
    expect(screen.getByRole("heading", { name: "Signed-in workspace" })).toBeTruthy()
    expect(fetchReadiness.mock.calls.map(([url, options]) => [url, options?.credentials])).toEqual([
      [readyUrl, "omit"],
      [readyUrl, "omit"],
    ])
  })

  it("aborts the current probe and stops polling after unmount", async () => {
    const request = pendingResponse()
    fetchReadiness.mockReturnValueOnce(request.promise)
    const { unmount } = render(<ConnectionIndicator />)

    unmount()
    expect(fetchReadiness.mock.calls[0][1]?.signal?.aborted).toBe(true)
    await act(async () => request.resolve(ready()))
    await advance(pollInterval)
    expect(fetchReadiness).toHaveBeenCalledTimes(1)
  })
})
