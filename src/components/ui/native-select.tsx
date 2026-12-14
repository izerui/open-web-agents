import { cn } from "@/lib/utils";
import { type SelectHTMLAttributes, forwardRef } from "react";

/**
 * 箭头必须自己画。
 *
 * 原生 select 默认 `appearance: auto`,外观交给系统绘制 —— 我们的 Tailwind 背景色
 * 会被直接忽略,深色页面上呈现为白底黑字。`color-scheme: dark` 只在系统真的有
 * 暗色主题时才救得回来,靠不住(无头浏览器、部分 Linux 桌面下就是白的)。
 * 所以这里关掉系统外观、自己铺一个 chevron 背景图,任何环境下表现一致。
 */
const CHEVRON = `data:image/svg+xml;utf8,${encodeURIComponent(
    // 颜色写原始 '#',交给 encodeURIComponent 去编码 —— 这里先写成 '%23' 会被二次编码成 '%2523'
  // 与原型 select.inp 同一个箭头:12px、2px 线宽,距右边 12px;颜色取规范里和原型那个灰最接近的 muted(#675E58),两套主题同色
  '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#675E58" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>',
)}`;

const NativeSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, style, ...props }, ref) => {
    return (
      <select
        className={cn(
          /* 下拉(原型 select.inp):和输入框同一套——36px、8px 圆角、细阴影、悬停加深、聚焦橙边光圈 */
          "flex h-9 w-full appearance-none items-center rounded-sm border border-control-border bg-card bg-no-repeat py-1 pl-3 pr-8 text-sm text-foreground shadow-xs transition-[border-color,box-shadow] duration-150",
          "hover:border-line-hover focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-ring/45",
          "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted-foreground",
          // 展开后的选项列表也归我们管,否则又是一整块白
          "[&>option]:bg-popover [&>option]:text-popover-foreground",
          className,
        )}
        ref={ref}
        style={{
          backgroundImage: `url("${CHEVRON}")`,
          backgroundPosition: "right 12px center",
          backgroundSize: "12px",
          ...style,
        }}
        {...props}
      >
        {children}
      </select>
    );
  },
);
NativeSelect.displayName = "NativeSelect";

export { NativeSelect };
