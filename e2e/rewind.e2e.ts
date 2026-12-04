// 验证回退接口的受理与持久化。历史由测试显式准备,不依赖 SDK 失败时碰巧留下的消息。
// SDK 是否按消息边界恢复上下文,由 scripts/sdk-probe/rewind-e2e.ts 验证。

import { randomUUID } from "node:crypto";
import { createConnection } from "mysql2/promise";
import { beforeAll, describe, expect, it } from "vitest";
import { type Client, newUser, serverUp } from "./client";

type Run = { id: string; parentRunId?: string; resumeAnchor?: string; resumeAt?: string };

describe("从某一轮重来(rewind)", () => {
  let owner: Client;
  let agentId: string;
  const databaseUrl = process.env.OWA_E2E_DATABASE_URL;

  beforeAll(async () => {
    if (!databaseUrl || new URL(databaseUrl).pathname !== "/owa_test") {
      throw new Error("rewind e2e 需要 OWA_E2E_DATABASE_URL 指向 owa_test");
    }
    if (!(await serverUp())) throw new Error("e2e 需要一个跑着的服务");
    owner = await newUser("rewind");
    const agent = await owner.post<{ agent: { id: string } }>("/api/agents", {
      name: "rewind",
      config: { systemPrompt: "p", model: "sonnet" },
    });
    expect(agent.status).toBe(201);
    agentId = agent.body.agent.id;
  });

  async function history(withRange: boolean, previousStatus = "success") {
    const session = await owner.post<{ session: { id: string } }>("/api/sessions", { agentId });
    expect(session.status).toBe(201);
    const sessionId = session.body.session.id;
    const firstId = randomUUID();
    const secondId = randomUUID();
    const sdkSessionId = randomUUID();
    const lastUuid = randomUUID();
    const db = await createConnection(databaseUrl as string);
    try {
      // 只插入本用例刚建会话的终态历史,worker 不会认领这些记录。
      await db.execute(
        `INSERT INTO runs
          (id, session_id, status, prompt, sdk_session_id, transcript_first_uuid,
           transcript_last_uuid, created_at)
         VALUES (?, ?, ?, '第一轮', ?, ?, ?, ?)`,
        [
          firstId,
          sessionId,
          previousStatus,
          sdkSessionId,
          withRange ? randomUUID() : null,
          withRange ? lastUuid : null,
          new Date(Date.now() - 2000),
        ],
      );
      await db.execute(
        `INSERT INTO runs (id, session_id, status, prompt, resume_anchor, created_at)
         VALUES (?, ?, 'failed', '第二轮', ?, ?)`,
        [secondId, sessionId, sdkSessionId, new Date(Date.now() - 1000)],
      );
    } finally {
      await db.end();
    }
    return { sessionId, firstId, secondId, sdkSessionId, lastUuid };
  }

  it("重来首轮:受理并保存从零开始的分支", async () => {
    const h = await history(true);
    const r = await owner.post<{ runId: string }>(`/api/sessions/${h.sessionId}/branch`, {
      fromRunId: h.firstId,
      mode: "rewind",
      prompt: "重来第一轮",
    });
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ mode: "rewind", resumeAnchor: null });
    const list = await owner.get<{ runs: Run[] }>(`/api/sessions/${h.sessionId}/branch`);
    expect(list.status).toBe(200);
    const saved = list.body.runs.find((run) => run.id === r.body.runId);
    expect(saved).toMatchObject({ parentRunId: h.firstId });
    expect(saved?.resumeAnchor).toBeUndefined();
    expect(saved?.resumeAt).toBeUndefined();
  });

  it("前一轮有消息范围:保存精确回退位置,不用最新会话状态替代", async () => {
    const h = await history(true);
    const r = await owner.post<{ runId: string }>(`/api/sessions/${h.sessionId}/branch`, {
      fromRunId: h.secondId,
      mode: "rewind",
      prompt: "重来第二轮",
    });
    expect(r.status).toBe(202);
    // POST 只返回受理结果;回退消息位置通过运行列表核对实际持久化值。
    const list = await owner.get<{ runs: Run[] }>(`/api/sessions/${h.sessionId}/branch`);
    expect(list.status).toBe(200);
    expect(list.body.runs.find((run) => run.id === r.body.runId)).toMatchObject({
      parentRunId: h.secondId,
      resumeAnchor: h.sdkSessionId,
      resumeAt: h.lastUuid,
    });
  });

  it.each(["success", "failed"])("前一轮为 %s 且没有消息范围:409,不新增运行", async (status) => {
    const h = await history(false, status);
    const r = await owner.post(`/api/sessions/${h.sessionId}/branch`, {
      fromRunId: h.secondId,
      mode: "rewind",
      prompt: "不可定位的回退",
    });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "rewind_unavailable" });
    const list = await owner.get<{ runs: Run[] }>(`/api/sessions/${h.sessionId}/branch`);
    expect(list.status).toBe(200);
    expect(list.body.runs.map((run) => run.id).sort()).toEqual([h.firstId, h.secondId].sort());
  });
});
