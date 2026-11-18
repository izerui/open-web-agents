import { startHeartbeat } from "@/app/api/_lib/sse-heartbeat";
import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import { topicOf } from "@/lib/modules/run/application/orchestrator";
import { watchTerminal } from "@/lib/modules/run/application/terminal-watch";
import type { AgentEvent } from "@/lib/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 重新挂上正在执行的运行。Redis Stream ID 直接作为 SSE id,客户端可通过
 * Last-Event-ID 或 cursor 查询参数从任意 Web 实例继续读取。
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { bus, auth, runs } = getContainer();

  try {
    const principal = await auth.resolveWeb(req);
    await auth.assertSessionAccess(principal, id);
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }

  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return Response.json({ error: "invalid request URL" }, { status: 400 });
  }
  const requestedRunId = url.searchParams.get("runId") ?? undefined;
  const cursor = req.headers.get("Last-Event-ID") ?? url.searchParams.get("cursor") ?? "0-0";
  const rows = await runs.listBySession(id);
  const selected = requestedRunId
    ? rows.filter((run) => run.id === requestedRunId)
    : rows.filter((run) => run.status === "pending" || run.status === "running");

  if (selected.length === 0) {
    return Response.json({ error: "run not found" }, { status: 404 });
  }

  const encoder = new TextEncoder();
  /** 收流并退订;客户端取消读取时也走它 */
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const pending = new Set(selected.map((run) => run.id));
      const subscriptions: (() => void)[] = [];

      const write = (chunk: string) => {
        if (closed) return false;
        try {
          controller.enqueue(encoder.encode(chunk));
          return true;
        } catch {
          finish();
          return false;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        for (const unsubscribe of subscriptions) unsubscribe();
        try {
          controller.close();
        } catch {
          // 客户端已断开。
        }
      };
      const send = (event: AgentEvent, eventId?: string) => {
        const idLine = eventId ? `id: ${eventId}\n` : "";
        write(`${idLine}data: ${JSON.stringify(event)}\n\n`);
      };

      cleanup = finish;
      subscriptions.push(startHeartbeat(write));
      req.signal.addEventListener("abort", finish, { once: true });

      // 总线(Redis)不可用时不回「结局未知」:看不到实时过程,结局仍由数据库终态送达
      const busUsable = await Promise.resolve(bus.ready?.()).then(
        () => true,
        () => false,
      );
      if (closed) return;
      if (!busUsable) {
        send({
          kind: "status",
          label: "事件通道不可用:看不到实时过程,运行结束后会显示结果",
          state: "degraded",
        });
      }
      for (const run of selected) {
        const settleRun = () => {
          pending.delete(run.id);
          if (pending.size === 0) finish();
        };
        if (busUsable) {
          try {
            subscriptions.push(
              bus.subscribe(
                topicOf(id, run.id),
                (event, eventId) => {
                  send(event, eventId);
                  if (event.kind === "result") settleRun();
                },
                { afterId: cursor },
              ),
            );
          } catch {
            // 订阅失败同样只靠数据库终态收尾
          }
        }
        // 事件流过期(24h)、终态事件丢失或总线不可用时,由数据库终态收尾,而不是让连接一直挂着
        subscriptions.push(
          watchTerminal(runs, run.id, (e) => {
            if (!pending.has(run.id)) return;
            send(e);
            settleRun();
          }),
        );
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
