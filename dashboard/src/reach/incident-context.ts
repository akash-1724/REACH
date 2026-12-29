import { createContext, type Dispatch, type SetStateAction } from "react"

export const emptySelection = { search: "", location: "", selected: "", membership: "", position: "" }
type Selection = typeof emptySelection
export const IncidentContext = createContext<[Selection, Dispatch<SetStateAction<Selection>>] | null>(null)
