"use client";

// 构建页里反复出现的小部件(原型 owa.css 的 .tag .banner .fld .seg .sub-h .stage-h .blk .code .radio)。

import { CopyIcon, useCopied } from "@/components/motion/copy-feedback";
import { SlideIndicator } from "@/components/motion/slide-indicator";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { Tone } from "./build-model";

export function Tag({
  tone = "",
  line = false,
  className,
  children,
  title,
}: {
  tone?: Tone;
  line?: boolean;
  className?: string;
  children: ReactNode;
  title?: string;
}) {
  const variant = line
    ? "outline"
    : tone === "ok"
      ? "success"
      : tone === "warn"
        ? "warning"
        : tone === "bad"
          ? "destructive"
          : "default";
  return (
    <Badge variant={variant} className={className} title={title}>
      {children}
    </Badge>
  );
}

export function Banner({
  tone = "info",
  icon,
  children,
  action,
  className,
}: {
  tone?: "info" | "ok" | "warn" | "bad";
  icon?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-4 flex items-center gap-3 rounded-md px-4 py-3 text-sm max-md:flex-wrap",
        tone === "ok" && "bg-success-soft text-success",
        tone === "warn" && "bg-surface-selected text-warning",
        tone === "bad" && "bg-destructive-soft text-destructive",
        tone === "info" && "bg-surface-panel text-ink-secondary",
        className,
      )}
    >
      {icon && <span className="shrink-0 [&_svg]:size-[18px]">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0 max-md:w-full">{action}</div>}
    </div>
  );
}

export function Field({
  label,
  required,
  hint,
  error,
  htmlFor,
  className,
  children,
}: {
  label: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("mb-3.5 flex min-w-0 flex-col gap-2", className)}>
      {/* 字段名(原型 .fld > label):14px 500 正文色 */}
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-2 text-sm font-medium text-foreground"
      >
        <span>
          {label}
          {required && <b className="ml-0.5 font-medium text-destructive">*</b>}
        </span>
      </label>
      {children}
      {error ? (
        <span className="text-xs text-destructive" aria-live="polite">
          {error}
        </span>
      ) : hint ? (
        <span className="text-sm text-muted-foreground">{hint}</span>
      ) : null}
    </div>
  );
}

export function Seg<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  disabled,
}: {
  options: readonly (
    | readonly [T, ReactNode]
    | readonly [T, ReactNode, { disabled?: boolean; title?: string }]
  )[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <fieldset aria-label={ariaLabel} className={cn("owa-seg m-0 min-w-0", className)}>
      {options.map((o) => {
        const [v, label, opt] = o as readonly [
          T,
          ReactNode,
          { disabled?: boolean; title?: string }?,
        ];
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled || opt?.disabled}
            title={opt?.title}
            onClick={() => onChange(v)}
            className="disabled:cursor-not-allowed disabled:opacity-55 max-md:h-10"
          >
            {label}
          </button>
        );
      })}
      <SlideIndicator kind="thumb" />
    </fieldset>
  );
}

export function SubHead({
  children,
  right,
  className,
}: {
  children: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mt-3.5 mb-2 flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold",
        className,
      )}
    >
      <span>{children}</span>
      {right && <span className="flex items-center gap-1.5 font-normal">{right}</span>}
    </div>
  );
}

export function StageTitle({
  title,
  desc,
  right,
}: {
  title: ReactNode;
  desc?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="m-0 text-[26px] leading-tight font-semibold">{title}</h2>
        {desc && <div className="mt-1 max-w-[680px] text-sm text-muted-foreground">{desc}</div>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

export function Block({
  icon,
  title,
  right,
  children,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "mb-4 rounded-lg border border-line-soft bg-card px-5 py-[18px] shadow-card max-md:px-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 flex items-center gap-2 text-base font-semibold [&_svg]:size-4">
          {icon}
          {title}
        </h3>
        {right && <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>}
      </div>
      {children}
    </section>
  );
}

export function CodeBlock({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <pre
      className={cn(
        "m-0 overflow-auto rounded-sm bg-surface-dark px-4 py-3.5 font-mono text-[13px] leading-[1.65] whitespace-pre text-on-dark",
        className,
      )}
    >
      {children}
    </pre>
  );
}

export function RadioRow({
  on,
  onSelect,
  title,
  hint,
  inline,
}: {
  on: boolean;
  onSelect: () => void;
  title: ReactNode;
  hint?: ReactNode;
  inline?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onSelect}
      className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-surface-muted"
    >
      <span
        className={cn(
          "mt-[3px] size-4 shrink-0 rounded-full border-[1.5px] border-control-border",
          on && "border-[5px] border-primary",
        )}
      />
      <span className={cn("min-w-0", inline && "flex flex-wrap items-baseline gap-x-2")}>
        <span className="block font-medium">{title}</span>
        {hint && <span className="block text-xs leading-[1.6] text-muted-foreground">{hint}</span>}
      </span>
    </button>
  );
}

export function CopyButton({
  text,
  label = "复制",
  done = "已复制",
  className,
  variant = "ghost",
}: {
  text: string;
  label?: string;
  done?: string;
  className?: string;
  variant?: "ghost" | "outline";
}) {
  const [copied, flash] = useCopied();
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => {
            flash();
            toast.success(done);
          },
          () => toast.error("复制失败，请手动选择文本"),
        )
      }
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-foreground max-md:h-11",
        variant === "outline" && "border border-border bg-card shadow-xs hover:bg-surface-muted",
        copied && "text-success hover:text-success",
        className,
      )}
    >
      <CopyIcon copied={copied} className="size-3.5" />
      {label}
    </button>
  );
}

/** 原型 .ibtn:无底色的小文字按钮 */
export function TextButton({ children, className, ...rest }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium whitespace-nowrap text-ink-secondary transition-[background-color,color,scale] duration-150 hover:bg-surface-hover hover:text-foreground enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 max-md:h-11 [&_svg]:size-3.5",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** 上线清单 / 用例的圆形状态 */
export function CheckDot({
  tone,
  size = 18,
}: { tone: "ok" | "bad" | "warn" | "wait"; size?: number }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full",
        tone === "ok" && "bg-success text-primary-foreground",
        tone === "bad" && "bg-destructive-soft text-destructive",
        tone === "warn" && "border border-warning-line bg-warning-soft text-warning-text",
        tone === "wait" && "border-[1.5px] border-line-dashed",
      )}
    >
      {tone === "ok" && <Check className="size-[60%]" strokeWidth={3} />}
    </span>
  );
}

export const inputMono = "font-mono text-[13px]";

/** 原型 .link:主色文字、浅橙下划线,悬停加深 */
export const linkCls =
  "text-primary underline decoration-accent-line underline-offset-[3px] transition-colors hover:text-primary-hover hover:decoration-current";
