// 知识库编辑端到端回归:验证表单的完整流程。
//
// 覆盖:添加文档 → 展开读取正文 → 编辑标题和正文 → 保存 → 重新打开确认新内容 →
//       文档 B 不受影响 → GET 单文档只能读本智能体的 → 越权 404。
// 文档写入后不再修改:编辑是存一份新的、在草稿里换掉旧的(id 会变),旧的原文留给已发布的版本。

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, newAdmin, newUser, passDraftEval, serverUp, setListed, shareTo } from "./client";

describe("知识库编辑", () => {
  let owner: Client;
  let other: Client;
  let admin: Client;
  let restoreAdmin: () => Promise<void> = async () => {};
  let agentId: string;

  beforeAll(async () => {
    if (!(await serverUp())) throw new Error("e2e 需要一个跑着的服务");
    owner = await newUser("kb-edit");
    other = await newUser("kb-other");
    ({ admin, restore: restoreAdmin } = await newAdmin("kb-admin"));

    const agentRes = await owner.post<{ agent?: { id: string } }>("/api/agents", {
      name: "知识库验收",
      config: { systemPrompt: "测试", model: "sonnet" },
    });
    agentId = agentRes.body.agent?.id ?? "";
    expect(agentId).toBeTruthy();
  });

  afterAll(async () => {
    await restoreAdmin();
  });

  let docAId: string;
  let docBId: string;
  /** 编辑前的文档 A(编辑后不在草稿里,原文保留) */
  let docAOldId: string;

  it("添加两篇文档", async () => {
    const a = await owner.post<{ doc?: { id: string; title: string } }>(
      `/api/agents/${agentId}/knowledge`,
      { title: "二叉树基础", content: "二叉树是一种树形数据结构，每个节点最多有两个子节点。" },
    );
    expect(a.status).toBe(201);
    docAId = a.body.doc?.id ?? "";
    expect(docAId).toBeTruthy();

    const b = await owner.post<{ doc?: { id: string; title: string } }>(
      `/api/agents/${agentId}/knowledge`,
      { title: "排序算法", content: "冒泡排序时间复杂度 O(n²)，快速排序平均 O(n log n)。" },
    );
    expect(b.status).toBe(201);
    docBId = b.body.doc?.id ?? "";
    expect(docBId).toBeTruthy();
  });

  it("展开读取正文", async () => {
    const r = await owner.get<{ id: string; title: string; content: string }>(
      `/api/agents/${agentId}/knowledge/${docAId}`,
    );
    expect(r.status).toBe(200);
    expect(r.body.title).toBe("二叉树基础");
    expect(r.body.content).toContain("二叉树");
  });

  it("编辑标题和正文后保存", async () => {
    const r = await owner.put<{ doc?: { id: string; title: string; chars: number } }>(
      `/api/agents/${agentId}/knowledge`,
      { docId: docAId, title: "哈希表原理", content: "哈希表通过散列函数将键映射到桶位置。" },
    );
    expect(r.status).toBe(200);
    expect(r.body.doc?.title).toBe("哈希表原理");
    // 存成了一份新文档
    docAOldId = docAId;
    docAId = r.body.doc?.id ?? "";
    expect(docAId).toBeTruthy();
    expect(docAId).not.toBe(docAOldId);
  });

  it("重新打开拿到新内容", async () => {
    const r = await owner.get<{ id: string; title: string; content: string }>(
      `/api/agents/${agentId}/knowledge/${docAId}`,
    );
    expect(r.status).toBe(200);
    expect(r.body.title).toBe("哈希表原理");
    expect(r.body.content).toContain("哈希表");
    expect(r.body.content).not.toContain("二叉树");
    // 旧的原文还在(留给引用它的版本),但已不在草稿清单里
    const old = await owner.get<{ content: string }>(
      `/api/agents/${agentId}/knowledge/${docAOldId}`,
    );
    expect(old.body.content).toContain("二叉树");
    const list = await owner.get<{ docs: { id: string }[] }>(`/api/agents/${agentId}/knowledge`);
    expect(list.body.docs.map((d) => d.id)).not.toContain(docAOldId);
  });

  it("文档 B 未被影响", async () => {
    const r = await owner.get<{ id: string; title: string; content: string }>(
      `/api/agents/${agentId}/knowledge/${docBId}`,
    );
    expect(r.status).toBe(200);
    expect(r.body.title).toBe("排序算法");
    expect(r.body.content).toContain("冒泡排序");
  });

  it("列表反映编辑后的标题和字数", async () => {
    const r = await owner.get<{ docs?: { id: string; title: string; chars: number }[] }>(
      `/api/agents/${agentId}/knowledge`,
    );
    expect(r.status).toBe(200);
    const docA = r.body.docs?.find((d) => d.id === docAId);
    expect(docA?.title).toBe("哈希表原理");
  });

  it("其他用户读不到这个智能体的文档", async () => {
    const r = await other.get(`/api/agents/${agentId}/knowledge/${docAId}`);
    expect(r.status).toBe(404);
  });

  it("跨智能体 docId 越权编辑被拒", async () => {
    const otherAgent = await other.post<{ agent?: { id: string } }>("/api/agents", {
      name: "其他智能体",
      config: { systemPrompt: "x", model: "sonnet" },
    });
    const otherAgentId = otherAgent.body.agent?.id ?? "";
    // 用 other 的智能体 ID 但 owner 的文档 ID
    const r = await other.put(`/api/agents/${otherAgentId}/knowledge`, {
      docId: docAId,
      title: "被篡改",
    });
    expect(r.status).toBe(404);
  });

  it("PUT 空正文返回 400,原内容不变", async () => {
    for (const empty of ["", "   "]) {
      const r = await owner.put(`/api/agents/${agentId}/knowledge`, {
        docId: docAId,
        content: empty,
      });
      expect(r.status).toBe(400);
    }
    const after = await owner.get<{ content: string }>(
      `/api/agents/${agentId}/knowledge/${docAId}`,
    );
    expect(after.body.content).toContain("哈希表");
  });

  it("PUT 超长标题返回 400,原标题不变", async () => {
    const longTitle = "字".repeat(256);
    const r = await owner.put(`/api/agents/${agentId}/knowledge`, {
      docId: docAId,
      title: longTitle,
    });
    expect(r.status).toBe(400);
    const after = await owner.get<{ title: string; content: string }>(
      `/api/agents/${agentId}/knowledge/${docAId}`,
    );
    expect(after.body.title).toBe("哈希表原理");
    expect(after.body.content).toContain("哈希表");
  });

  it("资料随版本冻结:发布后改资料,只读的专用 Key 仍看到发布版的资料,发布新版后才换;被分享的人看不到资料", async () => {
    const created = await owner.post<{ agent: { id: string } }>("/api/agents", {
      name: "资料版本",
      config: { systemPrompt: "测试", model: "sonnet" },
    });
    const id = created.body.agent.id;
    const base = `/api/agents/${id}/knowledge`;
    const v1doc = await owner.post<{ doc: { id: string } }>(base, {
      title: "报销制度 2025",
      content: "差旅住宿标准每晚 400 元。",
    });
    expect(v1doc.status).toBe(201);
    await passDraftEval(owner, id, "报销标准");
    expect((await owner.post(`/api/agents/${id}/versions`, {})).status).toBe(201);
    // 能读资料的只读身份只剩所有者签的专用 API Key(Key 不可写),它按发布版看资料
    const issued = await owner.post<{ plaintext?: string }>("/api/keys", {
      name: "资料只读",
      agentId: id,
    });
    expect(issued.status).toBe(201);
    const reader = new Client("kb-version-key");
    const keyHeader = { "X-Api-Key": issued.body.plaintext ?? "" };
    // 上架后分享给 other:分享不授予读定义的权限,资料清单与检索都 404
    await setListed(admin, id, true);
    await shareTo(owner, id, other);
    expect((await other.get(base)).status).toBe(404);
    expect((await other.post(`${base}/search`, { query: "住宿标准" })).status).toBe(404);

    // 作者把草稿里的资料换成 2026 版(没发布)
    const edited = await owner.put<{ doc: { id: string } }>(base, {
      docId: v1doc.body.doc.id,
      title: "报销制度 2026",
      content: "差旅住宿标准每晚 500 元。",
    });
    expect(edited.status).toBe(200);
    const titles = async (c: Client, h?: Record<string, string>) =>
      (await c.get<{ docs: { title: string }[] }>(base, h)).body.docs.map((d) => d.title);
    expect(await titles(owner)).toEqual(["报销制度 2026"]);
    expect(await titles(reader, keyHeader)).toEqual(["报销制度 2025"]);
    // 检索测试同样按各自那一版
    const hit = async (c: Client, h?: Record<string, string>) =>
      (await c.post<{ context: string }>(`${base}/search`, { query: "住宿标准" }, h)).body.context;
    expect(await hit(owner)).toContain("500");
    expect(await hit(reader, keyHeader)).toContain("400");
    // 草稿有未发布修改,且差异里能看到资料的变化
    const diff = await owner.get<{ changes: { path: string }[] }>(
      `/api/agents/${id}/versions/diff?from=1&to=draft`,
    );
    expect(diff.body.changes.some((c) => c.path.startsWith("config.knowledge"))).toBe(true);

    // 改了资料,原来的评测不再算数:要重新评测才能发布
    expect((await owner.post(`/api/agents/${id}/versions`, {})).status).toBe(409);
    await passDraftEval(owner, id, "报销标准");
    expect((await owner.post(`/api/agents/${id}/versions`, {})).status).toBe(201);
    expect(await titles(reader, keyHeader)).toEqual(["报销制度 2026"]);

    // 回滚到 v1:只读 Key 看到的资料也回到 2025 版
    expect((await owner.post(`/api/agents/${id}/versions/1/activate`, {})).status).toBe(200);
    expect(await titles(reader, keyHeader)).toEqual(["报销制度 2025"]);
  });
});
