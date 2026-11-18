import { BrandedError } from "@/lib/shared";

export interface WalletBalance {
  accountId: string;
  availableMicroCredits: string;
  reservedMicroCredits: string;
}

export interface LedgerEntry {
  id: string;
  accountId: string;
  kind: "credit" | "reserve" | "settle" | "refund" | "debit" | "waive";
  /**
   * credit=入账额,reserve=冻结额,settle=实际扣除额(0表示全额释放),refund=退回可用余额的多扣额,
   * debit=管理员扣回的积分,waive=管理员免除的运行欠额(不动余额,只留痕)。
   */
  amountMicroCredits: string;
  availableAfter: string;
  reservedAfter: string;
  reference: string;
  actorId?: string;
  reason?: string;
  createdAt: number;
}

export interface Reservation {
  id: string;
  accountId: string;
  amountMicroCredits: string;
  state: "reserved" | "settled";
  chargedMicroCredits?: string;
}

export interface CreditRequest {
  accountId: string;
  amountMicroCredits: string;
  idempotencyKey: string;
  actorId: string;
  reason: string;
}

/** 管理员扣回:从可用余额减去(不能扣成负数)。同账户同幂等键只生效一次 */
export type DebitRequest = CreditRequest;

/** 免除欠额的留痕:余额不变。reference 由调用方给(同账户同 reference 只记一次) */
export interface WaiverRecord {
  accountId: string;
  reference: string;
  amountMicroCredits: string;
  actorId: string;
  reason: string;
}

/** 退还多扣:加回可用余额。同一 refundId 只生效一次 */
export interface RefundRequest {
  accountId: string;
  refundId: string;
  amountMicroCredits: string;
}

export interface ReserveRequest {
  accountId: string;
  reservationId: string;
  amountMicroCredits: string;
}

export interface SettleRequest {
  accountId: string;
  reservationId: string;
  chargedMicroCredits: string;
}

export interface LedgerQuery {
  limit?: number;
  cursor?: string;
}

export class BillingError extends BrandedError {
  static readonly brand = Symbol.for("owa.error.BillingError");

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface BillingRepo {
  balance(accountId: string): Promise<WalletBalance>;

  ledger(
    accountId: string,
    query?: LedgerQuery,
  ): Promise<{ items: LedgerEntry[]; nextCursor?: string }>;

  /** 同账户同键同内容重放原流水,返回当前余额;不同内容返回409。 */
  credit(
    input: CreditRequest,
  ): Promise<{ balance: WalletBalance; entry: LedgerEntry; replayed: boolean }>;

  /**
   * 管理员扣回积分(误发、退款等):从可用余额减去,不够扣返回 409 insufficient_balance。
   * 同账户同幂等键同内容重放原流水;内容不同返回 409。
   */
  debit(
    input: DebitRequest,
  ): Promise<{ balance: WalletBalance; entry: LedgerEntry; replayed: boolean }>;

  /** 记一条免除欠额的流水(余额不变)。同账户同 reference 重放原流水 */
  recordWaiver(input: WaiverRecord): Promise<LedgerEntry>;

  /** 只读:这个账户里某次免除操作(见 waiverTag)留下的各笔免除流水 */
  findWaivers(accountId: string, tag: string): Promise<LedgerEntry[]>;

  /** 只读:该账户用这个幂等键入账过的流水;没有返回 null。不改动余额 */
  findCredit(accountId: string, idempotencyKey: string): Promise<LedgerEntry | null>;

  /** 退还多扣(运行结算时自动发生)。同账户同编号同金额重放原流水;金额不同返回 409。 */
  refund(
    input: RefundRequest,
  ): Promise<{ balance: WalletBalance; entry: LedgerEntry; replayed: boolean }>;

  /** 同ID同账户同金额重放当前预占状态;不再次冻结资金。 */
  reserve(input: ReserveRequest): Promise<Reservation>;

  /** 同金额重复结算重放;不同金额拒绝。结算0全额释放。 */
  settle(input: SettleRequest): Promise<Reservation>;
}

/** 确定性测试时可注入时钟/流水ID,业务默认使用系统时钟与随机UUID。 */
export interface BillingRepoOptions {
  now?: () => number;
  entryId?: () => string;
}
