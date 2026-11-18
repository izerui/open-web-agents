import { randomUUID } from "node:crypto";
import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import { cloneAgentInTransaction } from "@/lib/modules/agent/application/clone-agent";
import { pickAgentConfig } from "@/lib/modules/agent/domain/config";
import { extractSecretsToVariables } from "@/lib/modules/agent/domain/mcp-secrets";
import { isSystemAgent } from "@/lib/modules/agent/domain/system-agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { agents, auth, knowledge, releases, audit, db, knowledgeWriterFactory } = getContainer();
    const principal = await auth.resolveWeb(req);
    auth.assertCanManageAgents(principal);
    const subject = await auth.subjectOf(principal);
    const { id } = await params;

    if (isSystemAgent(id)) {
      return Response.json({ error: "agent not found" }, { status: 404 });
    }

    const source = await agents.get(id);
    if (!source || !source.marketListed || source.marketVersion == null) {
      return Response.json({ error: "只能克隆已上架到市场的智能体" }, { status: 403 });
    }

    // 克隆的是市场上审核通过的那一版,不是作者之后发布、还没审核的版本
    const published = await releases.get(id, source.marketVersion);
    if (!published) {
      return Response.json({ error: "市场版本不可用" }, { status: 404 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      includeKnowledge?: boolean;
    };

    // 密钥属于使用的人:MCP 里写死的密钥换成「每人自己填」的变量,值不带过去,克隆的人填自己的。
    // 固定值变量连同值一起带过去;其余普通配置原样保留(作者在构建页被提示过「别人克隆时看得到」)
    const { config: converted, extracted } = extractSecretsToVariables(published.config);
    const { escapeHatch: _, ...safeConfig } = converted;
    const picked = pickAgentConfig(safeConfig);

    const clonedName = body.name?.trim() || `${published.name}（副本）`;
    const clonedId = randomUUID().replace(/-/g, "").slice(0, 24);
    const includeKnowledge = body.includeKnowledge !== false;

    // 资料同样取市场版本那一份(随配置冻结在版本里),不是作者之后改过、还没审核的草稿
    const fullDocs: { title: string; content: string }[] = [];
    if (includeKnowledge) {
      const ids = published.config.knowledge ?? [];
      const docs = await knowledge.getMany(ids);
      if (docs.length !== ids.length) {
        return Response.json({ error: "知识库文档读取失败，克隆中止" }, { status: 500 });
      }
      for (const doc of docs) fullDocs.push({ title: doc.title, content: doc.content });
    }

    const result = await cloneAgentInTransaction(
      db,
      {
        clonedId,
        ownerId: subject.userId,
        name: clonedName,
        icon: published.icon,
        description: published.description,
        config: {
          ...picked,
          systemPrompt: picked.systemPrompt ?? "",
          model: picked.model ?? "sonnet",
          maxTurns: picked.maxTurns ?? 20,
        },
        docs: fullDocs,
      },
      knowledgeWriterFactory,
    );

    await audit.record({
      actor: principal,
      action: "agent.clone",
      resource: { type: "agent", id: clonedId },
      ownerId: subject.userId,
      details: {
        sourceAgentId: id,
        sourceVersion: source.marketVersion,
        knowledgeCopied: result.knowledgeCopied,
      },
      req,
    });

    // 克隆完要提示:这几个变量要填自己的值(MCP 密钥转来的,以及原本就要每人自己填的必填变量)
    const toFill = (converted.variables ?? [])
      .filter((v) => v.required && v.fixedValue === undefined)
      .map((v) => ({
        name: v.name,
        secret: v.secret,
        fromMcp: extracted.find((e) => e.name === v.name)?.server ?? null,
      }));
    return Response.json({ ...result, variablesToFill: toFill }, { status: 201 });
  } catch (err) {
    const response = authErrorResponse(err);
    if (response) return response;
    return Response.json({ error: "克隆失败" }, { status: 500 });
  }
}
