import { expect, it } from "vitest";
import { Client, newAdmin, newUser } from "./client";

// Opt in on an isolated test database with a working, billable model.
it.skipIf(process.env.OWA_LIVE_RECEIPT !== "1")(
  "审核前后，市场对话与使用者的 API 按同一份报销规则执行",
  async () => {
    if (!new URL(process.env.OWA_E2E_DATABASE_URL ?? "").pathname.startsWith("/owa_test_"))
      throw new Error("需要独立验收库");
    const { admin, restore } = await newAdmin("receipt-review");
    try {
      const owner = await newUser("receipt-author");
      const customer = await newUser("receipt-user");
      const api = new Client("receipt-api");
      const receipt = "差旅报销单，金额 6000 元。";
      let agentId: string | undefined;
      let caseId: string | undefined;
      let key = "";
      for (const limit of [10000, 5000]) {
        const saved = await owner.post<{ agent: { id: string } }>("/api/agents", {
          id: agentId,
          name: "报销审核助手",
          config: {
            model: "sonnet",
            systemPrompt: `你审核报销单。金额超过 ${limit} 元只回复“需要主管审批”，否则只回复“直接报销”。`,
          },
        });
        expect(saved.status).toBe(201);
        agentId = saved.body.agent.id;
        const base = `/api/agents/${agentId}`;
        const expected = limit === 10000 ? "直接报销" : "需要主管审批";
        const body = { name: "差旅 6000 元", input: receipt, assertions: { contains: [expected] } };
        if (caseId)
          expect((await owner.put(`${base}/evals/cases/${caseId}`, body)).status).toBe(200);
        else {
          const c = await owner.post<{ case: { id: string } }>(`${base}/evals/cases`, body);
          expect(c.status).toBe(201);
          caseId = c.body.case.id;
        }
        const ev = await owner.post<{ run: { id: string } }>(`${base}/evals/runs`, {
          target: "draft",
        });
        expect(ev.status).toBe(202);
        await expect
          .poll(
            async () => {
              const r = await owner.get<{ run: { status: string; passed: number } }>(
                `${base}/evals/runs/${ev.body.run.id}`,
              );
              return r.body.run;
            },
            { timeout: 120000, interval: 1000 },
          )
          .toMatchObject({ status: "done", passed: 1 });
        expect(
          (await owner.post(`${base}/versions`, { note: `超过 ${limit} 元需要主管审批` })).status,
        ).toBe(201);
        const req = await owner.post<{ request: { id: string } }>(`${base}/listing-request`, {
          category: "research",
        });
        expect(req.status).toBe(201);
        async function check(ver: number, answer: string) {
          const s = await customer.post<{ session: { id: string; agentVersion: number } }>(
            "/api/sessions",
            { agentId },
          );
          expect(s.body.session.agentVersion).toBe(ver);
          const chat = await customer.post(`/api/sessions/${s.body.session.id}/run`, {
            prompt: receipt,
            stream: false,
          });
          expect(chat.body).toMatchObject({
            status: "success",
            text: expect.stringContaining(answer),
          });
          const headers = { "X-Api-Key": key };
          const task = await api.post<{ taskId: string }>(
            `${base}/invoke`,
            { input: receipt },
            headers,
          );
          expect(task.status).toBe(202);
          await expect
            .poll(
              async () => (await api.get(`/api/agents/${task.body.taskId}/result`, headers)).body,
              { timeout: 120000, interval: 1000 },
            )
            .toMatchObject({ status: "success", text: expect.stringContaining(answer) });
        }
        if (limit === 5000) await check(1, "直接报销");
        expect(
          (
            await admin.post(`/api/admin/market/requests/${req.body.request.id}`, {
              action: "approve",
            })
          ).status,
        ).toBe(200);
        if (!key) {
          const k = await customer.post<{ plaintext: string }>("/api/keys", {
            agentId,
            name: "报销验收",
          });
          expect(k.status).toBe(201);
          key = k.body.plaintext;
        } else await check(2, "需要主管审批");
      }
    } finally {
      await restore();
    }
  },
  600000,
);
