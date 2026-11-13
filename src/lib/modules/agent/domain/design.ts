import { createHash } from "node:crypto";
import { type McpDef, SKILL_LIMITS, type SkillPackage } from "@/lib/shared";
import type { Agent, AgentSnapshot } from "../ports";
import { agentToBundle, bundleToAgent } from "./agent-bundle";
import type { AgentConfig } from "./config";
import { redactAgentConfigForClone } from "./config";
import { stableStringify } from "./release";

export interface DesignState {
  baseHash: string | null;
  resourceAgentIds: string[];
  draft: DesignDraft;
  aiRunId?: string;
  importedRunId?: string;
  aiIssue?: string;
  /** 载入时 MCP 的脱敏快照，apply 时比较草稿与此值判断哪些字段被修改。 */
  mcpBaseline?: McpDef[];
  /**
   * 每一轮设计器提议的处理结果(已应用到草稿 / 没有应用),按轮次先后排列,构建页据此在对话里留痕。
   * 用数组而不是对象:MySQL 的 JSON 列会重排对象键,保留「最近 N 轮」要靠顺序。不参与 revision。
   */
  outcomes?: DesignTurnOutcomes[];
}

/** 某一轮里某一节改动的处理结果 */
export interface DesignOutcome {
  section: string;
  count: number;
  applied: boolean;
}

export interface DesignTurnOutcomes {
  /** 轮次:运行 ID(没有时前端用 turn-序号) */
  turnKey: string;
  items: DesignOutcome[];
}

/** 处理记录最多保留多少轮 */
export const MAX_OUTCOME_TURNS = 200;

/** 校验写入的处理结果;不合法抛错(信息给用户看) */
export function parseOutcomeInput(raw: {
  turnKey?: unknown;
  outcomes?: unknown;
}): DesignTurnOutcomes {
  const { turnKey, outcomes } = raw;
  if (typeof turnKey !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(turnKey))
    throw new Error("turnKey 须是 1~64 位字母、数字、下划线或连字符");
  if (!Array.isArray(outcomes) || outcomes.length === 0 || outcomes.length > 20)
    throw new Error("outcomes 须是 1~20 项");
  const items = outcomes.map((o): DesignOutcome => {
    const v = (o ?? {}) as Record<string, unknown>;
    if (typeof v.section !== "string" || !/^[a-z]{1,32}$/.test(v.section))
      throw new Error("section 不合法");
    if (
      typeof v.count !== "number" ||
      !Number.isInteger(v.count) ||
      v.count < 0 ||
      v.count > 10_000
    )
      throw new Error("count 须是 0~10000 的整数");
    if (typeof v.applied !== "boolean") throw new Error("applied 须是布尔值");
    return { section: v.section, count: v.count, applied: v.applied };
  });
  return { turnKey, items };
}

/** 合并进已有记录:同一轮同一节以新的为准;只保留最近 MAX_OUTCOME_TURNS 轮 */
export function mergeOutcomes(
  list: readonly DesignTurnOutcomes[] | undefined,
  next: DesignTurnOutcomes,
): DesignTurnOutcomes[] {
  const all = [...(list ?? [])];
  const i = all.findIndex((t) => t.turnKey === next.turnKey);
  if (i < 0) all.push({ turnKey: next.turnKey, items: [] });
  const at = i < 0 ? all.length - 1 : i;
  let items = all[at]?.items ?? [];
  for (const o of next.items) items = [...items.filter((x) => x.section !== o.section), o];
  all[at] = { turnKey: next.turnKey, items };
  return all.slice(-MAX_OUTCOME_TURNS);
}

/** 接口里给前端的形状:轮次 → 处理结果 */
export function outcomesView(list: readonly DesignTurnOutcomes[] | undefined) {
  return Object.fromEntries((list ?? []).map((t) => [t.turnKey, t.items]));
}

/** 草稿的版本号:处理记录不算草稿内容,写入它不让正在进行的编辑 / 应用失效 */
export function designRevision(state: DesignState): string {
  const { outcomes: _outcomes, ...rest } = state;
  return designHash(rest);
}

/** 参与 previewToken 的设计状态(去掉处理记录) */
export function stateForToken(state: DesignState): Omit<DesignState, "outcomes"> {
  const { outcomes: _outcomes, ...rest } = state;
  return rest;
}

export interface DesignDraft {
  name: string;
  description: string;
  systemPrompt: string;
  parameters: Record<string, unknown>;
  skillRefs: string[];
  mcpRefs: string[];
  /** AI 直接生成或从已有智能体载入的技能包。与 skillRefs 引用的合并，同名 inline 优先。 */
  skillPackages?: SkillPackage[];
  /** AI 直接生成或从已有智能体载入的 MCP 定义。凭证使用 {{变量名}} 引用。 */
  mcpServers?: McpDef[];
}

