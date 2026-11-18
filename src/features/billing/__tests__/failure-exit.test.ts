import { REJECTION_MESSAGE } from "@/lib/modules/billing/domain/run-charge";
import { describe, expect, it } from "vitest";
import { failureExit } from "../failure-exit";

describe("failureExit:失败卡片按原因给出路", () => {
  it("积分不足、欠款 → 去充值", () => {
    expect(failureExit(REJECTION_MESSAGE.insufficient_balance)).toEqual({ kind: "recharge" });
    expect(failureExit(REJECTION_MESSAGE.outstanding_debt)).toEqual({ kind: "recharge" });
    // 运行被拒时摘要带前缀
    expect(failureExit(`发起运行失败：${REJECTION_MESSAGE.insufficient_balance}`)).toEqual({
      kind: "recharge",
    });
  });

  it("月度上限 → 说明不是余额问题、找谁调", () => {
    expect(failureExit(REJECTION_MESSAGE.account_limit_exceeded)).toMatchObject({
      kind: "limit",
      text: expect.stringContaining("联系管理员"),
    });
    // 上限待重设不会随月份恢复,不能叫人等下月
    const pending = failureExit(REJECTION_MESSAGE.account_limit_pending);
    expect(pending).toMatchObject({ kind: "limit", text: expect.stringContaining("联系管理员") });
    expect(pending && "text" in pending ? pending.text : "").not.toContain("下月");
    expect(failureExit(REJECTION_MESSAGE.key_limit_exceeded)).toMatchObject({
      kind: "limit",
      text: expect.stringContaining("API Key"),
    });
  });

  it("模型供应商的报错带 insufficient_* 之类的词:不当成平台积分不足", () => {
    expect(failureExit("Anthropic API error: insufficient_balance on account")).toBeNull();
    expect(failureExit("insufficient_credits")).toBeNull();
    expect(failureExit("outstanding_debt")).toBeNull();
  });

  it("其它失败没有额外出路", () => {
    expect(failureExit("模型调用超时")).toBeNull();
    expect(failureExit("")).toBeNull();
  });
});
