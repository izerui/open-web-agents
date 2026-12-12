import { cn } from "@/lib/utils"

/**
 * 加载圈(原型 .spin):一圈 2px 浅色轨道,上方一段主色弧线,0.8 秒匀速转一圈。
 * 弧线颜色跟文字色走(默认主色),调用方用 text-* 改;轨道用描边色,不随文字色变。
 * 原型是 16px 圆加 border-top 着色,这里用 SVG 画同一个样子:size-* 照常缩放。
 */
function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg
      role="status"
      data-slot="spinner"
      aria-label="Loading"
      viewBox="0 0 16 16"
      fill="none"
      className={cn("size-4 shrink-0 animate-[spin_0.8s_linear_infinite] text-primary", className)}
      {...props}
    >
      <circle cx="8" cy="8" r="7" stroke="var(--border)" strokeWidth="2" />
      {/* border-top 那一段:从左上 45° 到右上 45°,四分之一圈 */}
      <path d="M3.05 3.05a7 7 0 0 1 9.9 0" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export { Spinner }
