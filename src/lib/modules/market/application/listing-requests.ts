// 市场上架申请(A13):所有者申请 → 管理员通过(市场版本设为申请的那一版)或驳回。
// 已上架的智能体发了新版,同样要提交申请(更新审核),通过后市场才换成新版。

import { randomUUID } from "node:crypto";
import type { Subject } from "@/lib/modules/access/domain/grants";
import { type Principal, canAdministerPlatform } from "@/lib/modules/access/domain/principal";
import type { AgentReleases } from "@/lib/modules/agent/application/releases";
import { isSystemAgent } from "@/lib/modules/agent/domain/system-agent";
import type { Agent } from "@/lib/modules/agent/ports";
import { validCategory } from "../domain/catalog";
import {
  LISTING_REQUEST_STATUSES,
  type ListingRequest,
  type ListingRequestRepo,
  type ListingRequestStatus,
} from "../listing-request-ports";
import { type AgentMarket, MarketError, assertNoHardcodedSecrets } from "./catalog";

/** 申请说明与驳回理由的长度上限(字符) */
export const LISTING_TEXT_MAX = 500;

function text(raw: unknown, field: string): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "string") throw new MarketError(400, "invalid_request", `${field}必须是文字`);
  const value = raw.trim();
  if (value.length > LISTING_TEXT_MAX) {
    throw new MarketError(400, "invalid_request", `${field}不能超过 ${LISTING_TEXT_MAX} 字`);
  }
  return value || undefined;
}

function body(raw: unknown): Record<string, unknown> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new MarketError(400, "invalid_request", "请求体必须是对象");
  }
  return raw as Record<string, unknown>;
}

export class ListingRequests {
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(
    private readonly deps: {
      repo: ListingRequestRepo;
      releases: Pick<AgentReleases, "publishedOf">;
      market: Pick<AgentMarket, "approveListing">;
      now?: () => number;
      newId?: () => string;
    },
  ) {
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? (() => randomUUID().replace(/-/g, "").slice(0, 24));
  }

  /**
   * 只有所有者与管理员能申请、能看申请状态,且只限网页登录。
   * 上架是把智能体对全平台公开使用,属于所有者的决定。
   */
  private assertOwner(principal: Principal, subject: Subject, agent: Agent) {
    const ok =
      principal.type === "web" && (agent.ownerId === subject.userId || subject.role === "admin");
    if (!ok) throw new MarketError(403, "forbidden", "只有智能体所有者可以申请上架");
    if (isSystemAgent(agent.id)) throw new MarketError(404, "not_found", "智能体不存在");
  }

  private assertAdmin(principal: Principal) {
    if (!canAdministerPlatform(principal).allowed) {
      throw new MarketError(403, "forbidden", "仅平台管理员可以审核上架申请");
    }
  }

  async submit(
    principal: Principal,
    subject: Subject,
    agent: Agent,
    raw: unknown,
  ): Promise<ListingRequest> {
    this.assertOwner(principal, subject, agent);
    const b = body(raw);
    const note = text(b.note, "申请说明");
    // 申请类别可不填(为空时审核按智能体当前类别);填了必须是市场现有类别
    let requestedCategory: string | undefined;
    if (b.category !== undefined && b.category !== null) {
      if (!validCategory(b.category)) {
        throw new MarketError(400, "invalid_category", "请选择有效的类别");
      }
      requestedCategory = b.category;
    }
    const published = (await this.deps.releases.publishedOf([agent])).get(agent.id);
    if (!published) throw new MarketError(409, "not_published", "请先发布智能体再申请上架");
    // 要审核的这一版不能带写死的密钥(上架后所有使用者会共用);先改成变量
    assertNoHardcodedSecrets(published.config);
    // 已上架:当前发布版就是市场版本时无事可审;发了新版(或回滚到别的版本)才能申请更新
    if (agent.marketListed && agent.marketVersion === published.version) {
      throw new MarketError(409, "already_listed", `市场上已经是 v${published.version}`);
    }
    const created = await this.deps.repo.create({
      id: this.newId(),
      agentId: agent.id,
      version: published.version,
      requesterId: subject.userId,
      note,
      requestedCategory,
      createdAt: this.now(),
    });
    if (!created) {
      throw new MarketError(409, "pending_exists", "已有一条待审核的上架申请,请等管理员处理");
    }
    return created;
  }

