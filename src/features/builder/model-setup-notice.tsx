"use client";

import { isAdminView, useMe } from "@/lib/use-me";
import { cn } from "@/lib/utils";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useModelCatalog } from "./model-select";
import { modelSetupMissing } from "./model-setup";

/**
 * 平台还没配好模型时的提示条(对话页、智能体设计器、试聊的输入框上方)。
 * 管理员给「去配置」;其他人请他联系管理员。配好了、或目录还没读到时什么都不显示。
 */
export function ModelSetupNotice({ className }: { className?: string }) {
  const catalog = useModelCatalog();
  const { me } = useMe();
  if (!modelSetupMissing(catalog)) return null;
  const admin = isAdminView(me);
  return (
    <output
      className={cn(
        "flex items-start gap-2 rounded-xl bg-warning-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-warning-text",
        className,
      )}
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="m-0 min-w-0 flex-1">
        {admin
          ? "平台还没有配置模型，发出去的消息会失败。先添加模型提供者和模型，再在「默认路由」里设好各档位用哪个模型。"
          : "平台还没有配置模型，暂时不能使用。请联系管理员配置。"}
      </p>
      {admin && (
        <Link
          href="/admin/models"
          className="shrink-0 font-medium underline underline-offset-[3px] max-md:inline-flex max-md:min-h-11 max-md:items-center"
        >
          去配置
        </Link>
      )}
    </output>
  );
}
