import { useId, useState } from "react"
import type { ComponentProps } from "react"
import { cn } from "cn"
import { EyeIcon, EyeOffIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fieldLabelClass } from "./ui-styles"

export function AccountPasswordField({ label, id, visibilityReset = 0, ...props }: Omit<ComponentProps<typeof Input>, "type"> & {
  label: string
  visibilityReset?: number
}) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const [revealedAt, setRevealedAt] = useState<number | null>(null)
  const visible = revealedAt === visibilityReset
  const Icon = visible ? EyeOffIcon : EyeIcon

  return <div className="grid min-w-0 gap-1.5">
    <label htmlFor={inputId} className={fieldLabelClass}>{label}</label>
    <div className="relative flex items-center">
      <Input {...props} id={inputId} type={visible ? "text" : "password"} className={cn("pr-12", props.className)} />
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="absolute right-1 text-muted-foreground"
        aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
        aria-controls={inputId}
        disabled={props.disabled}
        onClick={() => setRevealedAt(visible ? null : visibilityReset)}
      >
        <Icon aria-hidden="true" />
      </Button>
    </div>
  </div>
}
