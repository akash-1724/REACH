import type { ReactNode } from "react"
import { Check, ChevronRight, Info } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type RecordAction = (action: string, record: string) => void

const tones = {
  teal: "bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-900",
  amber:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-900",
  red: "bg-red-50 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-200 dark:border-red-900",
  slate: "bg-muted text-muted-foreground border-border",
}

export function Status({
  children,
  tone = "slate",
}: {
  children: ReactNode
  tone?: keyof typeof tones
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-auto min-h-5 px-2 font-medium whitespace-normal",
        tones[tone]
      )}
    >
      {children}
    </Badge>
  )
}

export function Panel({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="min-w-0 gap-4 bg-card py-5 ring-1 ring-foreground/10 [--card-spacing:--spacing(5)]">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle className="text-[1rem] font-semibold">
            <h2>{title}</h2>
          </CardTitle>
          {description && (
            <CardDescription className="text-[0.825rem] leading-relaxed">
              {description}
            </CardDescription>
          )}
        </div>
        {actions}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function Meta({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 leading-relaxed font-medium wrap-break-word">
        {children}
      </dd>
    </div>
  )
}

export function Notice({
  children,
  success = false,
}: {
  children: ReactNode
  success?: boolean
}) {
  const Icon = success ? Check : Info
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground"
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export function RowButton({
  title,
  subtitle,
  selected,
  badge,
  onClick,
}: {
  title: string
  subtitle: string
  selected: boolean
  badge?: ReactNode
  onClick: () => void
}) {
  return (
    <Button
      size="lg"
      variant="ghost"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "h-auto min-h-14 w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left whitespace-normal",
        selected &&
          "bg-teal-50 text-teal-900 hover:bg-teal-50 dark:bg-teal-950 dark:text-teal-100 dark:hover:bg-teal-950"
      )}
    >
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-semibold">{title}</span>
        <span className="text-xs font-normal text-muted-foreground">
          {subtitle}
        </span>
      </span>
      {badge}
      <ChevronRight
        className="ml-auto size-4 text-muted-foreground"
        aria-hidden="true"
      />
    </Button>
  )
}

export function metricWidth(amount: number, capacity: number) {
  return Math.min(100, Math.max(0, (amount / capacity) * 100)) + "%"
}

export const fieldClass =
  "h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
export const controlClass = "h-8 px-3"
export const splitClass =
  "grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]"
