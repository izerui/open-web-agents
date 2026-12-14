import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        /* 多行输入(原型 .ta):8px 圆角、细阴影;悬停边框加深,聚焦橙边 + 光圈 */
        "flex field-sizing-content min-h-16 w-full rounded-sm border border-control-border bg-card px-3 py-2.5 text-base leading-[1.6] shadow-xs transition-[color,border-color,box-shadow] duration-150 outline-none placeholder:text-muted-foreground hover:border-line-hover focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-ring/45 focus:hover:border-brand disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted-foreground read-only:bg-surface-muted read-only:text-muted-foreground aria-invalid:border-destructive aria-invalid:focus:hover:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
