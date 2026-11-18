import type { Db } from "@/lib/db/client";
import { platformSettings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import type { PaymentInstructions, PaymentInstructionsRepo } from "../payment-instructions-ports";

const KEY = "billing.payment_instructions";

export class MysqlPaymentInstructions implements PaymentInstructionsRepo {
  constructor(private readonly db: Db) {}

  async get(): Promise<PaymentInstructions | null> {
    const [row] = await this.db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.k, KEY))
      .limit(1);
    return row ? { text: row.v, updatedAt: row.updatedAt, updatedBy: row.updatedBy } : null;
  }

  async set(text: string, actorId: string): Promise<PaymentInstructions | null> {
    if (!text) {
      await this.db.delete(platformSettings).where(eq(platformSettings.k, KEY));
      return null;
    }
    const saved = { text, updatedAt: Date.now(), updatedBy: actorId };
    await this.db
      .insert(platformSettings)
      .values({ k: KEY, v: text, updatedBy: actorId, updatedAt: saved.updatedAt })
      .onDuplicateKeyUpdate({ set: { v: text, updatedBy: actorId, updatedAt: saved.updatedAt } });
    return saved;
  }
}
