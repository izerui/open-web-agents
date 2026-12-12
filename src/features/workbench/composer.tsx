"use client";

import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputHeader,
  type PromptInputMessage,
  PromptInputTextarea,
  usePromptInputAttachments,
} from "@/components/ai-elements/prompt-input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ArrowUp, Clock, File, Image, Paperclip, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ContextWindowMeter } from "./context-window-meter";

export interface SlashCommand {
  name: string;
  label: string;
  icon: React.ElementType;
  disabled?: boolean;
  run(): void;
}

export interface QueuedMessage {
  id: string;
  text: string;
  files: unknown[];
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function SlashMenu({
  commands,
  activeIndex,
  onSelect,
}: {
  commands: SlashCommand[];
  activeIndex: number;
  onSelect(command: SlashCommand): void;
}) {
  return (
    <div
      id="slash-commands"
      className="absolute bottom-full left-0 z-20 mb-1.5 w-[300px] max-w-full rounded-md border border-border bg-card p-1.5 text-foreground shadow-pop"
    >
      <p className="px-2.5 pt-1 pb-0.5 text-xs text-muted-foreground">
        命令，↑↓ 选择，回车执行，Esc 关闭
      </p>
      {commands.length === 0 && (
        <p className="px-2.5 py-2 text-xs text-muted-foreground">没有匹配的命令</p>
      )}
      {commands.map((command, index) => (
        <button
          key={command.name}
          type="button"
          aria-current={index === activeIndex ? "true" : undefined}
          disabled={command.disabled}
          className={cn(
            /* 原型 .slash div:5px 圆角,悬停浅底,当前项浅橙底深橙字 */
            "flex w-full items-center gap-2.5 rounded-xs px-2.5 py-2 text-left text-sm disabled:opacity-40",
            index === activeIndex
              ? "bg-surface-selected text-primary-hover"
              : "hover:bg-surface-hover active:bg-surface-hover-strong",
          )}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onSelect(command)}
        >
          <command.icon className="size-[15px] shrink-0" />
          <b className="w-16 shrink-0 font-mono font-semibold">/{command.name}</b>
          <span className="text-muted-foreground">{command.label}</span>
        </button>
      ))}
    </div>
  );
}

