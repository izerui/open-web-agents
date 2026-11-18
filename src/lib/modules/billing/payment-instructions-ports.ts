/** 充值付款说明:管理员填写,用户下单后在订单上看到(付给谁、怎么付、付完找谁)。可供客户端 type-only 引用。 */
export interface PaymentInstructions {
  text: string;
  updatedAt: number;
  updatedBy: string;
}

/** 付款说明最长字数 */
export const PAYMENT_INSTRUCTIONS_MAX = 2000;

export interface PaymentInstructionsRepo {
  /** 没填过为 null */
  get(): Promise<PaymentInstructions | null>;
  /** 保存;传空字符串 = 清空 */
  set(text: string, actorId: string): Promise<PaymentInstructions | null>;
}
