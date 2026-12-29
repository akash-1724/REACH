import { useState, type ReactNode } from "react"
import { IncidentContext, emptySelection } from "./incident-context"

export function IncidentMemory({ children }: { children: ReactNode }) {
  const state = useState(emptySelection)
  return <IncidentContext.Provider value={state}>{children}</IncidentContext.Provider>
}
