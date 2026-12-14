"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Tabs as TabsPrimitive } from "radix-ui"

import { SlideIndicator } from "@/components/motion/slide-indicator"
import { cn } from "@/lib/utils"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-[orientation=horizontal]:flex-col",
        className
      )}
      {...props}
    />
  )
}

/*
 * line    线型页签(原型 .tabs):40px 高,主色选中线滑到当前项
 * segment 灰底分段(原型 .seg):白色滑块滑到当前项
 * pill    胶囊页签(原型 admin-billing .ab-sub):34px 全圆角,选中浅橙底,没有滑块
 * 样式写在 globals.css 的 .owa-tabs / .owa-seg / .owa-pills,和不用这个组件手写的页签是同一套
 */
const tabsListVariants = cva("group/tabs-list", {
  variants: {
    variant: {
      default: "owa-seg",
      line: "owa-tabs",
      segment: "owa-seg",
      pill: "owa-pills",
    },
  },
  defaultVariants: {
    variant: "line",
  },
})

function TabsList({
  className,
  variant = "line",
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    >
      {children}
      {variant !== "pill" && <SlideIndicator kind={variant === "line" ? "ink" : "thumb"} />}
    </TabsPrimitive.List>
  )
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      // 原型 tabIn(.owa-tabin):切到这个页签时这块内容整块淡入一次 0.16 秒;forceMount 的面板从隐藏变成显示时同样会播
      className={cn(
        "flex-1 outline-none data-[state=active]:motion-safe:animate-[owa-fade_.16s_ease-out]",
        className
      )}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
