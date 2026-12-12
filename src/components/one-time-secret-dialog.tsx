"use client";

import { ScrambleText } from "@/components/motion/effects";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Copy } from "lucide-react";
import { toast } from "sonner";

/** 只显示一次的密钥 / 初始密码。关掉之后无法再查看。 */
export function OneTimeSecretDialog({
  title,
  description,
  secret,
  onClose,
}: {
  title: string;
  description: string;
  secret: string | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={secret !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {/* 与签发页同一个样子(原型 .keybox):深色底等宽字,明文从乱码「破译」出来 */}
        <code className="block break-all rounded-sm bg-surface-dark px-4 py-3.5 font-mono text-sm text-on-dark-strong">
          <ScrambleText text={secret ?? ""} />
        </code>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() =>
              void navigator.clipboard
                .writeText(secret ?? "")
                .then(() => toast.success("已复制"))
                .catch(() => toast.error("复制失败,请手动选择文本"))
            }
          >
            <Copy className="size-3.5" />
            复制
          </Button>
          <Button onClick={onClose}>我已保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
