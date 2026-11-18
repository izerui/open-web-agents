import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startHeartbeat } from "../sse-heartbeat";

describe("startHeartbeat:SSE 空闲时写注释行,防代理掐断", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("每 15 秒写一行注释;停止后不再写", () => {
    const writes: string[] = [];
    const stop = startHeartbeat((c) => {
      writes.push(c);
      return true;
    });
    vi.advanceTimersByTime(14_999);
    expect(writes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(writes).toEqual([": ping\n\n"]);
    vi.advanceTimersByTime(30_000);
    expect(writes).toHaveLength(3);
    stop();
    vi.advanceTimersByTime(60_000);
    expect(writes).toHaveLength(3);
  });

  it("连接已关(write 返回 false)时自己停", () => {
    const write = vi.fn(() => false);
    startHeartbeat(write, 1000);
    vi.advanceTimersByTime(5000);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
