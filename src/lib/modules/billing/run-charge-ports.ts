import type { RunPricing } from "@/lib/shared";
import type { ChargeSource, ChargeSummaryRow, SummaryDimension } from "./domain/charge-summary";
import type { LedgerOverview } from "./domain/ledger-overview";
import type { ReconRow } from "./domain/reconciliation";
import type { BillingMode, HoldRejection, HoldSlice } from "./domain/run-charge";
import type { WalletBalance } from "./ports";

export interface RunCharge {
  runId: string;
  accountId: string;
  apiKeyId: string | null;
  /** 恒为 live;trial 只出现在已下线的试算留下的旧记录里 */
  mode: BillingMode;
  /** 累计冻结(钱包里各笔冻结之和) */
  reservedMicro: string;
  /** 钱包里的各笔冻结 */
  holds: HoldSlice[];
  estimatedMicro: string | null;
  /** 净扣:已扣减去已退还 */
  chargedMicro: string | null;
  owedMicro: string | null;
  /** 自动退还的多扣累计 */
  refundedMicro: string | null;
  /** 管理员免除的欠额累计;免除后 owedMicro 清空,之后补扣不再收这部分 */
  waivedMicro?: string | null;
  /**
   * open = 冻结中;settled = 已结清;
   * provisional = 运行已结束,但用量还不能完整计价:跑过却没拿到用量(取消、worker 失联、引擎异常),
   * 或拿到的计量认不出模型、缺价目。冻结已释放,能计价的部分已按实扣/预计记上,标为不完整;
   * 花费之后变了(补记、补齐明细)再补结算差额,能完整计价时转 settled。
   */
  state: ChargeState;
  /** 旧数据字段,新记录恒为 null */
  wouldReject: HoldRejection | null;
  incomplete: boolean;
  /** 上次结算时运行花费的指纹:暂记的记录花费变了(补记、补齐明细)才需要再结算 */
  settledCostDigest: string | null;
  /** 等最终费用的期限过后已结算过(清扫不再为期限选它) */
  finalWaitSettled: boolean;
  createdAt: number;
  settledAt: number | null;
}

export type ChargeState = "open" | "provisional" | "settled";

/** 结算要读的运行信息 */
export interface RunForSettle {
  status: string;
  cost: unknown;
  pricing: RunPricing | null;
  /** 被 worker 认领的时刻;null = 从没开始执行(确认没有调用模型) */
  startedAt: number | null;
  /** 运行结束时刻(仅供参考;期限是否已过以 finalCostWaitOver 为准) */
  endedAt?: number | null;
  /**
   * 等最终费用的期限(运行结束起 24 小时)是否已过。由存储用数据库自己的时钟与运行表自己的时间算,
   * 不拿应用的时钟去比 —— 两边时区约定不同时会差出几个小时
   */
  finalCostWaitOver?: boolean;
  /** 运行中的累计用量快照;没有最终费用时用于结算(视为不完整) */
  usageSnapshot?: unknown;
  /** 花费的指纹(没有最终费用时为快照的指纹;都没有为 null),由存储计算 */
  costDigest?: string | null;
}

/** 账号的月度上限 */
export interface AccountLimit {
  /** null = 不限 */
  limit: bigint | null;
  /** 配置过旧的美元上限、还没按积分重新设置:不受理 */
  pending: boolean;
}

/**
 * 计费存储。所有方法都在调用方开的同一个事务里执行:先 lockAccount 拿到账户行锁,
 * 之后的汇总、冻结、写入对同一账户串行 —— 并发运行不会重复占用同一份额度。
 */
export interface RunChargeStore {
  /** 锁账户钱包行(没有就建)并返回余额 */
  lockAccount(accountId: string): Promise<WalletBalance>;
  /**
   * 某个自然月 [since, until) 内受理的运行的占用(按受理月份归属,北京时间的自然月,见 billingMonthWindow):
   * 冻结中按冻结额(含跨月追加);结算过的按实扣 + 已确认欠额
   */
  monthUsage(filter: {
    accountId?: string;
    apiKeyId?: string;
    since: number;
    until: number;
  }): Promise<bigint>;
  accountLimit(accountId: string): Promise<AccountLimit>;
  keyLimit(apiKeyId: string): Promise<bigint | null>;
  /** 钱包冻结 / 结算;与本事务同进退 */
  reserveWallet(accountId: string, reservationId: string, amount: bigint): Promise<void>;
  settleWallet(accountId: string, reservationId: string, charged: bigint): Promise<void>;
  /** 退还多扣到可用余额;与本事务同进退,同编号只生效一次 */
  refundWallet(accountId: string, refundId: string, amount: bigint): Promise<void>;
  insert(charge: RunCharge): Promise<void>;
  /** forUpdate:锁住这一行直到事务结束(结算、追加互斥) */
  get(runId: string, forUpdate?: boolean): Promise<RunCharge | null>;
  update(runId: string, patch: Partial<Omit<RunCharge, "runId">>): Promise<void>;
  runForSettle(runId: string): Promise<RunForSettle | null>;
  /** 运行已经结束但还没结清的:open 的,以及 provisional 且用量已补记的(清扫补结算用) */
  openOfFinishedRuns(limit: number): Promise<string[]>;
  /** 账户还欠着的运行(欠额 > 0),先发生的在前:充值到账后据此补扣 */
  owingRuns(accountId: string): Promise<{ runId: string; owedMicro: bigint }[]>;
  /** 记一条免除欠额的流水(余额不变);与本事务同进退,同 reference 只记一次 */
  recordWaiver(input: {
    accountId: string;
    reference: string;
    amount: bigint;
    actorId: string;
    reason: string;
  }): Promise<void>;
}

