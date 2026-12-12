import { createLucideIcon } from "lucide-react";

/**
 * 积分硬币(原型 owa.js 的 coin 图标):一枚圆币,中间一道 S 形和上下两截竖线。
 * lucide 的 Coins 是两枚叠放的币,和原型对不上;用 createLucideIcon 做成同一套接口(size、strokeWidth、className 照常用)。
 * 不带 "use client",服务端也能引用(src/lib/nav/routes.ts 用它)。
 */
export const Coin = createLucideIcon("coin", [
  ["circle", { cx: "12", cy: "12", r: "8", key: "coin-ring" }],
  [
    "path",
    {
      d: "M9.5 9.5h4a1.8 1.8 0 0 1 0 3.5h-3a1.8 1.8 0 0 0 0 3.5h4M12 7.5v1.8M12 16.5v-1.8",
      key: "coin-s",
    },
  ],
]);
