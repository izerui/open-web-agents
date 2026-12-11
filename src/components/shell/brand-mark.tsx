import { VarFontText } from "@/components/motion/effects";
import { cn } from "@/lib/utils";

/**
 * 产品文字标:「Open Web **Agents**」,Agents 用主色。
 * 去掉了原来的图形徽标,和 maas-api 原型(PawMaaS)的文字标同一做法(原型 owa.js brand())。
 * 鼠标靠近时附近的字母变粗(原型 #varfont 可变字重)。
 * 顶栏和登录页共用这一个 —— 曾经两处各画各的,第一眼和第二眼看到的不是同一个牌子。
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline text-[17px] leading-none font-bold tracking-[-0.015em] whitespace-nowrap text-foreground",
        className,
      )}
    >
      <VarFontText text="Open Web" />
      <span className="ml-[0.26em] text-primary">
        <VarFontText text="Agents" />
      </span>
    </span>
  );
}
