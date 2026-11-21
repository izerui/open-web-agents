// 积分账目汇总(管理员):积分从哪来、到哪去、还剩多少、还欠多少。纯逻辑与形状,零 IO。
//
// 【口径】全部取自资金流水(只追加,与钱包同一事务写入),按北京时间的自然月归属 —— 与月度上限同一口径(见 run-charge.ts):
// - 流入:购买到账(订单)、人工发放、批量发放(按流水引用区分,见 features/billing/ledger-note.ts)
// - 消耗:运行结算的实扣,减去自动退还的多扣
// - 扣回:管理员从账户扣回的积分
// - 免除:管理员免掉的运行欠额(不动余额,只留痕)
// 未消耗余额与欠款是此刻的快照,不分月。

import { billingMonthAt, billingMonthLabel } from "./run-charge";

export interface LedgerMonth {
  /** 该月第一天 0 点(北京时间,毫秒时间戳) */
  since: number;
  /** "2026-11" */
  label: string;
  inflow: { order: string; manual: string; batch: string };
  consumed: string;
  debited: string;
  waived: string;
}

export interface LedgerOverview {
  /** 新的在前 */
  months: LedgerMonth[];
  /** 此刻全平台账户的可用合计与冻结合计 */
  available: string;
  reserved: string;
  /** 此刻还欠着的欠额合计,与欠款的账号数 */
  owed: string;
  owingAccounts: number;
}

/** 一次最多看多少个月 */
export const LEDGER_MAX_MONTHS = 24;

/** 最近 n 个自然月(北京时间)的起点,旧的在前;最后一个是 now 所在的月 */
export function billingMonthStarts(now: number, n: number): number[] {
  const label = billingMonthLabel(now);
  const y = Number(label.slice(0, 4));
  const m = Number(label.slice(5)) - 1;
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(billingMonthAt(y, m - i));
  return out;
}

/** "2026-11"(北京时间) */
export function monthLabel(since: number): string {
  return billingMonthLabel(since);
}

/** 流入来源:按流水引用区分(订单 package-order:、批量 batch:,其余人工发放的引用是幂等键) */
export type InflowSource = keyof LedgerMonth["inflow"];

export function inflowSourceOf(reference: string): InflowSource {
  if (reference.startsWith("package-order:")) return "order";
  if (reference.startsWith("batch:")) return "batch";
  return "manual";
}
