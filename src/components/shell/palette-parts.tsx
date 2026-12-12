import { Kbd } from "@/components/ui/kbd";
import { ArrowDown, ArrowUp, CornerDownLeft } from "lucide-react";

/*
 * ⌘K 面板的公共小件(原型 #palette,PawMaaS 同款):全站面板和对话页自己的面板共用,
 * 两边长得一样。
 */

/** 面板尺寸与外观:640px 宽、最高 72% 屏高、距顶 120px、12px 圆角、实底;遮罩只压暗不模糊 */
export const PALETTE_DIALOG_CLASS =
  "top-[120px] flex max-h-[72vh] translate-y-0 flex-col gap-0 rounded-lg border-border shadow-pop sm:max-w-[640px]";
export const PALETTE_OVERLAY_CLASS = "backdrop-blur-none backdrop-saturate-100";
/** 输入行 52px、左右 14px、图标与文字间 10px、15px 字;分组标题 12px 500、10/10/4 内边距;条目最少 40px、6/10 内边距 */
export const PALETTE_COMMAND_CLASS =
  "min-h-0 flex-1 rounded-none [&_[data-slot=command-input-wrapper]]:h-[52px] [&_[data-slot=command-input-wrapper]]:gap-2.5 [&_[data-slot=command-input-wrapper]]:px-3.5 [&_[cmdk-input]]:h-full [&_[cmdk-input]]:py-0 [&_[cmdk-input]]:text-[15px] [&_[cmdk-list]]:max-h-none [&_[cmdk-list]]:min-h-0 [&_[cmdk-list]]:flex-1 [&_[cmdk-list]]:overscroll-contain [&_[cmdk-list]]:p-1.5 [&_[cmdk-group]]:p-0 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-item]]:min-h-10 [&_[cmdk-separator]]:hidden";

/** 输入框右边的 Esc 键帽 */
export function PaletteEsc() {
  return <Kbd className="shrink-0">Esc</Kbd>;
}

/** 选中项右侧的回车符;没选中时占位不显示 */
export function EnterHint() {
  return (
    <span className="invisible flex shrink-0 text-muted-foreground in-data-[selected=true]:visible">
      <CornerDownLeft className="size-3.5" />
    </span>
  );
}

/** 条目右侧的灰字说明(所属空间、状态、轮数) */
export function PaletteMeta({ children }: { children: React.ReactNode }) {
  return (
    <span className="ml-auto shrink-0 text-[13px] whitespace-nowrap text-muted-foreground">
      {children}
    </span>
  );
}

/** 名称里命中输入的那几个字标主色、加粗(原型 #palette .pi mark) */
export function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const k = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (k < 0) return <span className="min-w-0 flex-1 truncate">{text}</span>;
  return (
    <span className="min-w-0 flex-1 truncate">
      {text.slice(0, k)}
      <mark className="bg-transparent font-semibold text-primary">
        {text.slice(k, k + q.length)}
      </mark>
      {text.slice(k + q.length)}
    </span>
  );
}

/** 底部键盘提示:↑ ↓ 选择 · ↵ 打开 · 一句说明 */
export function PaletteFooter({ hint = "输入名称或关键词直接筛选" }: { hint?: string }) {
  return (
    <div className="flex shrink-0 items-center gap-3.5 border-t border-line-soft px-3.5 py-2 text-xs text-muted-foreground max-md:hidden">
      <span className="flex items-center gap-1">
        <Kbd>
          <ArrowUp />
        </Kbd>
        <Kbd>
          <ArrowDown />
        </Kbd>
        选择
      </span>
      <span className="flex items-center gap-1">
        <Kbd>
          <CornerDownLeft />
        </Kbd>
        打开
      </span>
      <span>{hint}</span>
    </div>
  );
}
