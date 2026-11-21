import { BEIJING_TZ_SQL } from "@/lib/beijing-time";
import type { Db } from "@/lib/db/client";
import {
  agents,
  apiKeys,
  billingLedger,
  billingWallets,
  runCharges,
  runs,
  sessions,
  users,
} from "@/lib/db/schema";
import type { RunPricing } from "@/lib/shared";
import { type SQL, and, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import {
  type ChargeSummaryRow,
  SESSION_SOURCE_TO_CHARGE,
  type SummaryDimension,
} from "../domain/charge-summary";
import {
  type InflowSource,
  type LedgerMonth,
  type LedgerOverview,
  billingMonthStarts,
  monthLabel,
} from "../domain/ledger-overview";
import { billingMonthWindow } from "../domain/run-charge";
import {
  PENDING_REASONS,
  type PendingChargeItem,
  type PendingReason,
  type ReconRawRow,
  type RunChargeFilter,
  type RunChargeItem,
  type RunChargeQuery,
} from "../run-charge-ports";
import { monthUsedSql, waivedCountedSql } from "./mysql-run-charge-store";

/** 与受理时的额度检查同一个口径(见 monthUsedSql) */
const usedOf = monthUsedSql;

/** 统计窗口:传入月份起点所在的自然月,与受理时检查的窗口一致 */
const inMonth = (since: number) => {
  const w = billingMonthWindow(since);
  return and(
    gte(runCharges.createdAt, new Date(w.since)),
    lt(runCharges.createdAt, new Date(w.until)),
  );
};

/**
 * 会话来源 → 展示来源(api 与 invoke 合并);会话不存在的归 other。
 * 常量直接写进 SQL(取自代码里的固定映射)而不是绑定参数:GROUP BY 与 SELECT 各绑一份参数时,
 * MySQL 认不出两者是同一个表达式(ONLY_FULL_GROUP_BY 下报错)
 */
const SOURCE_SQL: SQL<string> = sql<string>`CASE ${sql.join(
  Object.entries(SESSION_SOURCE_TO_CHARGE).map(([from, to]) => {
    if (!/^[a-z]+$/.test(from) || !/^[a-z]+$/.test(to)) throw new Error("来源映射须为小写字母");
    return sql`WHEN ${sessions.source} = '${sql.raw(from)}' THEN '${sql.raw(to)}'`;
  }),
  sql` `,
)} ELSE 'other' END`;

/** 明细筛选:窗口 + 一个维度的取值(取值口径与 summarize 的归组一致) */
function filterOf(f: RunChargeFilter | undefined): SQL | undefined {
  if (!f) return undefined;
  return and(
    f.since !== undefined ? gte(runCharges.createdAt, new Date(f.since)) : undefined,
    f.until !== undefined ? lt(runCharges.createdAt, new Date(f.until)) : undefined,
    f.source !== undefined ? sql`${SOURCE_SQL} = ${f.source}` : undefined,
    f.agentId === undefined
      ? undefined
      : f.agentId === null
        ? isNull(agents.id)
        : eq(agents.id, f.agentId),
    f.apiKeyId === undefined
      ? undefined
      : f.apiKeyId === null
        ? isNull(runCharges.apiKeyId)
        : eq(runCharges.apiKeyId, f.apiKeyId),
  );
}

const big = (v: unknown) => BigInt(String(v ?? "0").split(".")[0] || "0");

function encodeCursor(c: { createdAt: number; runId: string }) {
  return `${c.createdAt}_${c.runId}`;
}

function decodeCursor(raw: string): { createdAt: number; runId: string } {
  const m = /^(\d{1,15})_([A-Za-z0-9_-]{1,36})$/.exec(raw);
  if (!m) throw new Error("cursor 无效");
  return { createdAt: Number(m[1]), runId: m[2] as string };
}

type Row = typeof runCharges.$inferSelect;

/** 明细每条要带的关联信息:智能体名、来源、API Key 名称与尾号 */
const LINKED = {
  agentName: agents.name,
  source: sessions.source,
  apiKeyName: apiKeys.name,
  apiKeyHint: apiKeys.keyHint,
};
type Linked = {
  agentName: string | null;
  source: string | null;
  apiKeyName: string | null;
  apiKeyHint: string | null;
};

function itemOf(c: Row, l: Linked): RunChargeItem {
  return {
    runId: c.runId,
    state: c.state as RunChargeItem["state"],
    reservedMicro: c.reservedMicro,
    estimatedMicro: c.estimatedMicro,
    chargedMicro: c.chargedMicro,
    owedMicro: c.owedMicro,
    refundedMicro: c.refundedMicro ?? null,
    waivedMicro: c.waivedMicro ?? null,
    incomplete: c.incomplete === 1,
    createdAt: c.createdAt.getTime(),
    settledAt: c.settledAt?.getTime() ?? null,
    agentName: l.agentName ?? null,
    apiKeyId: c.apiKeyId,
    source: l.source ?? null,
    apiKeyName: c.apiKeyId ? (l.apiKeyName ?? null) : null,
    apiKeyHint: c.apiKeyId ? (l.apiKeyHint ?? null) : null,
  };
}

/**
 * 暂记的原因(见 PendingReason),与结算写入的字段一一对应:
 * 欠额 > 0 → owed;结算时没有花费(指纹为空)→ usage_unknown;其余 → unpriced
 */
const PENDING_REASON_SQL = sql<string>`CASE
  WHEN COALESCE(${runCharges.owedMicro}, 0) > 0 THEN 'owed'
  WHEN ${runCharges.settledCostDigest} IS NULL THEN 'usage_unknown'
  ELSE 'unpriced' END`;

export class MysqlRunChargeQuery implements RunChargeQuery {
  constructor(private readonly db: Db) {}

  async owedOf(accountId: string): Promise<bigint> {
    const [row] = await this.db
      .select({ owed: sql<string>`COALESCE(SUM(${runCharges.owedMicro}), 0)` })
      .from(runCharges)
      .where(and(eq(runCharges.accountId, accountId), sql`${runCharges.owedMicro} > 0`));
    return BigInt(String(row?.owed ?? "0"));
  }

  async ledgerOverview(now: number, months: number): Promise<LedgerOverview> {
    const starts = billingMonthStarts(now, months);
    const first = starts[0] ?? now;
    const end = billingMonthWindow(now).until;
    const at = billingLedger.createdAt;
    // 一次扫描按月分桶:第 i 桶 = [starts[i], starts[i+1])
    // (只看一个月时没有分界,CASE 不能没有 WHEN)
    const bucket =
      starts.length > 1
        ? sql<number>`CASE ${sql.join(
            starts.slice(1).map((s, i) => sql`WHEN ${at} < ${s} THEN ${i}`),
            sql` `,
          )} ELSE ${starts.length - 1} END`
        : sql<number>`0`;
    const source = sql<InflowSource>`CASE WHEN ${billingLedger.reference} LIKE 'package-order:%' THEN 'order' WHEN ${billingLedger.reference} LIKE 'batch:%' THEN 'batch' ELSE 'manual' END`;
    const [rows, [wallets], [debt]] = await Promise.all([
      this.db
        .select({
          kind: billingLedger.kind,
          source: source.as("src"),
          bucket: bucket.as("bucket"),
          total: sql<string>`SUM(${billingLedger.amountMicroCredits})`,
        })
        .from(billingLedger)
        .where(
          and(
            gte(at, first),
            lt(at, end),
            inArray(billingLedger.kind, ["credit", "settle", "refund", "debit", "waive"]),
          ),
        )
        // 按别名分组:表达式里带参数,原样写进 GROUP BY 会被当成另一个表达式(只看一个月时还会是 GROUP BY 0)
        .groupBy(billingLedger.kind, sql`src`, sql`bucket`),
      this.db
        .select({
          available: sql<string>`COALESCE(SUM(${billingWallets.availableMicroCredits}), 0)`,
          reserved: sql<string>`COALESCE(SUM(${billingWallets.reservedMicroCredits}), 0)`,
        })
        .from(billingWallets),
      this.db
        .select({
          owed: sql<string>`COALESCE(SUM(${runCharges.owedMicro}), 0)`,
          accounts: sql<number>`COUNT(DISTINCT ${runCharges.accountId})`,
        })
        .from(runCharges)
        // 有欠额的一定是待核对(provisional):带上状态才用得上状态索引,不全表扫
        .where(and(eq(runCharges.state, "provisional"), sql`${runCharges.owedMicro} > 0`)),
    ]);
    const acc = starts.map(() => ({
      order: 0n,
      manual: 0n,
      batch: 0n,
      settle: 0n,
      refund: 0n,
      debit: 0n,
      waive: 0n,
    }));
    for (const r of rows) {
      const m = acc[Number(r.bucket)];
      if (!m) continue;
      const v = BigInt(String(r.total ?? "0"));
      if (r.kind === "credit") m[r.source] += v;
      else if (
        r.kind === "settle" ||
        r.kind === "refund" ||
        r.kind === "debit" ||
        r.kind === "waive"
      )
        m[r.kind] += v;
    }
    const list: LedgerMonth[] = starts.map((since, i) => {
      const m = acc[i] as (typeof acc)[number];
      return {
        since,
        label: monthLabel(since),
        inflow: {
          order: m.order.toString(),
          manual: m.manual.toString(),
          batch: m.batch.toString(),
        },
        consumed: (m.settle - m.refund).toString(),
        debited: m.debit.toString(),
        waived: m.waive.toString(),
      };
    });
    return {
      months: list.reverse(),
      available: String(wallets?.available ?? "0"),
      reserved: String(wallets?.reserved ?? "0"),
      owed: String(debt?.owed ?? "0"),
      owingAccounts: Number(debt?.accounts ?? 0),
    };
  }

  async listByAccount(
    accountId: string,
    opts: { limit: number; cursor?: string; filter?: RunChargeFilter },
  ): Promise<{ items: RunChargeItem[]; nextCursor?: string }> {
    const cursor = opts.cursor ? decodeCursor(opts.cursor) : null;
    const at = cursor ? new Date(cursor.createdAt) : null;
    const rows = await this.db
      .select({ c: runCharges, ...LINKED })
      .from(runCharges)
      .leftJoin(runs, eq(runs.id, runCharges.runId))
      .leftJoin(sessions, eq(sessions.id, runs.sessionId))
      .leftJoin(agents, eq(agents.id, sessions.agentId))
      .leftJoin(apiKeys, eq(apiKeys.id, runCharges.apiKeyId))
      .where(
        and(
          eq(runCharges.accountId, accountId),
          filterOf(opts.filter),
          at && cursor
            ? or(
                lt(runCharges.createdAt, at),
                and(eq(runCharges.createdAt, at), lt(runCharges.runId, cursor.runId)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(runCharges.createdAt), desc(runCharges.runId))
      .limit(opts.limit + 1);
    const page = rows.slice(0, opts.limit).map(({ c, ...l }) => itemOf(c, l));
    const last = page.at(-1);
    return {
      items: page,
      ...(rows.length > opts.limit && last ? { nextCursor: encodeCursor(last) } : {}),
    };
  }

  async describeRuns(
    accountId: string,
    runIds: string[],
  ): Promise<Map<string, { agentName: string | null; source: string | null }>> {
    if (runIds.length === 0) return new Map();
    const rows = await this.db
      .select({ runId: runCharges.runId, agentName: agents.name, source: sessions.source })
      .from(runCharges)
      .leftJoin(runs, eq(runs.id, runCharges.runId))
      .leftJoin(sessions, eq(sessions.id, runs.sessionId))
      .leftJoin(agents, eq(agents.id, sessions.agentId))
      .where(and(eq(runCharges.accountId, accountId), inArray(runCharges.runId, runIds)));
    return new Map(
      rows.map((r) => [r.runId, { agentName: r.agentName ?? null, source: r.source ?? null }]),
    );
  }

  async listPending(opts: {
    reason?: PendingReason;
    limit: number;
    cursor?: string;
  }): Promise<{ items: PendingChargeItem[]; nextCursor?: string }> {
    const cursor = opts.cursor ? decodeCursor(opts.cursor) : null;
    const at = cursor ? new Date(cursor.createdAt) : null;
    const rows = await this.db
      .select({
        c: runCharges,
        ...LINKED,
        email: users.email,
        reason: PENDING_REASON_SQL,
      })
      .from(runCharges)
      .leftJoin(users, eq(users.id, runCharges.accountId))
      .leftJoin(runs, eq(runs.id, runCharges.runId))
      .leftJoin(sessions, eq(sessions.id, runs.sessionId))
      .leftJoin(agents, eq(agents.id, sessions.agentId))
      .leftJoin(apiKeys, eq(apiKeys.id, runCharges.apiKeyId))
      .where(
        and(
          eq(runCharges.state, "provisional"),
          opts.reason ? sql`${PENDING_REASON_SQL} = ${opts.reason}` : undefined,
          at && cursor
            ? or(
                lt(runCharges.createdAt, at),
                and(eq(runCharges.createdAt, at), lt(runCharges.runId, cursor.runId)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(runCharges.createdAt), desc(runCharges.runId))
      .limit(opts.limit + 1);
    const page = rows.slice(0, opts.limit).map(
      ({ c, email, reason, ...l }): PendingChargeItem => ({
        ...itemOf(c, l),
        reason: reason as PendingReason,
        accountId: c.accountId,
        accountEmail: email ?? null,
      }),
    );
    const last = page.at(-1);
    return {
      items: page,
      ...(rows.length > opts.limit && last ? { nextCursor: encodeCursor(last) } : {}),
    };
  }

  async reconciliationRows(opts: {
    from: string;
    to: string;
    limit: number;
  }): Promise<{ rows: ReconRawRow[]; truncated: boolean }> {
    // 日期与区间都按北京时间(与计费同一口径):运行表的创建时间是数据库按会话时区给出的,
    // 换算成北京时间再取日期;区间边界反过来把北京时间的 0 点换成会话时区,创建时间列上的比较照常走索引。
    // 换算与会话时区无关:本机 MySQL 是北京时间、容器里多是 UTC,结果都一样
    const bj = sql.raw(`'${BEIJING_TZ_SQL}'`);
    const rows = await this.db
      .select({
        day: sql<string>`DATE_FORMAT(CONVERT_TZ(${runs.createdAt}, @@session.time_zone, ${bj}), '%Y-%m-%d')`,
        pricing: runs.pricing,
        cost: runs.cost,
        snapshot: runs.usageSnapshot,
        started: sql<number>`(${runs.startedAt} IS NOT NULL)`,
        state: runCharges.state,
        finalWaitSettled: runCharges.finalWaitSettled,
        estimatedMicro: runCharges.estimatedMicro,
        chargedMicro: runCharges.chargedMicro,
      })
      .from(runCharges)
      .innerJoin(runs, eq(runs.id, runCharges.runId))
      .where(
        and(
          sql`${runs.createdAt} >= CONVERT_TZ(${`${opts.from} 00:00:00`}, ${bj}, @@session.time_zone)`,
          sql`${runs.createdAt} < CONVERT_TZ(DATE_ADD(${`${opts.to} 00:00:00`}, INTERVAL 1 DAY), ${bj}, @@session.time_zone)`,
        ),
      )
      .orderBy(desc(runs.createdAt))
      .limit(opts.limit + 1);
    return {
      truncated: rows.length > opts.limit,
      rows: rows.slice(0, opts.limit).map((r) => {
        const pricing = (r.pricing as RunPricing | null) ?? null;
        // "受理时不可用"的标记没有价目
        const priced = pricing && "providerId" in pricing ? pricing : null;
        return {
          day: r.day,
          providerId: priced?.providerId ?? null,
          pricing: priced,
          state: r.state as ReconRawRow["state"],
          started: Number(r.started) === 1,
          finalWaitSettled: r.finalWaitSettled === 1,
          estimatedMicro: r.estimatedMicro,
          chargedMicro: r.chargedMicro,
          cost: r.cost ?? null,
          snapshot: r.snapshot ?? null,
        };
      }),
    };
  }

  async summarize(opts: {
    accountId?: string;
    since: number;
    until: number;
    by: SummaryDimension;
  }): Promise<ChargeSummaryRow[]> {
    const group: { key: SQL; name: SQL } = {
      source: { key: SOURCE_SQL, name: sql`NULL` },
      agent: { key: sql`${agents.id}`, name: sql`MAX(${agents.name})` },
      key: { key: sql`${runCharges.apiKeyId}`, name: sql`MAX(${apiKeys.name})` },
      account: { key: sql`${runCharges.accountId}`, name: sql`MAX(${users.email})` },
    }[opts.by];
    const open = sql`${runCharges.state} = 'open'`;
    const used = usedOf();
    // 只连这个维度用得到的表:按账号只要账号表,按 Key 只要 Key 表;按来源、智能体才经运行、会话
    // (曾经不论维度都连五张表,全平台汇总时每一行计费记录都要多查四次)
    const viaRuns = opts.by === "source" || opts.by === "agent";
    let q = this.db
      .select({
        key: sql<string | null>`${group.key}`,
        name: sql<string | null>`${group.name}`,
        runs: sql<number>`COUNT(*)`,
        charged: sql<
          string | null
        >`SUM(CASE WHEN ${open} THEN 0 ELSE COALESCE(${runCharges.chargedMicro}, 0) END)`,
        owed: sql<
          string | null
        >`SUM(CASE WHEN ${open} THEN 0 ELSE COALESCE(${runCharges.owedMicro}, 0) END)`,
        reserved: sql<
          string | null
        >`SUM(CASE WHEN ${open} THEN ${runCharges.reservedMicro} ELSE 0 END)`,
        waived: sql<string | null>`SUM(CASE WHEN ${open} THEN 0 ELSE ${waivedCountedSql()} END)`,
        used,
      })
      .from(runCharges)
      .$dynamic();
    if (viaRuns) {
      q = q
        .leftJoin(runs, eq(runs.id, runCharges.runId))
        .leftJoin(sessions, eq(sessions.id, runs.sessionId));
    }
    if (opts.by === "agent") q = q.leftJoin(agents, eq(agents.id, sessions.agentId));
    if (opts.by === "key") q = q.leftJoin(apiKeys, eq(apiKeys.id, runCharges.apiKeyId));
    if (opts.by === "account") q = q.leftJoin(users, eq(users.id, runCharges.accountId));
    const rows = await q
      .where(
        and(
          opts.accountId ? eq(runCharges.accountId, opts.accountId) : undefined,
          gte(runCharges.createdAt, new Date(opts.since)),
          lt(runCharges.createdAt, new Date(opts.until)),
        ),
      )
      .groupBy(group.key)
      .orderBy(desc(used));
    return rows.map((r) => ({
      key: r.key ?? null,
      name: r.name ?? null,
      runs: Number(r.runs),
      chargedMicro: big(r.charged).toString(),
      owedMicro: big(r.owed).toString(),
      reservedMicro: big(r.reserved).toString(),
      waivedMicro: big(r.waived).toString(),
      usedMicro: big(r.used).toString(),
    }));
  }

  async pendingCounts(): Promise<Record<PendingReason, number>> {
    const rows = await this.db
      .select({ reason: PENDING_REASON_SQL, n: sql<number>`COUNT(*)` })
      .from(runCharges)
      .where(eq(runCharges.state, "provisional"))
      .groupBy(PENDING_REASON_SQL);
    const out = Object.fromEntries(PENDING_REASONS.map((r) => [r, 0])) as Record<
      PendingReason,
      number
    >;
    for (const r of rows) out[r.reason as PendingReason] = Number(r.n);
    return out;
  }

  async monthUsageByAccount(since: number, accountId?: string): Promise<Map<string, bigint>> {
    const rows = await this.db
      .select({ id: runCharges.accountId, used: usedOf() })
      .from(runCharges)
      .where(and(inMonth(since), accountId ? eq(runCharges.accountId, accountId) : undefined))
      .groupBy(runCharges.accountId);
    return new Map(rows.map((r) => [r.id, big(r.used)]));
  }

  async monthUsageByKey(accountId: string, since: number): Promise<Map<string, bigint>> {
    const rows = await this.db
      .select({ id: runCharges.apiKeyId, used: usedOf() })
      .from(runCharges)
      .where(
        and(eq(runCharges.accountId, accountId), isNotNull(runCharges.apiKeyId), inMonth(since)),
      )
      .groupBy(runCharges.apiKeyId);
    return new Map(rows.flatMap((r) => (r.id ? [[r.id, big(r.used)] as const] : [])));
  }
}
