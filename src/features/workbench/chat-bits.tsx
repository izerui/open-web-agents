import { cn } from "@/lib/utils";
import { Check, Minus, X } from "lucide-react";

/** 原型里的细环转圈(运行中、读取中,原型 .spin:浅色底环、主色转头)。纯装饰,状态文字由旁边的字给出。 */
export function Spin({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none",
        className,
      )}
    />
  );
}

export type CallState = "ok" | "error" | "running" | "unknown";

/** 工具调用的状态图标:成功绿勾、失败红叉、进行中转圈、没收到结果的短横。 */
export function CallStateIcon({ state }: { state: CallState }) {
  if (state === "ok") return <Check className="size-[15px] text-success" strokeWidth={2.2} />;
  if (state === "error")
    return <X className="size-[15px] text-destructive" strokeWidth={2.2} aria-label="失败" />;
  if (state === "running") return <Spin className="size-3.5" />;
  return <Minus className="size-[15px] text-muted-foreground" aria-label="没有收到结果" />;
}

export function callStateOf(
  call: { result?: { isError: boolean } },
  turnRunning: boolean,
): CallState {
  if (call.result) return call.result.isError ? "error" : "ok";
  // 没有结果:这一轮还在跑就是进行中;已经结束还没结果,说明结果没回传(中断、超时)
  return turnRunning ? "running" : "unknown";
}

/**
 * 右侧面板的空态 / 出错块(原型 .ch-pempty):44px 浅底圆角图标、15px 标题、1.65 行高的说明,
 * 下面可带一个按钮。
 */
export function PanelEmpty({
  icon: Icon,
  iconClassName,
  title,
  children,
  action,
  className,
}: {
  icon: React.ElementType;
  iconClassName?: string;
  title?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("px-[22px] py-10 text-center text-sm text-muted-foreground", className)}>
      <Icon
        aria-hidden
        className={cn("mx-auto block size-11 rounded-lg bg-surface-muted p-[11px]", iconClassName)}
      />
      {title && (
        <p className="mt-3 mb-1 font-display text-[15px] font-semibold text-foreground">{title}</p>
      )}
      {children && <div className="mb-3.5 leading-[1.65] [&_p]:m-0">{children}</div>}
      {action}
    </div>
  );
}
