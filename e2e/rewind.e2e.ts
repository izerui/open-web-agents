// "从某一轮重来"的接口边界。
//
// rewind 要回到目标那一轮【之前】的状态,需要目标前一轮的最后一条消息 (transcriptRange)。
// 这份记录由 runner 逐轮写下(见 claude-sdk/runner.ts 的 trackUuid),所以这里能覆盖两种真实情形:
// 前一轮有记录 → 精确回到那之前;前一轮没记录(旧数据)→ 如实答 rewind_unavailable,不猜。
// 后者在 e2e 里造不出来(每一轮都会记),由 domain 单测覆盖(branching.test.ts)。
//
// 真正回到中间状态的语义由 scripts/sdk-probe/rewind-e2e.ts(真实 SDK)验证。

import { beforeAll, describe, expect, it } from "vitest";
import { type Client, newUser, serverUp } from "./client";

describe("从某一轮重来(rewind)", () => {
  let owner: Client;
  let sessionId = "";
  const runIds: string[] = [];
  /** 第一轮的 transcript 范围 —— 第二轮回退到这里之前 */
  let firstRange: { first: string; last: string } | undefined;

  beforeAll(async () => {
    if (!(await serverUp())) throw new Error("e2e 需要一个跑着的服务");
    owner = await newUser("rewind");
    const agentId =
      (
        await owner.post<{ agent?: { id: string } }>("/api/agents", {
          name: `rw-${Date.now()}`,
          config: { systemPrompt: "p", model: "sonnet" },
        })
      ).body.agent?.id ?? "";
    sessionId =
      (await owner.post<{ session?: { id: string } }>("/api/sessions", { agentId })).body.session
        ?.id ?? "";
    for (const prompt of ["第一轮", "第二轮"]) {
      const r = await owner.post<{ runId?: string }>(`/api/sessions/${sessionId}/run`, {
        prompt,
        stream: false,
      });
      runIds.push(r.body.runId ?? "");
    }
  });

  it("重来首轮:之前没有对话,照常受理", async () => {
    // 首轮没有 resumeAnchor,rewind 等同于从零重开 —— 与目标轮跑成没跑成无关
    const list = await owner.get<{
      runs?: { id: string; transcriptRange?: { first: string; last: string } }[];
    }>(`/api/sessions/${sessionId}/branch`);
    firstRange = list.body.runs?.find((x) => x.id === runIds[0])?.transcriptRange;

    const r = await owner.post<{ runId?: string; mode?: string }>(
      `/api/sessions/${sessionId}/branch`,
      { fromRunId: runIds[0], mode: "rewind", prompt: "第一轮换个说法" },
    );
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ mode: "rewind", resumeAnchor: null });
  });

  it("重来第二轮:回到第一轮之后的状态,resumeAt 精确指向它的末条消息", async () => {
    const list = await owner.get<{
      runs?: {
        id: string;
        resumeAnchor?: string | null;
        transcriptRange?: { first: string; last: string };
      }[];
    }>(`/api/sessions/${sessionId}/branch`);
    const second = list.body.runs?.find((x) => x.id === runIds[1]);

    const r = await owner.post<{
      runId?: string;
      resumeAnchor?: string | null;
      resumeAt?: string;
    }>(`/api/sessions/${sessionId}/branch`, {
      fromRunId: runIds[1],
      mode: "rewind",
      prompt: "第二轮换个说法",
    });

    // 第二轮续接了第一轮(有锚点)才有"之前的状态"需要定位;没有锚点等同重来首轮。
    // 两种都是合法结果,各自断言到底 —— 不接受两可
    if (second?.resumeAnchor) {
      // 第一轮一定留下了 transcriptRange(每轮都记);真没有的话是 409,那是另一条路径,
      // 由 branching.test.ts 用构造的旧数据覆盖,这里断言它确实有
      expect(firstRange, "第一轮应记录 transcript 范围(rewind 的数据前提)").toBeDefined();
      expect(r.status).toBe(202);
      expect(r.body.resumeAnchor).toBe(second.resumeAnchor);
      // 回到第一轮【之后】= 第一轮的最后一条消息之后 —— 第二轮及其内容都不在上下文里
      expect(r.body.resumeAt).toBe(firstRange?.last);
    } else {
      expect(r.status).toBe(202);
      expect(r.body.resumeAnchor).toBe(null);
      expect(r.body.resumeAt).toBeUndefined();
    }
  });
});
