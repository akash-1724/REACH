import { MapPinOff } from "lucide-react"

export function ReachMap({ full = false }: { full?: boolean }) {
  return (
    <section
      aria-label="Map availability"
      className={
        "grid place-items-center bg-muted/40 p-6 text-center " +
        (full ? "reach-panel min-h-100" : "min-h-75")
      }
    >
      <div className="grid justify-items-center gap-2 text-sm text-muted-foreground">
        <MapPinOff className="size-6" aria-hidden="true" />
        <p>No map data available.</p>
      </div>
    </section>
  )
}
