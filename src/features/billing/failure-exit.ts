// 运行失败后给用户的出路:按失败原因分。纯逻辑,对话页、试聊与设计器共用。
//
// 【只认平台自己的中文原因】受理被拒的原文(REJECTION_MESSAGE)与钱包的「可用积分不足」,不按
// insufficient_* 这类英文词去猜 —— 失败摘要也可能是模型供应商的报错原文,供应商账户欠费时
// 同样带这类词,那不是用户充值能解决的。

import { REJECTION_MESSAGE } from "@/lib/modules/billing/domain/run-charge";

export type FailureExit =
  /** 积分不足 / 有欠款:去充值 */
  | { kind: "recharge" }
  /** 撞上月度上限或上限待重设:不是充值能解决的,说明找谁 */
  | { kind: "limit"; text: string }
  | null;

const has = (summary: string, code: keyof typeof REJECTION_MESSAGE) =>
  summary.includes(REJECTION_MESSAGE[code]);

export function failureExit(summary: string): FailureExit {
  if (/积分不足|积分欠款/.test(summary)) {
    return { kind: "recharge" };
  }
  if (has(summary, "key_limit_exceeded")) {
    return {
      kind: "limit",
      text: "这是这把 Key 的月度上限，不是余额不够：到「API Key」里调高上限，或等下月自动恢复",
    };
  }
  if (has(summary, "account_limit_exceeded")) {
    return {
      kind: "limit",
      text: "这是管理员给账号设的月度上限，不是余额不够：请联系管理员调整，或等下月自动恢复",
    };
  }
  if (has(summary, "account_limit_pending")) {
    // 不会随月份恢复,只能等管理员重新设置
    return { kind: "limit", text: "账号的月度上限需要管理员按积分重新设置，请联系管理员" };
  }
  return null;
}