export interface DesignResource {
  ref: string;
  kind: "skill" | "mcp";
  name: string;
  agentId: string;
  agentName: string;
  description?: string;
}

export const DRAFT_FILE = "design-draft.json";

export function designHash(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

export function resourceRef(agentId: string, kind: "skill" | "mcp", name: string): string {
  return JSON.stringify([agentId, kind, name]);
}

export function designResources(agents: Agent[]): DesignResource[] {
  return agents.flatMap((agent) => [
    ...(agent.config.skillPackages ?? []).map((s) => ({
      ref: resourceRef(agent.id, "skill", s.name),
      kind: "skill" as const,
      name: s.name,
      description: s.description,
      agentId: agent.id,
      agentName: agent.name,
    })),
    ...(agent.config.mcpServers ?? []).map((m) => ({
      ref: resourceRef(agent.id, "mcp", m.name),
      kind: "mcp" as const,
      name: m.name,
      agentId: agent.id,
      agentName: agent.name,
    })),
  ]);
}

export function draftOf(agent?: Agent): DesignDraft {
  const files = agentToBundle({
    name: agent?.name ?? "",
    description: agent?.description,
    config: agent?.config ?? { systemPrompt: "", model: "sonnet", maxTurns: 20 },
  });
  const {
    name,
    description,
    mcpServers: _mcp,
    skillPackages: _skills,
    ...parameters
  } = JSON.parse(files["agent/agent.json"] ?? "{}");
  const redactedConfig = agent ? redactAgentConfigForClone(agent.config) : undefined;
  return {
    name,
    description,
    systemPrompt: agent?.config.systemPrompt ?? "",
    parameters,
    skillRefs: [],
    mcpRefs: [],
    skillPackages: agent?.config.skillPackages,
    mcpServers: redactedConfig?.mcpServers,
  };
}

export function mcpBaselineOf(agent?: Agent): McpDef[] | undefined {
  if (!agent?.config.mcpServers?.length) return undefined;
  return redactAgentConfigForClone(agent.config).mcpServers;
}

export function parseDesign(raw: unknown): DesignDraft {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("设计草稿必须是对象");
  const d = raw as Record<string, unknown>;
  const keys = [
    "name",
    "description",
    "systemPrompt",
    "parameters",
    "skillRefs",
    "mcpRefs",
    "skillPackages",
    "mcpServers",
  ];
  if (Object.keys(d).some((k) => !keys.includes(k))) throw new Error("设计草稿包含不支持的字段");
  for (const k of ["name", "description", "systemPrompt"]) {
    if (typeof d[k] !== "string") throw new Error(`${k} 必须是文本`);
  }
  if (!d.parameters || typeof d.parameters !== "object" || Array.isArray(d.parameters)) {
    throw new Error("parameters 必须是对象");
  }
  for (const k of ["skillRefs", "mcpRefs"]) {
    if (!Array.isArray(d[k]) || d[k].some((v) => typeof v !== "string")) {
      throw new Error(`${k} 必须是资源引用列表`);
    }
    if (new Set(d[k]).size !== d[k].length) throw new Error(`${k} 有重复引用`);
  }
  if (d.skillPackages !== undefined && !Array.isArray(d.skillPackages)) {
    throw new Error("skillPackages 必须是数组");
  }
  if (d.mcpServers !== undefined && !Array.isArray(d.mcpServers)) {
    throw new Error("mcpServers 必须是数组");
  }
  const jsonBytes = new TextEncoder().encode(JSON.stringify(raw)).length;
  const limit = SKILL_LIMITS.maxTotalBytes * 6 + 1_048_576;
  if (jsonBytes > limit) {
    const mbUsed = (jsonBytes / 1_048_576).toFixed(1);
    const mbLimit = (limit / 1_048_576).toFixed(1);
    throw new Error(`设计草稿过大(${mbUsed}MB,上限 ${mbLimit}MB)`);
  }
  return d as unknown as DesignDraft;
}

/** 从 inline 定义和资源引用合并技能与 MCP，inline 同名优先。 */
export function resolveDesign(draft: DesignDraft, resources: Agent[]): AgentSnapshot {
  const forbidden = [
    "name",
    "description",
    "systemPrompt",
    "skills",
    "skillPackages",
    "mcpServers",
    "escapeHatch",
  ];
  if (forbidden.some((k) => k in draft.parameters))
    throw new Error("parameters 不能包含资源正文、MCP 或受保护字段");
  const parsed = bundleToAgent({
    "agent/agent.json": JSON.stringify({
      ...draft.parameters,
      name: draft.name,
      description: draft.description,
    }),
    "agent/system-prompt.md": draft.systemPrompt,
  });
  if (!parsed.ok) throw new Error(parsed.issues.map((i) => `${i.field}: ${i.message}`).join("; "));

  const refSkills = new Map(
    resources.flatMap((a) =>
      (a.config.skillPackages ?? []).map((s) => [resourceRef(a.id, "skill", s.name), s] as const),
    ),
  );
  const refMcps = new Map(
    resources.flatMap((a) =>
      (a.config.mcpServers ?? []).map((m) => [resourceRef(a.id, "mcp", m.name), m] as const),
    ),
  );

  // Refs take priority (they have unredacted content from authorized resources).
  // Inline adds resources that have no matching ref (AI-generated new content).
  const refSkillNames = new Set<string>();
  const resolvedSkills: import("@/lib/shared").SkillPackage[] = [];
  for (const ref of draft.skillRefs) {
    const s = refSkills.get(ref);
    if (!s) throw new Error("资源已变化或无权使用,请重新选择 Skills/MCP");
    if (refSkillNames.has(s.name)) throw new Error(`引用的技能名称 ${s.name} 重复`);
    resolvedSkills.push(structuredClone(s));
    refSkillNames.add(s.name);
  }
  for (const s of draft.skillPackages ?? []) {
    if (refSkillNames.has(s.name))
      throw new Error(`技能「${s.name}」同时存在于 inline 和引用中，请移除引用或删除 inline 定义`);
    resolvedSkills.push(s);
  }

  const refMcpNames = new Set<string>();
  const resolvedMcps: import("@/lib/shared").McpDef[] = [];
  for (const ref of draft.mcpRefs) {
    const m = refMcps.get(ref);
    if (!m) throw new Error("资源已变化或无权使用,请重新选择 Skills/MCP");
    if (refMcpNames.has(m.name)) throw new Error(`引用的 MCP 名称 ${m.name} 重复`);
    resolvedMcps.push(structuredClone(m));
    refMcpNames.add(m.name);
  }
  for (const m of draft.mcpServers ?? []) {
    if (refMcpNames.has(m.name))
      throw new Error(`MCP「${m.name}」同时存在于 inline 和引用中，请移除引用或删除 inline 定义`);
    resolvedMcps.push(m);
  }

  return {
    name: parsed.agent.name,
    description: parsed.agent.description,
    config: {
      ...parsed.agent.config,
      skillPackages: resolvedSkills.length > 0 ? resolvedSkills : undefined,
      mcpServers: resolvedMcps.length > 0 ? resolvedMcps : undefined,
    },
  };
}

/** 差异预览：显示技能正文变化和脱敏后的 MCP 配置（保留 {{变量}} 引用），不暴露硬编码凭证。 */
export function designSnapshot(snapshot: AgentSnapshot): AgentSnapshot {
  const cfg = redactAgentConfigForClone(snapshot.config);
  const { escapeHatch: _hatch, ...safeCfg } = cfg;
  return {
    ...snapshot,
    config: safeCfg as AgentConfig,
  };
}

/** 设计记录列表里的一条:工作室「未完成的设计」和构建页「设计记录」下拉都用它 */
export interface DesignRecordSummary {
  id: string;
  title?: string;
  createdAt: number;
  designTargetAgentId?: string;
  /** 设计草稿里的智能体名(还没起名为 null) */
  draftName: string | null;
  /** 草稿说明,截到 40 字 */
  draftDescription: string | null;
  /** 和设计器聊过几轮 */
  runCount: number;
  lastActiveAt: number;
}

const SUMMARY_DESC_MAX = 40;

export function designRecordSummary(
  s: {
    id: string;
    title?: string;
    createdAt: number;
    designTargetAgentId?: string;
    designState?: DesignState;
  },
  stat: { runs: number; lastRunAt: number } | undefined,
): DesignRecordSummary {
  const name = s.designState?.draft.name?.trim() ?? "";
  const desc = s.designState?.draft.description?.trim() ?? "";
  return {
    id: s.id,
    title: s.title,
    createdAt: s.createdAt,
    designTargetAgentId: s.designTargetAgentId,
    draftName: name || null,
    draftDescription: desc
      ? desc.length > SUMMARY_DESC_MAX
        ? `${desc.slice(0, SUMMARY_DESC_MAX)}…`
        : desc
      : null,
    runCount: stat?.runs ?? 0,
    lastActiveAt: stat?.lastRunAt ?? s.createdAt,
  };
}
