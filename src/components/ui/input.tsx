import * as React from "react"
import { cn } from "@/lib/utils"

/** Input remains 16px on touch devices to prevent iOS Safari zooming the page. */
function Input({ className, type, onClick, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 min-h-9 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 py-1.5 text-sm max-md:text-base text-foreground shadow-[0_1px_2px_rgb(16_35_51_/_0.03)] outline-none transition-[border-color,background-color,box-shadow] duration-200",
        "placeholder:text-muted-foreground/80 hover:border-primary/35 focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/15",
        "aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/15",
        "read-only:bg-muted/55 read-only:text-muted-foreground",
        "disabled:cursor-not-allowed disabled:bg-muted/70 disabled:opacity-60",
        "selection:bg-primary selection:text-primary-foreground",
        "file:mr-2 file:inline-flex file:h-6 file:cursor-pointer file:items-center file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:text-sm file:font-semibold file:text-secondary-foreground",
        className,
      )}
      {...props}
      onClick={event => {
        onClick?.(event)
        const input=event.currentTarget
        if (!event.defaultPrevented && !input.disabled && !input.readOnly && ['date','datetime-local','month','week','time'].includes(input.type)) {
          // Browser-native picker, from a real user gesture. Unsupported browsers
          // retain their built-in date field and keyboard editing.
          try { input.showPicker?.() } catch { /* native fallback */ }
        }
      }}
    />
  )
}
export { Input }
