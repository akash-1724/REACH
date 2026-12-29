import { useState } from "react"
import type { ReactNode } from "react"
import { UsersDirectoryContext } from "./users-directory-context"

export function UsersDirectoryProvider({ children }: { children: ReactNode }) {
  const [search, setSearch] = useState("")

  return <UsersDirectoryContext.Provider value={{ search, setSearch }}>
    {children}
  </UsersDirectoryContext.Provider>
}
