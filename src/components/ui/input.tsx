import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        /* 输入框(原型 .inp):36px 高、8px 圆角、细阴影;悬停边框加深,聚焦橙边 + 光圈;禁用、只读浅底 */
        "h-9 w-full min-w-0 rounded-sm border border-control-border bg-card px-3 py-1 text-base shadow-xs transition-[color,border-color,box-shadow] duration-150 outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted-foreground read-only:bg-surface-muted read-only:text-muted-foreground md:text-sm",
        "hover:border-line-hover focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-ring/45 focus:hover:border-brand",
        "aria-invalid:border-destructive aria-invalid:focus:hover:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
