import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

/*
 * 按钮(原型 .btn / .ibtn,与 maas-api 原型逐项对齐):8px 圆角、500 字重、细阴影;按下 0.1 秒轻缩到 0.97(原型算出来的值)。
 *   default     橙色主按钮(.btn),禁用是褪色橙 + 白字
 *   outline     白底描边次按钮(.btn.ghost),悬停加深底色和边框,禁用整体半透明
 *   destructive 白底红字红边(.btn.danger),悬停浅红底
 *   success     绿色实底(.btn.ok)
 *   ghost       无底小按钮(.ibtn):工具栏、行内操作
 *   link        主色文字链接(.link)
 * 禁用(原型 :disabled / .btn.ghost[disabled]):「禁止」光标,悬停不变色(禁用规则排在悬停之后,写回原底色和边框),
 * title 提示照常出 —— 不再用 pointer-events:none 吞掉鼠标
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-sm border border-transparent text-sm font-medium whitespace-nowrap [transition:background-color_.15s_var(--ease-out-soft),border-color_.15s_var(--ease-out-soft),color_.15s_var(--ease-out-soft),box-shadow_.15s_var(--ease-out-soft),scale_.1s_var(--ease-out-soft)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary not-disabled:active:scale-[0.97] disabled:cursor-not-allowed aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover disabled:bg-primary-disabled disabled:text-primary-foreground",
        destructive:
          "border-error-line bg-card text-destructive shadow-xs hover:bg-destructive-soft disabled:bg-card disabled:opacity-50",
        outline:
          "border-border bg-card text-foreground shadow-xs hover:border-line-hover hover:bg-surface-muted disabled:border-border disabled:bg-card disabled:opacity-50",
        secondary:
          "bg-surface-muted text-foreground hover:bg-surface-hover-strong disabled:opacity-50",
        success:
          "bg-success text-primary-foreground shadow-xs hover:bg-success-text disabled:bg-primary-disabled",
        ghost:
          "text-ink-secondary hover:bg-surface-hover hover:text-foreground disabled:opacity-50",
        link: "h-auto rounded-none border-0 px-0 text-primary underline decoration-accent-line underline-offset-[3px] hover:text-primary-hover hover:decoration-current not-disabled:active:scale-100",
      },
      size: {
        default: "h-10 px-4",
        xs: "h-7 gap-1 px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-9 px-3",
        lg: "h-11 px-5",
        icon: "size-9",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    compoundVariants: [
      /* 无底小按钮(.ibtn):32px 高、左右 10px、图标与字间 6px、13px 字 */
      { variant: "ghost", size: "sm", className: "h-8 gap-1.5 px-2.5 text-[13px]" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
