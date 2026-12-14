"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import { useTypingPlaceholder } from "@/components/motion/effects";
import { Button } from "@/components/ui/button";
import { uploadDesignFiles } from "@/features/build/design-files";
import { MAX_ATTACHMENT_BYTES } from "@/features/build/designer-model";
import { useAgentActions } from "@/features/market/market-actions";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatPerRun } from "@/lib/modules/market/domain/display";
import { cn } from "@/lib/utils";
import { ArrowUp, FileText, Paperclip, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { designerHref, designerSessionHref } from "./explore-logic";

const EXAMPLES = [
  "做一个审核报销单的助手，超过 5000 元提醒我",
  "整理今天的会议纪要",
  "给新耳机写一篇小红书文案",
  "比对两份合同的条款差异",
];

export interface SuggestItem {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  publishedVersion: number | null;
  author: string | null;
  avgCredits: number | null;
  mine: boolean;
}

type Result =
  | { state: "idle" }
  | { state: "loading"; text: string }
  | { state: "done"; text: string; items: SuggestItem[]; error?: string };

/* 占位文字轮换的示例(原型 owa.js typing) */
const TYPING = [
  "做一个审核报销单的助手，超过 5000 元提醒我",
  "把周三例会录音整理成决议和待办",
  "每周一汇总 6 家竞品的动态发给我",
  "比对两版采购合同，标出对我们不利的条款",
] as const;

/** 「想交给它什么事？」:大输入框、示例问题,发送后给出推荐(gaps.md A1)。 */
export function AskPanel() {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result>({ state: "idle" });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // 占位文字逐字打出、轮换示例(原型 #typing)
  useTypingPlaceholder(inputRef, TYPING);
  const fileRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  async function send(raw: string) {
    const q = raw.trim();
    if (!q) {
      toast.error("先写下想交给它的事");
      inputRef.current?.focus();
      return;
    }
    const mine = ++seq.current;
    setResult({ state: "loading", text: q });
    try {
      const data = await fetchJson<{ items: SuggestItem[] }>(
        `/api/market/suggest?q=${encodeURIComponent(q.slice(0, 200))}`,
      );
      if (mine === seq.current) setResult({ state: "done", text: q, items: data.items });
    } catch (error) {
      // 推荐失败也照样给出「让设计器做一个」:那一项不依赖推荐结果
      if (mine === seq.current) {
        setResult({ state: "done", text: q, items: [], error: errorText(error) });
      }
    }
  }

  return (
    <>
      <div className="w-full max-w-[780px] rounded-lg border border-line-soft bg-card pt-4 pr-4 pb-3 pl-5 shadow-card focus-within:border-brand">
        <textarea
          ref={inputRef}
          aria-label="想交给它什么事"
          placeholder="比如：做一个审核报销单的助手，超过 5000 元提醒我"
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(text);
            }
          }}
          className="h-14 w-full resize-none bg-transparent p-0.5 text-[17px] leading-relaxed outline-none placeholder:text-muted-foreground max-md:text-base"
        />
        <div className="flex items-center gap-2">
          {/* 附件槽(原型 #ex-att):没有附件时也占一格,后面的按钮和提示因此和原型一样右移一个间距 */}
          <span className="flex min-w-0">
            {file && (
              <span className="inline-flex h-[30px] min-w-0 items-center gap-1.5 rounded-full bg-surface-hover-strong pr-1 pl-2.5 text-[13px] text-ink-secondary">
                <FileText className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-40 truncate">{file.name}</span>
                <button
                  type="button"
                  aria-label="移除附件"
                  className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-disabled"
                  onClick={() => {
                    setFile(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                >
                  <X className="size-3" />
                </button>
              </span>
            )}
          </span>
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            aria-label="选择文件"
            onChange={(e) => {
              const picked = e.target.files?.[0] ?? null;
              if (picked && picked.size > MAX_ATTACHMENT_BYTES) {
                toast.error("文件超过 10MB，没有添加");
                e.target.value = "";
                return;
              }
              setFile(picked);
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-[13px] text-ink-secondary hover:text-foreground max-md:h-11"
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip />
            {file ? "换一个文件" : "添加文件"}
          </Button>
          <span className="text-xs text-muted-foreground max-md:hidden">
            回车发送，Shift＋回车换行
          </span>
          <button
            type="button"
            aria-label="发送"
            disabled={result.state === "loading"}
            onClick={() => void send(text)}
            className="owa-sweep owa-cta-ring ml-auto grid size-10 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground shadow-xs transition-[background-color,scale] duration-150 hover:bg-primary-hover active:scale-[.97] disabled:opacity-60 max-md:size-11"
          >
            <ArrowUp className="size-[18px]" strokeWidth={2} />
          </button>
        </div>
      </div>

      {result.state !== "idle" && <Suggestions result={result} file={file} />}

      <div className="mt-4 flex max-w-[820px] flex-wrap justify-center gap-2">
        {EXAMPLES.map((t) => (
          <button
            key={t}
            type="button"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] text-ink-secondary transition-[background-color,border-color,color,scale] duration-150 hover:border-line-hover hover:bg-surface-muted active:scale-[.97] max-md:min-h-11 max-md:text-sm"
            onClick={() => {
              setText(t);
              void send(t);
            }}
          >
            {t}
          </button>
        ))}
      </div>
    </>
  );
}

function Suggestions({
  result,
  file,
}: {
  result: Exclude<Result, { state: "idle" }>;
  /** 首页选的附件:「用设计器创建」时先建设计会话、传进它的工作区再带过去;交给现成的智能体时放进对话页输入框 */
  file: File | null;
}) {
  const { busy, start } = useAgentActions();
  const router = useRouter();
  const [designing, setDesigning] = useState(false);
  async function designWithFile(f: File) {
    setDesigning(true);
    try {
      const d = await fetchJson<{ sessionId: string }>("/api/agents/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const names = await uploadDesignFiles(d.sessionId, [f]);
      router.push(designerSessionHref(d.sessionId, result.text, names));
    } catch (error) {
      toast.error(errorText(error));
      setDesigning(false);
    }
  }
  return (
    <section
      aria-label="推荐"
      aria-live="polite"
      className="mt-3 w-full max-w-[780px] animate-[owa-rise_.3s_ease-out] rounded-md border border-border bg-card p-2"
    >
      <div className="flex items-center gap-3.5 rounded-md border border-accent-line bg-accent-soft px-4 py-3.5 max-sm:flex-wrap">
        <AgentAvatar id="agent-architect" size={48} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[17px] font-[650]">让智能体设计器做一个专门的</p>
          <p className="mt-0.5 text-sm text-ink-tag">
            说清规则，设计器帮你配好模型、工具、知识和评测。这段描述{file ? "和附件" : ""}
            会直接带进去。
          </p>
        </div>
        {file ? (
          <Button
            className="max-sm:h-11 max-sm:w-full"
            disabled={designing}
            onClick={() => void designWithFile(file)}
          >
            <Sparkles />
            {designing ? "正在带上附件…" : "用设计器创建"}
          </Button>
        ) : (
          <Button asChild className="max-sm:h-11 max-sm:w-full">
            <Link href={designerHref(result.text)}>
              <Sparkles />
              用设计器创建
            </Link>
          </Button>
        )}
      </div>
      {result.state === "loading" ? (
        <p className="flex items-center gap-2 px-3 pt-3 pb-2 text-[13px] text-muted-foreground">
          <span className="size-3.5 animate-spin rounded-full border-2 border-line-strong border-t-foreground" />
          正在找合适的智能体…
        </p>
      ) : (
        <>
          <p className="px-3 pt-1.5 pb-0.5 text-[13px] text-muted-foreground">
            {result.error
              ? `推荐暂时不可用（${result.error}）`
              : result.items.length
                ? "或者先交给现成的智能体"
                : "市场里暂时没有直接对应的智能体"}
          </p>
          {file && (
            <p className="mx-3 mt-1.5 mb-1 rounded-md bg-surface-muted px-3 py-2 text-[13px] text-ink-tag">
              附件「{file.name}
              」会一起带过去：用设计器创建时交给设计器；交给现成的智能体时先传进会话的工作区，发第一条消息时一起交给它。
            </p>
          )}
          {result.items.map((a) => (
            <div
              key={a.id}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-surface-hover active:bg-surface-hover max-sm:flex-wrap"
            >
              <AgentAvatar id={a.id} icon={a.icon} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">交给「{a.name}」</p>
                <p className="line-clamp-2 text-xs leading-[1.6] text-muted-foreground">
                  {subline(a)}
                  {a.description ? `，${a.description}` : ""}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className={cn("max-sm:h-11 max-sm:w-full")}
                disabled={busy !== null}
                onClick={() =>
                  void start(a.id, {
                    mode: a.mine ? "own" : "market",
                    question: result.text,
                    name: a.name,
                    files: file ? [file] : undefined,
                  })
                }
              >
                {busy === "start" ? "创建中…" : "立即使用"}
              </Button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function subline(a: SuggestItem): string {
  if (a.mine)
    return `你建的智能体，${a.publishedVersion ? `已发布 v${a.publishedVersion}` : "还没发布"}`;
  const price = formatPerRun(a.avgCredits);
  return [a.author ? `${a.author} 发布` : "市场智能体", price].filter(Boolean).join("，");
}
