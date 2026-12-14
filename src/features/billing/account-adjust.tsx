"use client";

// 账户更正(管理员):扣回积分、免除欠款。都必须写说明,记入流水与审计;先确认再执行。
//   POST /api/billing/debits      Idempotency-Key + { accountId, credits, reason } → 扣回(不能扣成负数)
//   POST /api/billing/debts/waive Idempotency-Key + { accountId, reason } → 免除这个账号全部欠款(409 no_debt)
// 两者都按内容复用请求编号:失败后原样重试是同一次操作,不会重复扣,免除的审计也能补上

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { creditsAmount } from "@/lib/modules/billing/domain/credits-display";
import { parseCredits } from "@/lib/modules/capabilities/domain/catalog";
import { useRef, useState } from "react";
import { toast } from "sonner";

type Mode = "debit" | "waive";

export function AccountAdjust({
  accountId,
  email,
  availableMicro,
  owedMicro,
  onDone,
}: {
  accountId: string;
  email: string;
  /** 可用余额(微积分);没读到为 undefined */
  availableMicro?: string;
  /** 欠款合计(微积分) */
  owedMicro: string;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [credits, setCredits] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const owing = BigInt(owedMicro) > 0n;

  function open(m: Mode) {
    setMode(m);
    setStep("edit");
    setCredits("");
    setReason("");
    setError("");
  }

  function review() {
    setError("");
    if (mode === "debit") {
      let micro: bigint;
      try {
        micro = BigInt(parseCredits(credits.trim()));
      } catch {
        return setError("填大于零的积分数");
      }
      if (micro <= 0n) return setError("填大于零的积分数");
      if (availableMicro !== undefined && micro > BigInt(availableMicro)) {
        return setError(`最多能扣回 ${creditsAmount(availableMicro)}（冻结中的不能扣）`);
      }
    }
    if (!reason.trim()) return setError("请写明原因，会记入流水与操作日志");
    setStep("confirm");
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const payload = JSON.stringify(
        mode === "debit"
          ? { accountId, credits: credits.trim(), reason: reason.trim() }
          : { accountId, reason: reason.trim() },
      );
      const sig = `${mode}:${payload}`;
      if (attempt.current?.payload !== sig) {
        attempt.current = { payload: sig, key: crypto.randomUUID() };
      }
      const headers = {
        "Content-Type": "application/json",
        "Idempotency-Key": attempt.current.key,
      };
      if (mode === "debit") {
        const r = await fetchJson<{ replayed: boolean }>("/api/billing/debits", {
          method: "POST",
          headers,
          body: payload,
        });
        toast.success(r.replayed ? "原请求已处理，未重复扣回" : "已扣回");
      } else {
        const r = await fetchJson<{ runs: number; totalMicroCredits: string; replayed: boolean }>(
          "/api/billing/debts/waive",
          { method: "POST", headers, body: payload },
        );
        const what = `${r.runs} 笔运行共 ${creditsAmount(r.totalMicroCredits)} 积分欠款`;
        toast.success(r.replayed ? `原请求已处理：已免除${what}` : `已免除 ${what}`);
      }
      attempt.current = null;
      setMode(null);
      onDone();
    } catch (e) {
      setError(errorText(e));
      setStep("edit");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "debit" ? "扣回积分" : "免除欠款";
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3">
        <span className="mr-auto text-xs text-muted-foreground">更正（需写原因，记入流水）</span>
        <Button size="sm" variant="outline" onClick={() => open("debit")}>
          扣回积分
        </Button>
        <Button size="sm" variant="outline" disabled={!owing} onClick={() => open("waive")}>
          免除欠款
        </Button>
      </div>
      <Dialog open={mode !== null} onOpenChange={(o) => !o && !busy && setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{step === "confirm" ? `确认${title}` : title}</DialogTitle>
            <DialogDescription>
              {mode === "debit"
                ? "从可用余额里扣回（误发、线下退款等）。冻结中的不能扣，不会扣成负数。"
                : `把这个账号此刻欠着的积分全部免掉（刚才读到的是 ${creditsAmount(owedMicro)}，以执行时为准）：这些欠款不再补扣，余额不变，账号可以继续发起运行。`}
            </DialogDescription>
          </DialogHeader>
          {step === "edit" ? (
            <form
              noValidate
              className="grid gap-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                review();
              }}
            >
              {mode === "debit" && (
                <Input
                  aria-label="扣回积分数"
                  placeholder={
                    availableMicro !== undefined
                      ? `积分数，最多 ${creditsAmount(availableMicro)}`
                      : "积分数"
                  }
                  inputMode="decimal"
                  value={credits}
                  onChange={(e) => setCredits(e.target.value)}
                />
              )}
              <Input
                aria-label={`${title}原因`}
                placeholder={
                  mode === "debit" ? "原因，例如 误发了 100 积分" : "原因，例如 线上故障导致的费用"
                }
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              {error && (
                // 原型 .ab-err:12px 红字
                <p aria-live="assertive" className="text-xs text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setMode(null)}>
                  取消
                </Button>
                <Button type="submit">下一步</Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">账号</dt>
                  <dd className="break-all">{email}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{mode === "debit" ? "扣回" : "免除"}</dt>
                  <dd className="font-mono text-lg">
                    {mode === "debit"
                      ? `${credits.trim()} 积分`
                      : `全部欠款（刚才读到 ${creditsAmount(owedMicro)} 积分）`}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">原因</dt>
                  <dd className="break-words">{reason.trim()}</dd>
                </div>
              </dl>
              <DialogFooter>
                <Button variant="outline" disabled={busy} onClick={() => setStep("edit")}>
                  返回修改
                </Button>
                <Button variant="destructive" disabled={busy} onClick={() => void submit()}>
                  {busy ? "处理中…" : `确认${title}`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
