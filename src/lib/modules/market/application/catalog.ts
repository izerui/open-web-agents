import type { Subject } from "@/lib/modules/access/domain/grants";
import {
  type Principal,
  canAdministerPlatform,
  canInvokeAgent,
  isMarketUsable,
} from "@/lib/modules/access/domain/principal";
import type { AgentReleases } from "@/lib/modules/agent/application/releases";
import type { AgentConfig } from "@/lib/modules/agent/domain/config";
import { findHardcodedSecrets, secretSpotText } from "@/lib/modules/agent/domain/mcp-secrets";
import { isSystemAgent } from "@/lib/modules/agent/domain/system-agent";
import type { Agent, AgentRepo } from "@/lib/modules/agent/ports";
import { BrandedError } from "@/lib/shared";
import { marketSummary, validCategory } from "../domain/catalog";
import { EMPTY_MARKET_STATS, type MarketStats, type MarketStatsSource } from "../domain/stats";

export class MarketError extends BrandedError {
  static readonly brand = Symbol.for("owa.error.MarketError");

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * 上架前检查:MCP 里不能有写死的密钥 —— 上架后所有市场用户会共用作者的账号与额度,克隆的人也会拿到它。
 * 要改成变量,让每个使用者填自己的(见 agent/domain/mcp-secrets.ts)
 */
export function assertNoHardcodedSecrets(config: AgentConfig): void {
  const spots = findHardcodedSecrets(config.mcpServers);
  if (spots.length === 0) return;
  throw new MarketError(
    409,
    "hardcoded_secrets",
    `这些密钥写死在配置里,上架后所有使用者会共用它们:${spots
      .map(secretSpotText)
      .join("、")}。请在构建页「能力」里把它们转成变量,让每个使用者填自己的,再发布新版本后申请`,
  );
}

export class AgentMarket {
  constructor(
    private readonly agents: AgentRepo,
    private readonly releases: Pick<AgentReleases, "publishedOf" | "marketOf" | "get"> &
      Partial<Pick<AgentReleases, "list">>,
    private readonly stats?: MarketStatsSource,
  ) {}

  /**
   * 卡片上的作者、使用次数与每次约花费。整页一次批量取。
   * 【为什么取不到不报错】这几项只是附加信息,统计查询出问题不该让整个市场打不开。
   */
  private async statsFor(agents: readonly Agent[]): Promise<Map<string, MarketStats>> {
    if (!this.stats || agents.length === 0) return new Map();
    return this.stats
      .forAgents(agents.map((a) => ({ id: a.id, ownerId: a.ownerId })))
      .catch(() => new Map<string, MarketStats>());
  }

