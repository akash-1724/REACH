import { useEffect } from "react"

// Register before BrowserRouter. Window-targeted history events can reach the
// router before a later capture listener, unmounting the draft during dispatch.
const guards = new Set<(event: PopStateEvent) => void>()
function checkTraversal(event: PopStateEvent) {
  for (const guard of guards) guard(event)
}
window.addEventListener("popstate", checkTraversal, true)
if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener("popstate", checkTraversal, true))

export function confirmDiscardAccountChanges() {
  return window.confirm("You have unsaved changes. Discard them?")
}

export function confirmVoluntaryLogout() {
  const check = new Event("reach:check-draft", { cancelable: true })
  return window.dispatchEvent(check) || confirmDiscardAccountChanges()
}

export function useUnsavedAccountChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return

    let currentIndex = window.history.state?.idx as number | undefined
    let restoring = false

    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }

    function onLinkClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return

      const destination = new URL(link.href)
      if (destination.origin !== window.location.origin) return
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return
      if (!confirmDiscardAccountChanges()) {
        event.preventDefault()
        event.stopPropagation()
      }
    }

    // BrowserRouter includes an index in entries it creates. Catch POP before
    // the router sees it so a cancelled traversal does not unmount the draft.
    function onPopState(event: PopStateEvent) {
      const nextIndex = event.state?.idx as number | undefined
      if (restoring && nextIndex === currentIndex) {
        restoring = false
        return
      }
      if (nextIndex !== undefined && currentIndex !== undefined && nextIndex !== currentIndex && !confirmDiscardAccountChanges()) {
        event.stopImmediatePropagation()
        restoring = true
        window.history.go(currentIndex - nextIndex)
        return
      }
      currentIndex = nextIndex
    }

    const markDirty = (event: Event) => event.preventDefault()
    window.addEventListener("reach:check-draft", markDirty)
    window.addEventListener("beforeunload", beforeUnload)
    guards.add(onPopState)
    document.addEventListener("click", onLinkClick, true)
    return () => {
      window.removeEventListener("reach:check-draft", markDirty)
      window.removeEventListener("beforeunload", beforeUnload)
      guards.delete(onPopState)
      document.removeEventListener("click", onLinkClick, true)
    }
  }, [dirty])
}
