export type Incident = {
  id: string
  title: string
  location: string
  priority: "Critical" | "High" | "Moderate"
  status: "Awaiting review" | "Dispatched" | "Monitoring"
  people: number
  time: string
  category: string
  x: number
  y: number
  description: string
  overdue?: boolean
}

export const initialIncidents: Incident[] = []

export const priorityOrder = { Critical: 0, High: 1, Moderate: 2 } as const

export type AuditEvent = {
  action: string
  record: string
  time: string
  actor?: string
}
