// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"

import { SignIn } from "./sign-in"

afterEach(cleanup)

describe("REACH sign-in form", () => {
  it("announces required field errors and connects them to the inputs", async () => {
    const submit = vi.fn(async () => {})
    render(<MemoryRouter><SignIn onSubmit={submit} /></MemoryRouter>)
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
    expect(await screen.findByText("Enter your username.")).toBeTruthy()
    expect(screen.getByText("Enter your password.")).toBeTruthy()
    expect(screen.getByLabelText("Username").getAttribute("aria-describedby")).toBe("reach-username-error")
    expect(screen.getByLabelText("Password", { exact: true }).getAttribute("aria-invalid")).toBe("true")
    expect(submit).not.toHaveBeenCalled()
  })

  it("toggles password visibility without submitting and prevents concurrent submissions", async () => {
    let complete: () => void = () => {}
    const submit = vi.fn(() => new Promise<void>((resolve) => { complete = resolve }))
    render(<MemoryRouter><SignIn onSubmit={submit} /></MemoryRouter>)
    const password = screen.getByLabelText<HTMLInputElement>("Password", { exact: true })
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Sign in" })
    expect(password.type).toBe("password")
    fireEvent.click(screen.getByRole("button", { name: "Show password" }))
    expect(password.type).toBe("text")
    expect(submit).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: " test-volunteer " } })
    fireEvent.change(password, { target: { value: "synthetic password" } })
    fireEvent.submit(button.form!)
    await waitFor(() => expect(button.disabled).toBe(true))
    await act(async () => { fireEvent.submit(button.form!) })
    expect(submit).toHaveBeenCalledExactlyOnceWith({ username: "test-volunteer", password: "synthetic password" })
    await act(async () => complete())
    expect(button.disabled).toBe(false)
    expect(password.value).toBe("")
  })

  it("enforces the password limit in Unicode code points without truncation", async () => {
    const submit = vi.fn(async () => {})
    render(<MemoryRouter><SignIn onSubmit={submit} /></MemoryRouter>)
    const input = screen.getByLabelText<HTMLInputElement>("Password", { exact: true })
    const button = screen.getByRole("button", { name: "Sign in" })
    const password = "🌊".repeat(128)
    expect(input.hasAttribute("maxlength")).toBe(false)
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "test-volunteer" } })
    fireEvent.change(input, { target: { value: password + "!" } })
    fireEvent.click(button)
    expect(await screen.findByText("Password must be 128 characters or fewer.")).toBeTruthy()
    expect(submit).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: password } })
    fireEvent.click(button)
    await waitFor(() => expect(submit).toHaveBeenCalledExactlyOnceWith({ username: "test-volunteer", password }))
  })

  it("exposes a retry action for unavailable service", () => {
    const retry = vi.fn()
    render(<MemoryRouter><SignIn onSubmit={async () => {}} serviceError="Cannot reach REACH." retry={retry} /></MemoryRouter>)
    expect(screen.getByRole("alert").textContent).toContain("Cannot reach REACH.")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it("re-enables password sign-in if starting Google times out", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort())
    const mockFetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, options) => {
      if (String(input).endsWith("/availability")) return Response.json({ available: true })
      expect(options?.signal?.aborted).toBe(true)
      throw new DOMException("Aborted", "AbortError")
    })
    try {
      render(<MemoryRouter><SignIn onSubmit={async () => {}} /></MemoryRouter>)
      fireEvent.click(await screen.findByRole("button", { name: "Continue with Google" }))
      expect((await screen.findByRole("alert")).textContent).toContain("use your REACH password")
      expect(screen.getByRole<HTMLButtonElement>("button", { name: /^Sign in$/ }).disabled).toBe(false)
      expect(timeout).toHaveBeenCalledWith(8000)
    } finally {
      mockFetch.mockRestore()
      timeout.mockRestore()
    }
  })
})
