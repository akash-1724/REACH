import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "cn"
import {
  Building2,
  CheckCircle2,
  CircleSlash,
  ClipboardCheck,
  HeartHandshake,
  LifeBuoy,
  ShieldCheck,
  User,
  UserRound,
} from "lucide-react"

export const fieldLabelClass =
  "grid gap-1.5 text-sm leading-snug font-medium text-foreground"

export const nativeSelectClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 py-1 text-base text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:text-foreground dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&>option]:bg-popover [&>option]:text-popover-foreground"

export const textareaClass =
  "min-h-24 w-full min-w-0 resize-y rounded-lg border border-input bg-card px-2.5 py-2 text-base leading-relaxed text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:text-foreground dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"

export const monoMetaClass =
  "text-[13px] tabular-nums text-muted-foreground"

export const sectionPanelClass =
  "rounded-xl border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgba(22,59,68,0.06)] dark:shadow-none"

export const alertBannerClass =
  "rounded-lg border border-[#efc3bf] bg-[#ffecea] px-3.5 py-2.5 text-sm text-[#96282b] dark:border-[#7a3f42] dark:bg-[#3b2024] dark:text-[#f7b1ae]"

export const successBannerClass =
  "rounded-lg border border-[#b7e2d9] bg-[#e3f5f1] px-3.5 py-2.5 text-sm text-[#085c54] dark:border-[#2e6f68] dark:bg-[#173938] dark:text-[#8fe3d5]"

export const warningBannerClass =
  "rounded-lg border border-[#edd2a4] bg-[#fff4e0] px-3.5 py-2.5 text-sm text-[#7a4609] dark:border-[#785926] dark:bg-[#382b16] dark:text-[#f3c87b]"

export type StatusTone = "teal" | "slate" | "amber" | "rose" | "blue" | "neutral"

const STATUS_TONE_CLASSES: Record<
  StatusTone,
  { container: string; dot: string }
> = {
  teal: {
    container:
      "border-[#b7e2d9] bg-[#e3f5f1] text-[#085c54] dark:border-[#2e6f68] dark:bg-[#173938] dark:text-[#8fe3d5]",
    dot: "size-1.5 rounded-full bg-current",
  },
  slate: {
    container:
      "border-[#cbd8df] bg-[#edf2f5] text-[#283f4d] dark:border-[#3e5666] dark:bg-[#223440] dark:text-[#d1e4ec]",
    dot: "size-1.5 rounded-full border border-current bg-transparent",
  },
  amber: {
    container:
      "border-[#edd2a4] bg-[#fff4e0] text-[#7a4609] dark:border-[#785926] dark:bg-[#382b16] dark:text-[#f3c87b]",
    dot: "size-1.5 rotate-45 rounded-[1px] bg-current",
  },
  rose: {
    container:
      "border-[#efc3bf] bg-[#ffecea] text-[#96282b] dark:border-[#7a3f42] dark:bg-[#3b2024] dark:text-[#f7b1ae]",
    dot: "size-1.5 rounded-[1px] bg-current",
  },
  blue: {
    container:
      "border-[#bdd6ea] bg-[#eaf2fa] text-[#1d4e70] dark:border-[#385e7a] dark:bg-[#1a3144] dark:text-[#a6d2f2]",
    dot: "h-0.5 w-2 rounded-full bg-current",
  },
  neutral: {
    container:
      "border-dashed border-[#b9cbd1] bg-muted/70 text-foreground dark:border-[#4b6574] dark:bg-muted/80 dark:text-foreground",
    dot: "size-1.5 rounded-full bg-current opacity-70",
  },
}

export interface StatusPillProps
  extends Omit<ComponentPropsWithoutRef<"span">, "children"> {
  tone: StatusTone
  label: string
  icon?: ReactNode
  showDot?: boolean
}

export function StatusPill({
  tone,
  label,
  icon,
  showDot = true,
  className,
  ...props
}: StatusPillProps) {
  const styles = STATUS_TONE_CLASSES[tone]

  return (
    <span
      data-slot="status-pill"
      data-tone={tone}
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs leading-4 font-medium whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3 [&>svg]:shrink-0",
        styles.container,
        className
      )}
      {...props}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {icon}
        </span>
      ) : showDot ? (
        <span aria-hidden="true" className={cn("shrink-0", styles.dot)} />
      ) : null}
      <span>{label}</span>
    </span>
  )
}
interface RoleConfig {
  label: string
  tone: StatusTone
  icon: ReactNode
}

const ROLE_CONFIGS: Record<string, RoleConfig> = {
  administrator: {
    label: "Administrator",
    tone: "amber",
    icon: <ShieldCheck aria-hidden="true" />,
  },
  disaster_coordinator: {
    label: "Disaster coordinator",
    tone: "blue",
    icon: <ClipboardCheck aria-hidden="true" />,
  },
  shelter_manager: {
    label: "Shelter manager",
    tone: "blue",
    icon: <Building2 aria-hidden="true" />,
  },
  rescue_team: {
    label: "Rescue team",
    tone: "blue",
    icon: <LifeBuoy aria-hidden="true" />,
  },
  volunteer: {
    label: "Volunteer",
    tone: "neutral",
    icon: <User aria-hidden="true" />,
  },
  authorised_caregiver: {
    label: "Authorised caregiver",
    tone: "neutral",
    icon: <HeartHandshake aria-hidden="true" />,
  },
  affected_individual: {
    label: "Affected individual",
    tone: "neutral",
    icon: <UserRound aria-hidden="true" />,
  },
}

function formatRoleFallback(role: string): string {
  const spaced = role.trim().replaceAll("_", " ").toLowerCase()
  return spaced ? spaced[0].toUpperCase() + spaced.slice(1) : "Unknown role"
}

export interface RoleBadgeProps {
  role: string
  className?: string
}

export function RoleBadge({ role, className }: RoleBadgeProps) {
  const config = ROLE_CONFIGS[role] ?? {
    label: formatRoleFallback(role),
    tone: "neutral" as const,
    icon: <User aria-hidden="true" />,
  }

  return (
    <StatusPill
      tone={config.tone}
      label={config.label}
      icon={config.icon}
      className={className}
    />
  )
}
export interface AccountStatusBadgeProps {
  active: boolean
  className?: string
}

export function AccountStatusBadge({
  active,
  className,
}: AccountStatusBadgeProps) {
  return (
    <StatusPill
      tone={active ? "teal" : "slate"}
      label={active ? "Active" : "Inactive"}
      icon={
        active ? (
          <CheckCircle2 aria-hidden="true" />
        ) : (
          <CircleSlash aria-hidden="true" />
        )
      }
      className={className}
    />
  )
}
