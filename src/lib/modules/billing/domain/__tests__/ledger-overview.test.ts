import { describe, expect, it } from "vitest";
import { billingMonthStarts, inflowSourceOf, monthLabel } from "../ledger-overview";
import { isReservedReference } from "../wallet";

describe("积分账目的月份与来源", () => {
  it("最近 n 个自然月(北京时间)的起点,旧的在前,跨年", () => {
    const now = Date.UTC(2026, 1, 15, 3); // 北京时间 2026-02-15
    const s = billingMonthStarts(now, 3);
    expect(s.map(monthLabel)).toEqual(["2025-12", "2026-01", "2026-02"]);
    // 北京时间 2 月 1 日 0 点 = UTC 1 月 31 日 16:00
    expect(s[2]).toBe(Date.UTC(2026, 0, 31, 16));
    expect(billingMonthStarts(now, 1).map(monthLabel)).toEqual(["2026-02"]);
    // UTC 1 月 31 日 17:00 已是北京时间 2 月:「本月」是 2 月
    expect(billingMonthStarts(Date.UTC(2026, 0, 31, 17), 1).map(monthLabel)).toEqual(["2026-02"]);
  });

  it("流入来源按流水引用区分", () => {
    expect(inflowSourceOf("package-order:o1")).toBe("order");
    expect(inflowSourceOf("batch:k")).toBe("batch");
    expect(inflowSourceOf("2b1c-uuid-idempotency")).toBe("manual");
  });

  it("人工发放、扣回的幂等键不能用系统流水的引用前缀(否则被算成订单或批量)", () => {
    for (const k of ["package-order:x", "batch:x", "run:x:0", "waive:r:0"]) {
      expect(isReservedReference(k)).toBe(true);
    }
    expect(isReservedReference("2b1c-uuid")).toBe(false);
    expect(isReservedReference("batch-2026")).toBe(false);
  });
});