/** 在一个事务里使用计费存储 */
export type ChargeTransaction = <T>(fn: (store: RunChargeStore) => Promise<T>) => Promise<T>;

/** 积分页里的一次运行:冻结、应扣与实际扣除 */
export interface RunChargeItem {
  runId: string;
  state: ChargeState;
  reservedMicro: string;
  estimatedMicro: string | null;
  /** 净扣:已扣减去已退还 */
  chargedMicro: string | null;
  owedMicro: string | null;
  /** 自动退还的多扣累计 */
  refundedMicro: string | null;
  /** 管理员免除的欠额 */
  waivedMicro?: string | null;
  incomplete: boolean;
  createdAt: number;
  settledAt: number | null;
  /** 运行所属智能体名称(已删除为 null) */
  agentName: string | null;
  apiKeyId: string | null;
  /** 运行来源(会话的 source;运行已删除为 null) */
  source: string | null;
  /** 发起这次运行的 API Key 名称与尾号;网页发起或 Key 已吊销为 null */
  apiKeyName: string | null;
  apiKeyHint: string | null;
}

/**
 * 暂记(待核对)的原因。按这个优先级归类,一条记录只归一类:
 * - owed:用量完整,但余额不够,还欠着(充值后清扫自动补扣)
 * - usage_unknown:运行过,但结算时没有拿到任何用量
 * - unpriced:有用量,但取不到本次运行主模型的价目,或计量里有读不出的计数(计量缺失);
 *   能算出的部分已扣(认不出的模型、没带模型名的用量已按主模型价计,不会因此落到这里)
 */
export type PendingReason = "owed" | "usage_unknown" | "unpriced";
export const PENDING_REASONS: readonly PendingReason[] = ["owed", "usage_unknown", "unpriced"];

/** 跨账号的待核对列表里的一条 */
export interface PendingChargeItem extends RunChargeItem {
  reason: PendingReason;
  accountId: string;
  /** 账号邮箱(账号已删除为 null) */
  accountEmail: string | null;
}

/** 对账报表的一行原始数据(价目版本由应用层按 pricing 取) */
export interface ReconRawRow extends Omit<ReconRow, "models"> {
  pricing: RunPricing | null;
}

/** 只读查询:积分页、账号与 Key 的本月用量、待核对列表、对账 */
/** 运行计费明细的筛选(从消耗汇总点进来):受理时间窗口 + 一个维度的取值 */
export interface RunChargeFilter {
  since?: number;
  until?: number;
  source?: ChargeSource;
  /** null = 智能体已不存在 */
  agentId?: string | null;
  /** null = 网页发起、没有 Key */
  apiKeyId?: string | null;
}

export interface RunChargeQuery {
  listByAccount(
    accountId: string,
    opts: { limit: number; cursor?: string; filter?: RunChargeFilter },
  ): Promise<{ items: RunChargeItem[]; nextCursor?: string }>;
  /**
   * 消耗汇总:[since, until) 内受理的运行按维度归组,金额口径同月度额度检查。
   * 传 accountId 只算这一个账号;不传算全平台(管理员)。按合计从大到小
   */
  summarize(opts: {
    accountId?: string;
    since: number;
    until: number;
    by: SummaryDimension;
  }): Promise<ChargeSummaryRow[]>;
  /**
   * 积分流水「说明」用:这个账号名下这些运行的智能体名与来源(会话 source)。
   * 只返回计费在该账号名下、还查得到的运行;智能体已删除时 agentName 为 null
   */
  describeRuns(
    accountId: string,
    runIds: string[],
  ): Promise<Map<string, { agentName: string | null; source: string | null }>>;
  /** 本月各账号用量(口径同受理时的额度检查) */
  /** 传 accountId 只算这一个账号(用户积分页),不传算全部(账号管理) */
  monthUsageByAccount(since: number, accountId?: string): Promise<Map<string, bigint>>;
  /** 本月某账号下各 Key 的用量 */
  monthUsageByKey(accountId: string, since: number): Promise<Map<string, bigint>>;
  /** 所有账号的暂记记录(按受理时间倒序),可按原因筛选;只读 */
  listPending(opts: {
    reason?: PendingReason;
    limit: number;
    cursor?: string;
  }): Promise<{ items: PendingChargeItem[]; nextCursor?: string }>;
  /**
   * 对账报表的原始数据:[from, to] 两天之间(含)创建的运行,一次运行一行。
   * 日期与区间都按北京时间(运行表自己的创建时间换算)算。超过 limit 截断并说明。
   */
  reconciliationRows(opts: {
    from: string;
    to: string;
    limit: number;
  }): Promise<{ rows: ReconRawRow[]; truncated: boolean }>;
  /** 各原因的暂记条数 */
  pendingCounts(): Promise<Record<PendingReason, number>>;
  /** 这个账号此刻还欠着的欠额合计 */
  owedOf(accountId: string): Promise<bigint>;
  /** 积分账目汇总(管理员):最近 months 个 UTC 自然月的流入、消耗、扣回、免除,以及此刻的余额与欠款 */
  ledgerOverview(now: number, months: number): Promise<LedgerOverview>;
}
