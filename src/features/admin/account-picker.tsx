"use client";

// 账号选择器(管理端):点开是一个搜索框,按邮箱边输边找(GET /api/admin/accounts/lookup?q=)。
// 曾经是一个列出「最新 500 个账号」的下拉框:账号多了以后老账号选不到,也不好找。

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { cn } from "@/lib/utils";
import { Check, ChevronsUpDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface PickedAccount {
  id: string;
  email: string;
  disabled?: boolean;
}

export function AccountPicker({
  id,
  value,
  label,
  onChange,
  allLabel,
  ariaLabel,
  disabled,
  className,
}: {
  /** 触发按钮的 id(给外面的 <label htmlFor> 用) */
  id?: string;
  /** 选中的账号 id;没选为 "" */
  value: string;
  /** 选中账号的显示名(邮箱);还不知道时显示 id */
  label?: string;
  /** 选中一个账号;给了 allLabel 时选「全部」回 null */
  onChange: (account: PickedAccount | null) => void;
  /** 用作筛选时的「全部」项文字(如「全部账号」);不给就没有这一项 */
  allLabel?: string;
  /** 旁边没有可见标签时给读屏用的名字 */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PickedAccount[] | null>(null);
  const [error, setError] = useState("");
  const seq = useRef(0);

  // 边输边找:停顿 250ms 再查;慢的旧响应不覆盖新的
  useEffect(() => {
    if (!open) return;
    const mine = ++seq.current;
    const timer = setTimeout(
      () => {
        fetchJson<{ accounts: PickedAccount[] }>(
          `/api/admin/accounts/lookup?q=${encodeURIComponent(q.trim())}`,
        ).then(
          (d) => {
            if (mine !== seq.current) return;
            setItems(d.accounts);
            setError("");
          },
          (e) => {
            if (mine === seq.current) setError(errorText(e));
          },
        );
      },
      q ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [q, open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          data-account-id={value}
          disabled={disabled}
          className={cn("justify-between font-normal", className)}
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value ? label || value : (allLabel ?? "选择账号")}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      {/* 原型 admin-ops .menu.op-pm:最窄 300px;搜索行 42px;列表最高 280px、四周 4px */}
      <PopoverContent align="start" className="w-[--radix-popover-trigger-width] min-w-[300px] p-0">
        {/* 服务端已按邮箱筛过,不再用 cmdk 自带的本地过滤 */}
        <Command shouldFilter={false}>
          <CommandInput
            wrapperClassName="h-[42px]"
            placeholder="输入邮箱查找"
            value={q}
            onValueChange={setQ}
          />
          <CommandList className="max-h-[280px] p-1">
            {error ? (
              <p className="px-3 py-4 text-sm text-destructive">{error}</p>
            ) : items === null ? (
              <p className="px-3 py-4 text-sm text-muted-foreground">载入中…</p>
            ) : (
              <CommandEmpty>没有匹配的账号</CommandEmpty>
            )}
            {!error && allLabel && !q.trim() && (
              <CommandItem
                value="__all__"
                onSelect={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                <Check className={cn("size-4", value ? "opacity-0" : "opacity-100")} />
                {allLabel}
              </CommandItem>
            )}
            {!error &&
              items?.map((a) => (
                <CommandItem
                  key={a.id}
                  value={a.id}
                  onSelect={() => {
                    onChange(a);
                    setOpen(false);
                    setQ("");
                  }}
                >
                  <Check className={cn("size-4", a.id === value ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{a.email}</span>
                  {a.disabled && (
                    <span className="ml-auto text-xs text-muted-foreground">已停用</span>
                  )}
                </CommandItem>
              ))}
          </CommandList>
          {!error && items && items.length >= 20 && (
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              只列出最近注册的 20 个匹配账号，输入更完整的邮箱缩小范围
            </p>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * 只知道账号 id(比如从链接 ?actor= 进来)时查出邮箱给选择器显示;known 是已经知道的邮箱。
 */
export function useAccountEmail(id: string, known?: string): string | undefined {
  const [found, setFound] = useState<{ id: string; email: string } | null>(null);
  useEffect(() => {
    if (!id || known) return;
    let alive = true;
    fetchJson<{ accounts: PickedAccount[] }>(
      `/api/admin/accounts/lookup?id=${encodeURIComponent(id)}`,
    ).then(
      (d) => {
        const a = d.accounts[0];
        if (alive && a) setFound({ id: a.id, email: a.email });
      },
      // 查不到就显示 id,不影响筛选本身
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [id, known]);
  return known ?? (found?.id === id ? found.email : undefined);
}
