import { describe, expect, it } from "vitest";
import { formatShortTime, formatTime } from "../format-time";

// 全站时间统一 MM-DD HH:mm(跨年加年份),不跟浏览器语言走 —— 英文浏览器里曾显示成 11/12/2026, 11:56 PM
describe("formatTime", () => {
  const now = new Date(2026, 10, 13, 9, 30).getTime();

  it("同一年:MM-DD HH:mm", () => {
    expect(formatTime(new Date(2026, 10, 10, 3, 5).getTime(), now)).toBe("11-10 03:05");
  });

  it("跨年:YYYY-MM-DD HH:mm", () => {
    expect(formatTime(new Date(2025, 0, 2, 14, 0).getTime(), now)).toBe("2025-01-02 14:00");
  });

  it("非法输入返回破折号,不抛错", () => {
    expect(formatTime(Number.NaN, now)).toBe("—");
  });
});

// 列表里的短时间(原型最近会话:14:20 / 昨天 / 11-07)
describe("formatShortTime", () => {
  const now = new Date(2026, 10, 13, 0, 30).getTime();
  it("今天写时分", () => {
    expect(formatShortTime(new Date(2026, 10, 13, 0, 5).getTime(), now)).toBe("00:05");
  });
  it("凌晨看昨晚的算昨天,不按 24 小时", () => {
    expect(formatShortTime(new Date(2026, 10, 12, 23, 50).getTime(), now)).toBe("昨天");
  });
  it("更早写月-日,跨年带年份", () => {
    expect(formatShortTime(new Date(2026, 10, 7, 9, 0).getTime(), now)).toBe("11-07");
    expect(formatShortTime(new Date(2025, 11, 30, 9, 0).getTime(), now)).toBe("2025-12-30");
  });
  it("非法输入返回破折号", () => {
    expect(formatShortTime(Number.NaN, now)).toBe("—");
  });
});
