// 重连接口在事件总线(Redis)不可用时:不回「结局未知」,改由数据库终态收尾。

import type { AgentEvent } from "@/lib/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

let busReady: () => Promise<void> = async () => {};
const unsubscribe = vi.fn();
const subscribe = vi.fn(() => unsubscribe);
let result: { status: string; structured: unknown; finalText: string | null; error: unknown } = {
  status: "running",
  structured: null,
  finalText: null,
  error: null,
};

vi.mock("@/lib/container", () => ({
  getContainer: () => ({
    auth: {
      resolveWeb: async () => ({ type: "web", userId: "u" }),
      assertSessionAccess: async () => {},
    },
    bus: { ready: () => busReady(), subscribe },
    runs: {
      listBySession: async () => [{ id: "r1", status: "running" }],
      getResult: async () => result,
    },
  }),
}));

async function readAll(res: Response): Promise<{ events: AgentEvent[]; raw: string }> {
  const text = await res.text();
  const events = text
    .split("\n\n")
    .flatMap((f) => f.split("\n").filter((l) => l.startsWith("data:")))
    .map((l) => JSON.parse(l.slice(5)) as AgentEvent);
  return { events, raw: text };
}

describe("GET /api/sessions/{id}/events", () => {
  afterEach(() => {
    vi.useRealTimers();
    busReady = async () => {};
    subscribe.mockClear();
  });

  it("总线不可用:先说明看不到实时过程,再由数据库终态给出结局(不是「结局未知」)", async () => {
    vi.useFakeTimers();
    busReady = async () => {
      throw new Error("redis down");
    };
    result = { status: "running", structured: null, finalText: null, error: null };
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/api/sessions/s1/events?runId=r1"), {
      params: Promise.resolve({ id: "s1" }),
    });
    const reading = readAll(res);
    await vi.advanceTimersByTimeAsync(3_000);
    result = { status: "success", structured: null, finalText: "完成了", error: null };
    await vi.advanceTimersByTimeAsync(3_000);
    const { events } = await reading;
    expect(subscribe).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ kind: "status", state: "degraded" });
    expect(events.at(-1)).toMatchObject({ kind: "result", status: "success", summary: "完成了" });
  });

  it("长时间没有事件时写心跳注释行", async () => {
    vi.useFakeTimers();
    result = { status: "running", structured: null, finalText: null, error: null };
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/api/sessions/s1/events?runId=r1"), {
      params: Promise.resolve({ id: "s1" }),
    });
    const reading = readAll(res);
    await vi.advanceTimersByTimeAsync(15_000);
    result = { status: "success", structured: null, finalText: "ok", error: null };
    await vi.advanceTimersByTimeAsync(3_000);
    const { raw } = await reading;
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(raw).toContain(": ping\n\n");
  });

  it("客户端取消读取:立刻退订总线(不留着一条 Redis 读连接)", async () => {
    unsubscribe.mockClear();
    result = { status: "running", structured: null, finalText: null, error: null };
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/api/sessions/s1/events?runId=r1"), {
      params: Promise.resolve({ id: "s1" }),
    });
    const reader = res.body?.getReader();
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalled());
    await reader?.cancel();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