/** 已经在会话工作区里的附件(探索首页带来的):发消息时拼进附件清单,不再上传。移除只是不随消息发,文件仍在工作区 */
function WorkspaceAttachmentChips({
  files,
  onRemove,
}: {
  files: readonly string[];
  onRemove: (name: string) => void;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="已在工作区的附件">
      {files.map((name) => (
        <li
          key={name}
          title="已在工作区，发送时一起交给智能体"
          className="inline-flex h-[22px] items-center gap-1 rounded-chip border border-border pr-0.5 pl-2 text-xs text-muted-foreground"
        >
          <File className="size-3" />
          <span className="max-w-48 truncate">{name}</span>
          <button
            type="button"
            aria-label={`不随消息发送 ${name}`}
            onClick={() => onRemove(name)}
            className="flex size-[18px] items-center justify-center rounded-full hover:bg-line-strong"
          >
            <X className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function AttachmentChips() {
  const { files, remove } = usePromptInputAttachments();
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="待发送的附件">
      {files.map((file) => (
        <li
          key={file.id}
          className="inline-flex h-[22px] items-center gap-1 rounded-chip border border-border pr-0.5 pl-2 text-xs text-muted-foreground"
        >
          {file.mediaType?.startsWith("image/") ? (
            <Image className="size-3" />
          ) : (
            <File className="size-3" />
          )}
          <span className="max-w-48 truncate">{file.filename ?? "附件"}</span>
          <button
            type="button"
            aria-label={`移除附件 ${file.filename ?? ""}`}
            onClick={() => remove(file.id)}
            className="flex size-[18px] items-center justify-center rounded-full hover:bg-line-strong"
          >
            <X className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 添加附件:先弹一个小菜单说明大小上限与拖放,再打开系统选择框 */
function AttachButton({ disabled }: { disabled: boolean }) {
  const { openFileDialog } = usePromptInputAttachments();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium whitespace-nowrap text-ink-secondary transition-[color,background-color,scale] hover:bg-surface-hover hover:text-foreground active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 max-md:size-11 max-md:justify-center max-md:px-0"
        >
          <Paperclip className="size-[15px]" />
          <span className="max-md:sr-only">添加图片或文件</span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-[250px] p-1.5">
        <p className="px-2.5 pt-1.5 pb-0.5 text-xs text-muted-foreground">单个文件不超过 10MB</p>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            openFileDialog();
          }}
          className="flex w-full items-center gap-2 rounded-xs px-2.5 py-2 text-left text-sm transition-colors hover:bg-surface-hover active:bg-surface-hover-strong max-md:min-h-11"
        >
          <Image className="size-[15px]" />
          添加图片或文件
        </button>
        <p className="px-2.5 pt-1.5 pb-0.5 text-xs text-muted-foreground">
          也可以把文件直接拖进窗口
        </p>
      </PopoverContent>
    </Popover>
  );
}

/**
 * 输入框:白色大圆角;附件、上下文用量、发送 / 停止;斜杠命令;运行中可继续补充(交给运行中的智能体或排队)。
 */
export function Composer({
  input,
  onInputChangeAction,
  running,
  blocked,
  placeholder,
  onSubmitAction,
  onStopAction,
  commands,
  queued,
  onUnqueueAction,
  contextUsed,
  totalProcessed,
  workspaceFiles = [],
  onRemoveWorkspaceFileAction = () => {},
}: {
  input: string;
  onInputChangeAction: (value: string) => void;
  running: boolean;
  /** 不能发送(没有可用智能体、历史没读到、已归档) */
  blocked: boolean;
  placeholder: string;
  onSubmitAction: (message: PromptInputMessage) => void | Promise<void>;
  onStopAction: () => void;
  commands: SlashCommand[];
  queued: QueuedMessage[];
  onUnqueueAction: (id: string) => void;
  contextUsed: number;
  totalProcessed: number | null;
  /** 已在工作区、随下一条消息发出的附件(探索首页带来的) */
  workspaceFiles?: readonly string[];
  onRemoveWorkspaceFileAction?: (name: string) => void;
}) {
  const [slashIndex, setSlashIndex] = useState(0);
  /** Esc 只关菜单、不清空输入;再改输入时菜单重新出现 */
  const [slashDismissed, setSlashDismissed] = useState(false);
  const slashOpen = /^\/[^\s]*$/.test(input) && !slashDismissed;
  const query = slashOpen ? input.slice(1).toLocaleLowerCase() : "";
  const matching = slashOpen ? commands.filter((c) => c.name.startsWith(query)) : [];
  const active = Math.min(slashIndex, Math.max(0, matching.length - 1));
  const select = (command: SlashCommand) => {
    if (command.disabled) return;
    onInputChangeAction("");
    setSlashIndex(0);
    command.run();
  };

  return (
    <div className="shrink-0">
      {queued.length > 0 && (
        <div className="mx-5 mb-2 rounded-lg border border-border bg-surface-subtle px-2 py-1.5 max-md:mx-3">
          <p className="flex items-center gap-1.5 px-1.5 pt-0.5 pb-1 text-[12.5px] text-muted-foreground">
            <Clock className="size-3.5" />
            排队 {queued.length}，本轮结束后按顺序发送
          </p>
          <ul aria-label="排队中的消息">
            {queued.map((q) => (
              <li
                key={q.id}
                className="flex items-center gap-2 rounded-sm px-1.5 py-[5px] text-sm transition-colors hover:bg-surface-hover"
              >
                <span className="min-w-0 flex-1 truncate">{q.text}</span>
                {q.files.length > 0 && (
                  <span className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-chip border border-border px-2 text-xs text-muted-foreground">
                    <Paperclip className="size-3" />
                    {q.files.length} 个附件
                  </span>
                )}
                <button
                  type="button"
                  aria-label="取消这条排队消息"
                  onClick={() => onUnqueueAction(q.id)}
                  className="flex size-[26px] shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover-strong hover:text-foreground max-md:size-11"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="relative mx-5 mb-4 max-md:mx-3 max-md:mb-3">
        {slashOpen && <SlashMenu commands={matching} activeIndex={active} onSelect={select} />}
        <PromptInput
          globalDrop
          multiple
          maxFileSize={MAX_UPLOAD_BYTES}
          onError={(err) => {
            toast.error(
              err.code === "max_file_size"
                ? "文件超过 10MB，没有添加"
                : err.code === "max_files"
                  ? "附件太多了"
                  : "这个文件不能添加",
            );
          }}
          onSubmit={onSubmitAction}
          className="[&_[data-slot=input-group]]:h-auto [&_[data-slot=input-group]]:rounded-2xl [&_[data-slot=input-group]]:border-border [&_[data-slot=input-group]]:bg-card [&_[data-slot=input-group]]:shadow-none"
        >
          <PromptInputHeader className="px-3.5 pt-2.5 pb-0 empty:hidden">
            <AttachmentChips />
            <WorkspaceAttachmentChips
              files={workspaceFiles}
              onRemove={onRemoveWorkspaceFileAction}
            />
          </PromptInputHeader>
          <PromptInputBody>
            <PromptInputTextarea
              aria-label="消息"
              className="min-h-14 pt-3 pr-3 pb-2.5 pl-4 text-[14.5px] leading-[1.55] max-md:text-base md:text-[14.5px]"
              value={input}
              onChange={(event) => {
                onInputChangeAction(event.target.value);
                setSlashIndex(0);
                setSlashDismissed(false);
              }}
              onKeyDown={(event) => {
                if (!slashOpen) return;
                if (event.key === "Escape") {
                  event.preventDefault();
                  setSlashDismissed(true);
                  return;
                }
                if (matching.length === 0) return;
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setSlashIndex((index) => (index + 1) % matching.length);
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setSlashIndex((index) => (index - 1 + matching.length) % matching.length);
                } else if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  const command = matching[active];
                  if (command) select(command);
                }
              }}
              disabled={blocked}
              placeholder={placeholder}
            />
          </PromptInputBody>
          <PromptInputFooter className="gap-2 pt-1 pr-2.5 pb-2 pl-3.5 font-normal">
            <AttachButton disabled={blocked} />
            <ContextWindowMeter
              usedTokens={contextUsed}
              maxTokens={200_000}
              totalProcessed={totalProcessed}
            />
            <span className="min-w-0 flex-1 truncate text-right text-xs font-normal text-muted-foreground max-md:hidden">
              {running ? "回车追加，Shift+回车换行" : "回车发送，Shift+回车换行"}
            </span>
            <span className="flex-1 md:hidden" />
            {running && (
              <button
                type="button"
                aria-label="停止运行"
                title="停止这一轮"
                onClick={onStopAction}
                className="flex size-[34px] shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs transition-[background-color,scale] hover:bg-primary-hover active:scale-[0.97] max-md:size-11"
              >
                {/* 原型 stop 图标:描边圆角小方块 */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="size-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.7}
                  strokeLinejoin="round"
                >
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                </svg>
              </button>
            )}
            <button
              type="submit"
              aria-label={running ? "追加消息" : "发送消息"}
              title={running ? "交给正在运行的智能体" : "发送"}
              disabled={blocked}
              className="flex size-[34px] shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs transition-[background-color,opacity,scale] hover:bg-primary-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-primary disabled:active:scale-100 max-md:size-11"
            >
              <ArrowUp className="size-4" strokeWidth={2} />
            </button>
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
