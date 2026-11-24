/** 永久积分包与人工确认发放订单;没有在线支付与续费。可供客户端 type-only 引用。 */
export interface CreditPackage {
  id: string;
  name: string;
  description?: string;
  creditsMicro: string;
  priceMinor: string;
  currency: "CNY" | "USD";
  enabled: boolean;
  /** 充值页主推;同一时刻最多一个。只是陈列,不进套餐定义与版本快照 */
  recommended: boolean;
  version: number;
  updatedAt: number;
}

export type PackageDefinition = Omit<CreditPackage, "version" | "updatedAt" | "recommended">;

export interface SavePackageOptions {
  /** true = 设为推荐(同时取消其他套餐的推荐);false = 取消推荐;不给 = 保持原状 */
  recommended?: boolean;
}

export interface CreditOrder {
  id: string;
  accountId: string;
  packageId: string;
  packageVersion: number;
  packageName: string;
  creditsMicro: string;
  priceMinor: string;
  currency: "CNY" | "USD";
  /**
   * expired:待处理超过 ORDER_TTL_MS 没有确认,按下单时间推算、不入库(库里仍是 pending)。
   * 用户不能再付这一单(重新下单即可);管理员收到迟到的款仍可确认它
   */
  status: "pending" | "credited" | "cancelled" | "expired";
  createdAt: number;
  creditedAt?: number;
  creditedBy?: string;
  ledgerId?: string;
  confirmationReason?: string;
}

export interface CreateOrderRequest {
  accountId: string;
  packageId: string;
  expectedVersion: number;
  idempotencyKey: string;
}

export interface OrderQuery {
  search?: string;
  status?: CreditOrder["status"];
  accountId?: string;
  limit?: number;
  cursor?: string;
}

export interface OrderTotals {
  pending: number;
  creditedMicro: string;
  cnyMinor: string;
  usdMinor: string;
}

export interface PackageRepo {
  list(includeDisabled?: boolean): Promise<CreditPackage[]>;

  get(id: string): Promise<CreditPackage | null>;

  save(
    definition: PackageDefinition,
    expectedVersion: number | null,
    actorId: string,
    options?: SavePackageOptions,
  ): Promise<CreditPackage>;

  /** 先重放既有订单,再校验当前套餐状态/版本;金额完全取服务端快照。 */
  createOrder(input: CreateOrderRequest): Promise<{ order: CreditOrder; replayed: boolean }>;

  getOrder(id: string): Promise<CreditOrder | null>;

  listOrders(query?: OrderQuery): Promise<{ items: CreditOrder[]; nextCursor?: string }>;

  cancelOrder(id: string, accountId: string): Promise<CreditOrder>;

  /** 还在有效期内、等管理员处理的订单数(管理区角标用;已过期的不算) */
  countPendingOrders(): Promise<number>;
  orderTotals(now: number): Promise<OrderTotals>;

  /** 人工确认与钱包入账原子完成;已发放订单重放原确认信息,不重复入账。 */
  confirmOrder(
    id: string,
    actorId: string,
    reason: string,
  ): Promise<{ order: CreditOrder; replayed: boolean }>;
}
