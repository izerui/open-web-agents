"use client";

import { Check, Info, TriangleAlert } from "lucide-react";
import { Toaster as SonnerToaster } from "sonner";

/** 提示里的图标(原型 toast()):成功是一笔对勾(2.2 线宽),失败、警告是三角感叹号;不用 sonner 自带的实心圆标 */
const ICONS = {
  success: <Check className="size-4" strokeWidth={2.2} />,
  error: <TriangleAlert className="size-4" strokeWidth={1.7} />,
  warning: <TriangleAlert className="size-4" strokeWidth={1.7} />,
  info: <Info className="size-4" strokeWidth={1.7} />,
};

/**
 * 全站提示(取舍 6):底部居中的深色提示条,10px 圆角、浮层阴影,宽度随文字(原型 #toast,PawMaaS 同款);深色主题加一圈细边。
 * 放在右上角时会盖住右侧抽屉的标题和关闭按钮,手机上会盖住页面标题。
 *
 * 用 unstyled 自己画:sonner 默认样式是固定 356px 宽的白卡片。
 * 定位仍交给 sonner(绝对定位 + 堆叠动画),这里只用 inset-x-0 + mx-auto + w-fit 让胶囊居中收窄 ——
 * 不能用 translate 居中,sonner 的进出场动画占用了 transform。
 * 手机上底部有标签栏(约 64px),提示抬到它上面。
 * 页面底部有常驻输入框时(对话页),页面可设 CSS 变量 --toast-offset-bottom 把提示抬到输入框上方;不设时位置不变。
 */
function Toaster() {
  return (
    <SonnerToaster
      theme="dark"
      icons={ICONS}
      position="bottom-center"
      offset={{ bottom: "var(--toast-offset-bottom, 28px)" }}
      mobileOffset={{
        bottom: "var(--toast-offset-bottom, calc(env(safe-area-inset-bottom) + 80px))",
        left: "16px",
        right: "16px",
      }}
      gap={8}
      // 多条同时出现时逐条排开(最多 3 条),不叠成一摞 —— 胶囊宽度随文字,叠起来会露出参差的边
      expand
      visibleToasts={3}
      // sonner 在 ≤600px 时把列表设成 width:100%(再加左右偏移会溢出)、提示设成整行宽;改回随文字收窄居中
      className="max-[600px]:!w-auto"
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "inset-x-0 mx-auto flex w-fit max-[600px]:!w-fit max-w-[min(560px,calc(100vw-32px))] items-center gap-2 rounded-md bg-surface-dark px-[18px] py-2.5 text-sm leading-snug text-on-dark shadow-pop dark:border dark:border-line-dark",
          content: "min-w-0 flex flex-col gap-0.5",
          title: "font-normal break-words",
          description: "text-[13px] text-on-dark-muted break-words",
          icon: "flex size-4 shrink-0 items-center justify-center",
          // 与原型一致:成功的对勾用深色底上的绿色,其余图标跟文字同色,靠形状区分
          success: "[&_[data-icon]]:text-success-on-dark",
          error: "[&_[data-icon]]:text-on-dark",
          warning: "[&_[data-icon]]:text-on-dark",
          info: "[&_[data-icon]]:text-on-dark-muted",
          actionButton:
            "ml-1 shrink-0 rounded-xs bg-surface-dark-hover px-3 py-1 text-[13px] font-medium text-on-dark-strong hover:bg-line-dark",
          cancelButton:
            "ml-1 shrink-0 rounded-xs px-3 py-1 text-[13px] text-on-dark-muted hover:bg-surface-dark-hover",
        },
      }}
    />
  );
}

/**
 * 右上角的白色卡片通知区(可选,默认不挂):页面自己挂一个带 id 的,
 * 再用 `toast.custom(jsx, { toasterId: id })` 往里放卡片。用于需要人处理、又不能挡住底部输入框的常驻通知
 * (对话页「智能体在等你确认」,原型 .ch-note)。卡片外观由调用方的 jsx 决定。
 */
function CornerToaster({ id }: { id: string }) {
  return (
    <SonnerToaster
      id={id}
      position="top-right"
      // 页面可用 --corner-toast-top / --corner-toast-right 指定位置(对话页放在对话卡片里、对话头下方,
      // 不盖住对话头开关和右侧面板);不设时在顶栏下方 12px、右边 24px
      offset={{
        top: "var(--corner-toast-top, 72px)",
        right: "var(--corner-toast-right, 24px)",
      }}
      gap={10}
      toastOptions={{ unstyled: true, classNames: { toast: "w-[360px] max-w-[calc(100vw-32px)]" } }}
    />
  );
}

export { CornerToaster, Toaster };
