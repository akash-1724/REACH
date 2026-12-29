import { createContext } from "react"

export const UsersDirectoryContext = createContext<{
  search: string
  setSearch: (value: string) => void
} | null>(null)
