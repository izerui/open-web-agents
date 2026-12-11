import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  /* 标签(原型 .tag):22px 高、6px 圆角、12px 500 字重 */
  "inline-flex h-[22px] w-fit shrink-0 items-center justify-center gap-[5px] overflow-hidden rounded-chip border border-transparent px-2 text-xs leading-none font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:outline-2 focus-visible:outline-primary [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "bg-surface-muted text-foreground [a&]:hover:bg-surface-hover",
        secondary: "bg-surface-hover text-foreground",
        /* 强调标签(管理员、内置):深色表面;深色主题下不用反色,免得刺眼 */
        dark: "bg-surface-dark text-on-dark dark:bg-surface-hover-strong dark:text-foreground",
        destructive: "bg-destructive-soft text-destructive",
        outline: "border-border bg-transparent text-muted-foreground [a&]:hover:bg-surface-hover",
        ghost: "[a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        link: "text-foreground underline underline-offset-4",
        success: "bg-success-soft text-success",
        warning: "bg-surface-selected text-warning",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