  async latest(
    principal: Principal,
    subject: Subject,
    agent: Agent,
  ): Promise<ListingRequest | null> {
    this.assertOwner(principal, subject, agent);
    return this.deps.repo.latestFor(agent.id);
  }

  /** 作者撤回待审核的申请(上架申请或更新审核);撤回后可以改好再重新提交 */
  async withdraw(
    principal: Principal,
    subject: Subject,
    agent: Agent,
    requestId: string,
  ): Promise<ListingRequest> {
    this.assertOwner(principal, subject, agent);
    const latest = await this.deps.repo.latestFor(agent.id);
    if (latest?.status !== "pending") {
      throw new MarketError(409, "no_pending", "没有待审核的申请");
    }
    if (latest.id !== requestId)
      throw new MarketError(409, "not_pending", "申请已变化，请刷新后再撤回");
    const done = await this.closeOne(latest.id, subject.userId, "作者撤回");
    if (!done) throw new MarketError(409, "not_pending", "这条申请刚被管理员处理了,请刷新查看");
    return done;
  }

  /**
   * 关掉某智能体待审核的申请(作者下架、智能体被删除时):不然管理员之后通过,会把作者已经撤下
   * 或已经删掉的智能体重新上架。调用方已鉴权;没有待审核的申请时返回 null。
   */
  async closePending(agentId: string, by: string, reason: string): Promise<ListingRequest | null> {
    const latest = await this.deps.repo.latestFor(agentId);
    if (latest?.status !== "pending") return null;
    return this.closeOne(latest.id, by, reason);
  }

  private closeOne(id: string, by: string, reason: string) {
    return this.deps.repo.decide(id, {
      status: "withdrawn",
      reason,
      decidedBy: by,
      decidedAt: this.now(),
    });
  }

  async list(principal: Principal, status?: string | null): Promise<ListingRequest[]> {
    this.assertAdmin(principal);
    if (status && !LISTING_REQUEST_STATUSES.includes(status as ListingRequestStatus)) {
      throw new MarketError(400, "invalid_request", "未知的申请状态");
    }
    return this.deps.repo.list({ status: (status || undefined) as ListingRequestStatus });
  }

  async get(principal: Principal, id: string): Promise<ListingRequest> {
    this.assertAdmin(principal);
    const found = await this.deps.repo.get(id);
    if (!found) throw new MarketError(404, "not_found", "上架申请不存在");
    return found;
  }

  /**
   * 通过:先把市场版本设为申请里的那一版(审核的就是它,作者之后又发的版本不算),
   * 再把申请标为通过。顺序如此是因为上架可重复执行,而申请一旦标为通过就不能回到 pending ——
   * 反过来做,上架失败时会留下一条「已通过」却没上架的申请。
   */
  async decide(principal: Principal, id: string, raw: unknown): Promise<ListingRequest> {
    this.assertAdmin(principal);
    const b =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : null;
    if (!b || (b.action !== "approve" && b.action !== "reject")) {
      throw new MarketError(400, "invalid_request", "action 须为 approve 或 reject");
    }
    let reason: string | undefined;
    if (b.action === "reject") {
      reason = text(b.reason, "驳回理由");
      if (!reason) throw new MarketError(400, "invalid_request", "驳回需要写明理由");
    } else if (b.category !== undefined && !validCategory(b.category)) {
      throw new MarketError(400, "invalid_category", "请选择有效类别");
    }

    const found = await this.deps.repo.get(id);
    if (!found) throw new MarketError(404, "not_found", "上架申请不存在");
    if (found.status !== "pending") {
      throw new MarketError(409, "not_pending", "这条申请已经处理过了");
    }
    // 通过:管理员选的类别优先,没选就用申请里的类别;都没有(更新审核)沿用已上架的类别
    let category: string | undefined;
    if (b.action === "approve") {
      const chosen = (b.category as string | undefined) ?? found.requestedCategory;
      if (chosen !== undefined && !validCategory(chosen)) {
        throw new MarketError(400, "invalid_category", "请选择有效类别");
      }
      ({ category } = await this.deps.market.approveListing(principal, found.agentId, {
        version: found.version,
        category: chosen,
      }));
    }
    const decided = await this.deps.repo.decide(id, {
      status: category ? "approved" : "rejected",
      category,
      reason,
      decidedBy: principal.type === "web" ? principal.userId : "",
      decidedAt: this.now(),
    });
    if (!decided) throw new MarketError(409, "not_pending", "这条申请已经处理过了");
    return decided;
  }
}
