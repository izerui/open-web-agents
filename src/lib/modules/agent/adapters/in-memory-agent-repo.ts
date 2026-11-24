import type { Agent, AgentListFilter, AgentRepo } from "@/lib/modules/agent/ports";
import { isSystemAgent } from "../domain/system-agent";

/** 内存智能体仓储。垂直切片先内置一个通用智能体,构建器与 MySQL adapter 后续接入。 */
export class InMemoryAgentRepo implements AgentRepo {
  private items = new Map<string, Agent>();
  private marketHistory = new Map<string, Set<number>>();

  wasListed(id: string, version: number) {
    return this.marketHistory.get(id)?.has(version) ?? false;
  }

  constructor(seed: Agent[] = []) {
    // 存副本:调用方传进来的种子对象不能被后续的发布指针等写入改掉
    for (const a of seed) this.items.set(a.id, structuredClone(a));
  }

  async get(id: string): Promise<Agent | null> {
    if (this.deleted.has(id)) return null;
    const a = this.items.get(id);
    return a ? structuredClone(a) : null;
  }

  async list(filter?: AgentListFilter): Promise<Agent[]> {
    const all = [...this.items.values()].filter((a) => !this.deleted.has(a.id));
    const picked = filter
      ? all.filter(
          (a) =>
            (filter.ownerId !== undefined && a.ownerId === filter.ownerId) ||
            (filter.ids?.includes(a.id) ?? false) ||
            (filter.includeMarket === true &&
              a.marketListed === true &&
              a.marketVersion !== undefined) ||
            (filter.includePublished === true && a.publishedVersion !== undefined),
        )
      : all;
    return picked.map((a) => structuredClone(a));
  }

  async countByOwner(): Promise<Map<string, number>> {
    const m = new Map<string, number>();
    for (const a of this.items.values()) {
      if (!this.deleted.has(a.id)) m.set(a.ownerId, (m.get(a.ownerId) ?? 0) + 1);
    }
    return m;
  }

  async upsert(a: Agent): Promise<Agent> {
    // 与 MySQL 实现一致:发布指针只由版本仓储维护,upsert 不动它
    const prev = this.items.get(a.id);
    const { knowledge: _knowledge, ...config } = structuredClone(a.config);
    const next: Agent = {
      ...structuredClone(a),
      // 知识文档清单只由 setKnowledge 维护
      config: prev?.config.knowledge ? { ...config, knowledge: prev.config.knowledge } : config,
      publishedVersion: prev?.publishedVersion,
      publishedHash: prev?.publishedHash,
      seedHash: prev?.seedHash,
      marketListed: prev?.marketListed ?? false,
      marketCategory: prev?.marketCategory,
      marketVersion: prev?.marketVersion,
    };
    this.items.set(a.id, next);
    return structuredClone(next);
  }

  async setKnowledge(id: string, docIds: string[]): Promise<void> {
    const a = this.items.get(id);
    if (!a) return;
    const { knowledge: _old, ...config } = a.config;
    a.config = docIds.length ? { ...config, knowledge: [...docIds] } : config;
  }

  /** 内存实现没有事务与行锁:单测里串行执行,无需加锁 */
  async lockRow(_id: string): Promise<void> {}

  async setMarketListing(
    id: string,
    listing: { listed: boolean; category: string; version?: number },
  ): Promise<boolean> {
    const agent = this.items.get(id);
    // 上架不给版本 = 当前发布版
    const version = listing.listed ? (listing.version ?? agent?.publishedVersion) : undefined;
    if (
      !agent ||
      this.deleted.has(id) ||
      isSystemAgent(id) ||
      // 内存版拿不到版本表:从未发布过就没有任何版本,其余按正整数放行
      (listing.listed &&
        (version === undefined || agent.publishedVersion === undefined || !(version >= 1)))
    )
      return false;
    agent.marketListed = listing.listed;
    agent.marketCategory = listing.category;
    agent.marketVersion = version;
    if (version !== undefined) {
      const history = this.marketHistory.get(id) ?? new Set<number>();
      this.marketHistory.set(id, history.add(version));
    }
    return true;
  }

  async setSeedHash(id: string, hash: string): Promise<void> {
    const a = this.items.get(id);
    if (a) a.seedHash = hash;
  }

  /** 仅供内存版本仓储调用。 */
  setPublished(id: string, version: number, hash: string): void {
    const a = this.items.get(id);
    if (!a) throw new Error(`agent not found: ${id}`);
    a.publishedVersion = version;
    a.publishedHash = hash;
  }

  private deleted = new Set<string>();

  async softDelete(id: string, _at: number): Promise<boolean> {
    if (!this.items.has(id) || this.deleted.has(id)) return false;
    this.deleted.add(id);
    return true;
  }

  async idTaken(id: string): Promise<boolean> {
    return this.items.has(id);
  }
}
