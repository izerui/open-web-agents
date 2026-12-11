"use client";

import { cn } from "@/lib/utils";
import { Check, Copy } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 复制成功的小反馈(原型 OWA.motion.copied):复制图标换成绿色对勾、弹一下,1.2 秒后换回。
 * const [copied, flash] = useCopied();  复制成功后调 flash(),图标用 <CopyIcon copied={copied} />
 */
export function useCopied(ms = 1200) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const flash = useCallback(() => {
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), ms);
  }, [ms]);
  return [copied, flash] as const;
}

export function CopyIcon({ copied, className }: { copied: boolean; className?: string }) {
  return copied ? (
    <Check className={cn("owa-pop text-success", className)} strokeWidth={2.2} />
  ) : (
    <Copy className={className} />
  );
}
