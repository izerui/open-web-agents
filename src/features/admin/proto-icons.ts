import { createLucideIcon } from "lucide-react";

/*
 * 平台管理几页用到、而 lucide 里形状对不上的原型图标(prototype/assets/owa.js 的 ic())。
 * 用 createLucideIcon 做成和 lucide 同一套接口(size、strokeWidth、className 照常用)。
 */

/** 刷新(原型 refresh):单箭头的一圈;lucide RefreshCw 是两个箭头 */
export const ProtoRefresh = createLucideIcon("proto-refresh", [
  ["path", { d: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6", key: "r" }],
]);

/** 芯片(原型 cpu):外框加四边引脚,中间不画内框 */
export const ProtoCpu = createLucideIcon("proto-cpu", [
  ["rect", { x: "6", y: "6", width: "12", height: "12", rx: "2", key: "b" }],
  ["path", { d: "M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4", key: "p" }],
]);

/** 运行(原型 pulse) */
export const ProtoPulse = createLucideIcon("proto-pulse", [
  ["path", { d: "M3 12h4l2-6 4 12 2-6h6", key: "p" }],
]);

/** 操作记录(原型 audit):剪贴板加对勾 */
export const ProtoAudit = createLucideIcon("proto-audit", [
  [
    "path",
    {
      d: "M9 4h6M8 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-2",
      key: "b",
    },
  ],
  ["path", { d: "M9 12l2 2 4-4", key: "c" }],
]);

/** 编辑(原型 edit) */
export const ProtoEdit = createLucideIcon("proto-edit", [
  ["path", { d: "M4 20h4L19 9l-4-4L4 16z", key: "e" }],
]);
