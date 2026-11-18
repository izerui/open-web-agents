import type { AgentEvent } from "@/lib/shared";
import { readEventStream } from "./event-stream";

/** 复用 SSE 游标重连:设计与业务对话共用同一个运行内核。 */
export async function followRun(args: {
  sessionId: string;
  runId: string;
  push: (event: AgentEvent) => void;
  signal: AbortSignal;
  initial?: ReadableStream<Uint8Array> | null;
}): Promise<void> {
  let cursor = "0-0";
  let done = false;
  /**
   * 这次连接游标前进了:说明运行在推进,重连次数从头算。
   * 只认游标:事件通道不可用时服务端每次连上都会先发一条不带游标的「看不到实时过程」,
   * 若把它也算作进展,运行一直不落终态时会无限重连
   */
  let progressed = false;
  let degradedShown = false;
  const onEvent = (event: AgentEvent) => {
    if (event.kind === "result") done = true;
    // 「看不到实时过程」每次重连都会再发一次,只显示一次
    if (event.kind === "status" && event.state === "degraded") {
      if (degradedShown) return;
      degradedShown = true;
    }
    args.push(event);
  };
  const onCursor = (id: string) => {
    if (id !== cursor) progressed = true;
    cursor = id;
  };
  if (args.initial) {
    try {
      await readEventStream(args.initial, onEvent, onCursor);
    } catch {
      if (args.signal.aborted) return;
    }
  }
  let lastError: unknown;
  for (let attempt = 0; !done && !args.signal.aborted && attempt <= 5; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(500 * 2 ** (attempt - 1), 4000)));
      if (args.signal.aborted) return;
    }
    try {
      const response = await fetch(
        `/api/sessions/${args.sessionId}/events?runId=${encodeURIComponent(args.runId)}&cursor=${encodeURIComponent(cursor)}`,
        { signal: args.signal, cache: "no-store" },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `重新连接运行失败(HTTP ${response.status})`);
      }
      if (!response.body) throw new Error("无响应流");
      progressed = false;
      await readEventStream(response.body, onEvent, onCursor);
      lastError = undefined;
    } catch (err) {
      if (args.signal.aborted) return;
      lastError = err;
    }
    // 【重连次数只数「连续白连」】长任务里连接被代理掐断是常事,只要每次重连都收到了新事件,
    // 就不该累计到上限后报「结局未知」;连续 5 次什么也没收到才放弃
    if (progressed) attempt = 0;
  }
  if (!done && !args.signal.aborted) {
    args.push({
      kind: "result",
      status: "unknown",
      runId: args.runId,
      summary: `连接中断${lastError instanceof Error ? `(${lastError.message})` : ""},运行可能仍在后台继续,请刷新查看`,
    });
  }
}