  async list(
    principal: Principal,
    subject: Subject,
    query: {
      search?: string;
      category?: string;
      manage?: boolean;
    } = {},
  ) {
    if (query.manage && !canAdministerPlatform(principal).allowed) {
      throw new MarketError(403, "forbidden", "仅平台管理员可以管理市场");
    }
    if (query.category && !validCategory(query.category)) {
      throw new MarketError(400, "invalid_category", "未知类别");
    }
    const agents = (
      await this.agents.list(query.manage ? { includePublished: true } : { includeMarket: true })
    ).filter(
      (a) =>
        !isSystemAgent(a.id) &&
        (query.manage ? a.publishedVersion !== undefined : isMarketUsable(a)) &&
        canInvokeAgent(principal, a, subject).allowed,
    );
    // 市场展示的是审核通过的那一版;管理视图看作者当前的发布版(另附市场版本,看得出差了几版)
    const [versions, stats] = await Promise.all([
      query.manage ? this.releases.publishedOf(agents) : this.releases.marketOf(agents),
      this.statsFor(agents),
    ]);
    const search = query.search?.trim().toLocaleLowerCase() ?? "";
    return agents
      .flatMap((agent) => {
        const version = versions.get(agent.id);
        if (!version) return [];
        const item = marketSummary(agent, version, stats.get(agent.id) ?? EMPTY_MARKET_STATS);
        if (query.category && item.category !== query.category) return [];
        if (
          search &&
          !`${item.name}\n${item.description ?? ""}`.toLocaleLowerCase().includes(search)
        )
          return [];
        return [item];
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  async detail(principal: Principal, subject: Subject, id: string) {
    const agent = await this.agents.get(id);
    if (!agent || !isMarketUsable(agent) || !canInvokeAgent(principal, agent, subject).allowed) {
      throw new MarketError(404, "not_found", "市场智能体不存在或已下架");
    }
    const published = (await this.releases.marketOf([agent])).get(id);
    if (!published) throw new MarketError(404, "not_found", "市场版本不存在");
    const [stats, recentVersions] = await Promise.all([
      this.statsFor([agent]).then((m) => m.get(id) ?? EMPTY_MARKET_STATS),
      this.recentVersions(agent),
    ]);
    return { ...marketSummary(agent, published, stats), recentVersions };
  }

  /**
   * 详情页「版本说明」:市场版本及之前最近 3 个版本的日期与说明。
   * 市场版本之后的版本还没审核,不列出。只给版本号、时间、说明 —— 不给发布人。
   * 取不到不报错:版本说明只是附加信息。
   */
  private async recentVersions(
    agent: Agent,
  ): Promise<{ version: number; createdAt: number; note: string | null }[]> {
    const current = agent.marketVersion;
    if (current === undefined || !this.releases.list) return [];
    const all = await this.releases.list(agent.id, current).catch(() => []);
    return all
      .filter((v) => v.version <= current)
      .sort((a, b) => b.version - a.version)
      .slice(0, 3)
      .map((v) => ({ version: v.version, createdAt: v.createdAt, note: v.note ?? null }));
  }

  /**
   * 管理员直接上下架 / 改类别。直接上架即管理员审过当前发布版,市场版本记为它;
   * 已上架的只改类别,市场版本不动 —— 作者后来发的新版要走更新审核(approveListing)。
   */
  async setListing(principal: Principal, id: string, raw: unknown) {
    this.assertAdmin(principal, "仅平台管理员可以上下架");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new MarketError(400, "invalid_request", "上架参数必须是对象");
    }
    const body = raw as Record<string, unknown>;
    if (
      typeof body.listed !== "boolean" ||
      !validCategory(body.category) ||
      Object.keys(body).some((key) => !["listed", "category", "expectedVersion"].includes(key))
    ) {
      throw new MarketError(400, "invalid_request", "须指定上架状态和有效类别");
    }
    const agent = await this.agents.get(id);
    if (!agent || isSystemAgent(id)) throw new MarketError(404, "not_found", "智能体不存在");
    let version: number | undefined;
    if (body.listed) {
      const keep = agent.marketListed && agent.marketVersion !== undefined;
      const published = keep ? undefined : (await this.releases.publishedOf([agent])).get(id);
      version = keep ? agent.marketVersion : published?.version;
      if (version === undefined) throw new MarketError(409, "not_published", "请先发布智能体");
      if (body.expectedVersion !== undefined && body.expectedVersion !== version)
        throw new MarketError(409, "agent_changed", "版本已变化，请核对后再上架");
      // 新上架的(管理员直接上架)同样不能带写死的密钥;已上架只改类别的不动版本,不再检查
      if (published) assertNoHardcodedSecrets(published.config);
    }
    const listing = { listed: body.listed, category: body.category, version };
    if (!(await this.agents.setMarketListing(id, listing))) {
      throw new MarketError(409, "agent_changed", "智能体已变化，请刷新后重试");
    }
    return { id, listed: body.listed, category: body.category, version: version ?? null };
  }

  /**
   * 作者自己下架:不需要审核(撤下自己的东西不影响别人的安全);重新上架仍要提交申请、经管理员审核。
   * 只限网页登录的所有者与管理员。下架后分享随之失效,市场用户的已有会话不再能发起新运行。
   */
  async unlistOwn(principal: Principal, subject: Subject, agent: Agent) {
    const ok =
      principal.type === "web" && (agent.ownerId === subject.userId || subject.role === "admin");
    if (!ok) throw new MarketError(403, "forbidden", "只有智能体所有者可以下架");
    if (isSystemAgent(agent.id)) throw new MarketError(404, "not_found", "智能体不存在");
    // 以此刻的状态为准(调用方在锁内调用时,读到的是锁住之后的值)
    const current = await this.agents.get(agent.id);
    if (!current) throw new MarketError(404, "not_found", "智能体不存在");
    if (!current.marketListed) throw new MarketError(409, "not_listed", "这个智能体不在市场上");
    const listing = { listed: false, category: current.marketCategory ?? "general" };
    if (!(await this.agents.setMarketListing(agent.id, listing))) {
      throw new MarketError(409, "agent_changed", "智能体已变化，请刷新后重试");
    }
    return { id: agent.id, listed: false };
  }

  /**
   * 上架申请通过:把审核的那一版设为市场版本。类别不给就沿用已上架的类别(更新审核)。
   * 该版本必须仍存在;作者在审核期间又发了新版不影响 —— 通过的是申请里的那一版。
   */
  async approveListing(
    principal: Principal,
    id: string,
    input: { version: number; category?: string },
  ): Promise<{ category: string; version: number }> {
    this.assertAdmin(principal, "仅平台管理员可以审核上架申请");
    const agent = await this.agents.get(id);
    if (!agent || isSystemAgent(id)) throw new MarketError(404, "not_found", "智能体不存在");
    const category = input.category ?? agent.marketCategory;
    if (!validCategory(category)) throw new MarketError(400, "invalid_category", "请选择有效类别");
    const reviewed = await this.releases.get(id, input.version);
    if (reviewed) assertNoHardcodedSecrets(reviewed.config);
    if (
      !(await this.agents.setMarketListing(id, {
        listed: true,
        category,
        version: input.version,
      }))
    ) {
      throw new MarketError(409, "version_missing", `申请审核的 v${input.version} 已不存在`);
    }
    return { category, version: input.version };
  }

  private assertAdmin(principal: Principal, message: string) {
    if (!canAdministerPlatform(principal).allowed) throw new MarketError(403, "forbidden", message);
  }
}
