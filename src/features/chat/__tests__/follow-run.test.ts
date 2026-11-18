import type { AgentEvent } from "@/lib/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followRun } from "../follow-run";

let nextId = 0;
/** ids:true 时每条事件带递增的游标(像总线正常时);false 像总线不可用时的降级事件 */
const sse = (events: AgentEvent[], ids = true) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        const enc = new TextEncoder();
        for (const e of events) {
          const idLine = ids ? `id: ${++nextId}-0\n` : "";
          c.enqueue(enc.encode(`${idLine}data: ${JSON.stringify(e)}\n\n`));
        }
        c.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );

const step: AgentEvent = { kind: "status", label: "进行中" };

describe("followRun:断线重连", () => {
  beforeEach(() => {
    nextId = 0;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("每次重连都收到新事件就一直跟下去,不会因累计次数报「结局未知」", async () => {
    vi.useFakeTimers();
    let n = 0;
    // 连续 8 次连接都只收到过程事件后被断开,第 9 次收到结局
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        ++n < 9 ? sse([step]) : sse([{ kind: "result", status: "success", runId: "r" }]),
      ),
    );
    const got: AgentEvent[] = [];
    const p = followRun({
      sessionId: "s",
      runId: "r",
      push: (e) => got.push(e),
      signal: new AbortController().signal,
    });
    await vi.runAllTimersAsync();
    await p;
    expect(got.at(-1)).toMatchObject({ kind: "result", status: "success" });
    expect(got.filter((e) => e.kind === "status")).toHaveLength(8);
  });

  it("连续多次什么也没收到才放弃,给出「连接中断」", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => sse([]));
    vi.stubGlobal("fetch", fetchMock);
    const got: AgentEvent[] = [];
    const p = followRun({
      sessionId: "s",
      runId: "r",
      push: (e) => got.push(e),
      signal: new AbortController().signal,
    });
    await vi.runAllTimersAsync();
    await p;
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(got.at(-1)).toMatchObject({ kind: "result", status: "unknown" });
  });

  it("总线不可用:每次连上只收到不带游标的「看不到实时过程」—— 不算进展,用完次数后给出结局未知;提示只显示一次", async () => {
    vi.useFakeTimers();
    const degraded: AgentEvent = { kind: "status", label: "事件通道不可用", state: "degraded" };
    const fetchMock = vi.fn(async () => sse([degraded], false));
    vi.stubGlobal("fetch", fetchMock);
    const got: AgentEvent[] = [];
    const p = followRun({
      sessionId: "s",
      runId: "r",
      push: (e) => got.push(e),
      signal: new AbortController().signal,
    });
    await vi.runAllTimersAsync();
    await p;
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(got.filter((e) => e.kind === "status")).toHaveLength(1);
    expect(got.at(-1)).toMatchObject({ kind: "result", status: "unknown" });
  });

  it("带上最后一个游标续读", async () => {
    vi.useFakeTimers();
    const urls: string[] = [];
    let n = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (u: string) => {
        urls.push(u);
        return ++n === 1 ? sse([step, step]) : sse([{ kind: "result", status: "success" }]);
      }),
    );
    const p = followRun({
      sessionId: "s",
      runId: "r",
      push: () => {},
      signal: new AbortController().signal,
    });
    await vi.runAllTimersAsync();
    await p;
    expect(urls[0]).toContain("cursor=0-0");
    expect(urls[1]).toContain("cursor=2-0");
  });
});
