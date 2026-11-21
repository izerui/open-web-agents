// 运行计费的 MySQL 行为:冻结与运行记录同事务、幂等键并发、Key 月度上限并发与清扫。
import { randomUUID } from "node:crypto";
import { type Db, createDb } from "@/lib/db/client";
import { runCharges, runs, sessions, users } from "@/lib/db/schema";
import { chargedCreate } from "@/lib/design-transaction";
import type { Capability } from "@/lib/modules/capabilities/domain/catalog";
import { MysqlApiKeyRepo } from "@/lib/modules/identity/adapters/mysql-api-key-repo";
import { MysqlUserRepo } from "@/lib/modules/identity/adapters/mysql-user-repo";
import type { RunModelBinding } from "@/lib/modules/model-gateway/domain/resolve-run-models";
import { MysqlRunRepo } from "@/lib/modules/run/adapters/mysql-run-repo";
import { RunEnqueuer } from "@/lib/modules/run/application/enqueue";
import { DuplicateIdempotencyKey } from "@/lib/modules/run/ports";
import type { RunPricing } from "@/lib/shared";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ChargeRejected, RunCharging } from "../../application/run-charging";
import { billingMonthStart } from "../../domain/run-charge";
import { MysqlBillingRepo } from "../mysql-billing-repo";
import { MysqlRunChargeQuery } from "../mysql-run-charge-query";
import { MysqlRunChargeStore, SWEEP_GRACE_MS } from "../mysql-run-charge-store";

const url = process.env.OWA_TEST_DATABASE_URL;
const C = 1_000_000n;

if (!url) {
  describe.skip("run charging: MySQL requires OWA_TEST_DATABASE_URL", () => {
    it("requires test database", () => {});
  });
} else {
  if (!/test/i.test(new URL(url).pathname)) throw new Error("Dedicated test database required");
  const { db, pool } = createDb(url);
  afterAll(() => pool.end());
  // 真实入队在事务里复查会话还在(没被删除):测试用到的会话要有对应的行
  beforeAll(async () => {
    for (const id of ["s", "s-billing"]) {
      await db
        .insert(sessions)
        .values({ id, agentId: "a", workspaceDir: "/w", status: "active" })
        .onDuplicateKeyUpdate({ set: { status: "active" } });
    }
  });

  const model: Capability = {
    id: "m-main",
    name: "主力",
    kind: "llm",
    modelId: "up-main",
    enabled: true,
    acceptsImages: false,
    providerId: "p",
    rates: [
      { meter: "input_token", units: "1000000", microCredits: "2310000000" },
      { meter: "output_token", units: "1000000", microCredits: "11550000000" },
    ],
    version: 3,
    updatedAt: 0,
  };
  const pricing: RunPricing = {
    providerId: "p",
    models: [{ capabilityId: "m-main", modelId: "up-main", version: 3 }],
    binding: {
      mainRef: "m-main",
      main: "m-main",
      subagents: {},
      slots: { fable: null, opus: null, sonnet: null, haiku: null },
    },
  };
  const binding = { pricing, main: { capabilityId: "m-main" } } as unknown as RunModelBinding;
  // 2 万输入 + 1 千输出 = 57.75 积分
  const COST = {
    input: 20000,
    output: 1000,
    metering: {
      source: "sdk_model_usage",
      complete: true,
      models: [
        {
          modelId: "up-main",
          inputTokens: 20000,
          outputTokens: 1000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      ],
    },
  };
  const EXPECTED = 57_750_000n;

  function setup(reserve = 300n * C, now?: () => number) {
    const charging = new RunCharging({
      bind: async () => binding,
      reserveTargetOf: async () => reserve,
      pricedModels: async () => [model],
      now,
      transaction: (fn) =>
        db.transaction((tx) => fn(new MysqlRunChargeStore(tx as unknown as Db)), {
          isolationLevel: "read committed",
        }),
    });
    const charged = chargedCreate(db, charging);
    const enqueue = (
      accountId: string,
      opts: {
        runId?: string;
        apiKeyId?: string | null;
        idempotencyKey?: string;
        failAfterAdmit?: boolean;
      } = {},
    ) => {
      const runId = opts.runId ?? randomUUID();
      return charged(async ({ runs: repo, admit }) => {
        const p = await admit({
          runId,
          accountId,
          apiKeyId: opts.apiKeyId ?? null,
          main: "m-main",
        });
        if (opts.failAfterAdmit) throw new Error("runs.create 失败");
        await repo.create({
          id: runId,
          sessionId: "s-billing",
          prompt: "hi",
          pricing: p,
          idempotencyKey: opts.idempotencyKey,
        });
        return runId;
      });
    };
    return { charging, enqueue };
  }

  const wallet = new MysqlBillingRepo(db);
  const fund = async (credits: bigint) => {
    const accountId = randomUUID();
    if (credits > 0n) {
      await wallet.credit({
        accountId,
        amountMicroCredits: (credits * C).toString(),
        idempotencyKey: randomUUID(),
        actorId: "test",
        reason: "测试",
      });
    }
    return accountId;
  };
  const charge = async (runId: string) =>
    (await db.select().from(runCharges).where(eq(runCharges.runId, runId)))[0] ?? null;
  /**
   * 让运行结束。结束时刻按"多久之前"给,用数据库自己的时钟写(与生产里 NOW() 写的一致)——
   * 用应用的 Date 写会混进时区约定差异(会话时区不是 UTC 时差出几个小时)
   */
  const finish = (
    runId: string,
    status = "success",
    cost: unknown = COST,
    endedAgoMs = 0,
    started = true,
  ) =>
    db
      .update(runs)
      .set({
        status,
        cost,
        endedAt: sql`NOW() - INTERVAL ${Math.round(endedAgoMs / 1000)} SECOND`,
        startedAt: started ? sql`NOW()` : null,
      })
      .where(eq(runs.id, runId));

  /** 走真实入队(与路由同一路径):会话归属 accountId,可带 API Key 与幂等键 */
  const enqueuerFor = (charging: RunCharging, accountId: string, apiKeyId?: string) =>
    new RunEnqueuer({
      runs: { create: async () => Promise.reject(new Error("应走计费事务")) },
      charged: chargedCreate(db, charging),
      sessions: {
        get: async (id) =>
          ({
            id,
            agentId: "a",
            workspaceDir: "/w",
            ownerId: accountId,
            billingUserId: accountId,
            callerApiKeyId: apiKeyId,
            status: "active",
            createdAt: 0,
            updatedAt: 0,
          }) as never,
      },
      agents: { get: async () => ({ id: "a", ownerId: accountId, name: "a" }) as never },
      releases: {
        at: async () =>
          ({ config: { systemPrompt: "p", model: "m-main" }, version: null }) as never,
      },
    });

  describe("MySQL 运行计费", () => {
    it("会话已删除:入队在事务里复查到就拒绝,不冻结、不留运行", async () => {
      const { charging } = setup();
      const acct = await fund(1000n);
      const sid = `s-del-${randomUUID().slice(0, 8)}`;
      await db
        .insert(sessions)
        .values({ id: sid, agentId: "a", workspaceDir: "/w", status: "active" });
      // 入口读到的会话还是 active(读在删除之前),删除随后落库:事务里的复查要看到已删除
      await db.update(sessions).set({ status: "deleted" }).where(eq(sessions.id, sid));
      const runId = randomUUID();
      await expect(
        enqueuerFor(charging, acct).enqueue({ runId, sessionId: sid, prompt: "hi" }),
      ).rejects.toMatchObject({ name: "EnqueueTargetMissing" });
      expect(await charge(runId)).toBeNull();
      expect((await db.select().from(runs).where(eq(runs.id, runId))).length).toBe(0);
      expect(await wallet.balance(acct)).toMatchObject({ reservedMicroCredits: "0" });
    });

    it("冻结、run_charges 与运行记录同事务:运行插入失败全部回滚", async () => {
      const { enqueue } = setup();
      const acct = await fund(1000n);
      const runId = randomUUID();
      await expect(enqueue(acct, { runId, failAfterAdmit: true })).rejects.toThrow(/失败/);
      expect(await charge(runId)).toBeNull();
      expect(await wallet.balance(acct)).toMatchObject({
        availableMicroCredits: (1000n * C).toString(),
        reservedMicroCredits: "0",
      });
      expect((await db.select().from(runs).where(eq(runs.id, runId))).length).toBe(0);
    });

    it("同一幂等键并发两次:只有一个运行、一份冻结", async () => {
      const { enqueue } = setup();
      const acct = await fund(1000n);
      const key = `idem-${randomUUID()}`;
      const out = await Promise.allSettled([
        enqueue(acct, { idempotencyKey: key }),
        enqueue(acct, { idempotencyKey: key }),
      ]);
      expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
      const failed = out.find((o) => o.status === "rejected") as PromiseRejectedResult;
      expect(failed.reason).toBeInstanceOf(DuplicateIdempotencyKey);
      expect((await wallet.balance(acct)).reservedMicroCredits).toBe((300n * C).toString());
    });

    it("同一 Key 并发两次,月度上限只够一次:只有一次受理", async () => {
      const { enqueue } = setup();
      const acct = await fund(10_000n);
      const keys = new MysqlApiKeyRepo(db);
      const keyId = randomUUID().slice(0, 24);
      await keys.create({ id: keyId, ownerId: acct, hashedKey: randomUUID() });
      await keys.setMonthlyLimit(keyId, (300n * C).toString());
      const out = await Promise.allSettled([
        enqueue(acct, { apiKeyId: keyId }),
        enqueue(acct, { apiKeyId: keyId }),
      ]);
      expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
      const failed = out.find((o) => o.status === "rejected") as PromiseRejectedResult;
      expect((failed.reason as ChargeRejected).code).toBe("key_limit_exceeded");
      const used = await new MysqlRunChargeQuery(db).monthUsageByKey(
        acct,
        Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1),
      );
      expect(used.get(keyId)).toBe(300n * C);
    });

    it("余额不足拒绝;够则冻结,结束按实际扣、其余退回", async () => {
      const { enqueue, charging } = setup();
      const poor = await fund(10n);
      await expect(enqueue(poor)).rejects.toMatchObject({ code: "insufficient_balance" });
      const acct = await fund(1000n);
      const runId = await enqueue(acct);
      expect((await wallet.balance(acct)).reservedMicroCredits).toBe((300n * C).toString());
      await finish(runId);
      expect(await charging.settle(runId)).toBe("settled");
      expect(await wallet.balance(acct)).toMatchObject({
        availableMicroCredits: (1000n * C - EXPECTED).toString(),
        reservedMicroCredits: "0",
      });
      expect(await charge(runId)).toMatchObject({
        chargedMicro: EXPECTED.toString(),
        estimatedMicro: EXPECTED.toString(),
        state: "settled",
      });
    });

    it("旧数据:已下线的试算留下的未结清记录 —— 结束后实扣 0、钱包不动、不占月度额度", async () => {
      const { charging } = setup();
      const acct = await fund(1000n);
      const runId = randomUUID();
      await new MysqlRunRepo(db).create({
        id: runId,
        sessionId: "s-billing",
        prompt: "hi",
        pricing,
      });
      await new MysqlRunChargeStore(db).insert({
        runId,
        accountId: acct,
        apiKeyId: null,
        mode: "trial",
        reservedMicro: "0",
        holds: [],
        estimatedMicro: null,
        chargedMicro: null,
        owedMicro: null,
        refundedMicro: null,
        state: "open",
        wouldReject: null,
        incomplete: false,
        settledCostDigest: null,
        finalWaitSettled: false,
        createdAt: Date.now(),
        settledAt: null,
      });
      await finish(runId);
      expect(await charging.settle(runId)).toBe("settled");
      expect(await charge(runId)).toMatchObject({
        chargedMicro: "0",
        estimatedMicro: EXPECTED.toString(),
        state: "settled",
      });
      expect(await wallet.balance(acct)).toMatchObject({
        availableMicroCredits: (1000n * C).toString(),
        reservedMicroCredits: "0",
      });
      const since = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);
      expect((await new MysqlRunChargeQuery(db).monthUsageByAccount(since)).get(acct)).toBe(0n);
    });

    it("清扫:已结束但没写花费的运行,宽限期内不处理;从没开始执行的过了宽限期按 0 结清", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const runId = await enqueue(acct);
      await finish(runId, "cancelled", null, 0, false);
      const store = (fn: (s: MysqlRunChargeStore) => Promise<string[]>) =>
        db.transaction((tx) => fn(new MysqlRunChargeStore(tx as unknown as Db)));
      expect(await store((s) => s.openOfFinishedRuns(1000))).not.toContain(runId);
      await finish(runId, "cancelled", null, SWEEP_GRACE_MS + 1000, false);
      expect(await store((s) => s.openOfFinishedRuns(1000))).toContain(runId);
      await charging.settle(runId);
      expect(await wallet.balance(acct)).toMatchObject({
        availableMicroCredits: (1000n * C).toString(),
        reservedMicroCredits: "0",
      });
      expect(await charge(runId)).toMatchObject({
        chargedMicro: "0",
        state: "settled",
        incomplete: 0,
      });
    });

    it("取消 → 过宽限期清扫(暂记、标不完整)→ worker 补记非零花费 → 补齐且不重复", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const runId = await enqueue(acct);
      // 跑过(已认领)、被取消,花费还没补记,且已过宽限期
      await finish(runId, "cancelled", null, SWEEP_GRACE_MS + 1000);
      for (let i = 0; i < 20 && (await charge(runId))?.state === "open"; i++) {
        await charging.sweep(200);
      }
      expect(await charge(runId)).toMatchObject({
        state: "provisional",
        incomplete: 1,
        chargedMicro: "0",
      });
      expect(await wallet.balance(acct)).toMatchObject({
        availableMicroCredits: (1000n * C).toString(),
        reservedMicroCredits: "0",
      });

      // worker 收尾:补记真实花费,随后结算(final)
      await db.update(runs).set({ cost: COST }).where(eq(runs.id, runId));
      expect(await charging.settle(runId, { final: true })).toBe("settled");
      const charged = EXPECTED;
      expect(await charge(runId)).toMatchObject({
        state: "settled",
        incomplete: 0,
        estimatedMicro: EXPECTED.toString(),
        chargedMicro: charged.toString(),
      });
      // 重复结算、再清扫都不再扣
      expect(await charging.settle(runId, { final: true })).toBe("none");
      await charging.sweep(200);
      expect(await wallet.balance(acct)).toMatchObject({
        availableMicroCredits: (1000n * C - charged).toString(),
        reservedMicroCredits: "0",
      });
    });

    it("暂记(期限内的快照)且没变化的不会被清扫反复捞出;快照更新或最终费用到了才再结算(指纹在库里比)", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const runId = await enqueue(acct);
      const partial = (input: number, complete: boolean) => ({
        input,
        output: 0,
        partial: true,
        metering: {
          source: "sdk_model_usage",
          complete,
          partial: true,
          models: [
            {
              modelId: "up-main",
              inputTokens: input,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
            },
          ],
        },
      });
      const repo = new MysqlRunRepo(db);
      await repo.saveUsageSnapshot(runId, { ...partial(10000, true), seq: 1 });
      await finish(runId, "cancelled", null);
      expect(await charging.settle(runId, { final: true })).toBe("provisional");
      expect(await charge(runId)).toMatchObject({ state: "provisional", chargedMicro: "23100000" });
      const open = () =>
        db.transaction((tx) =>
          new MysqlRunChargeStore(tx as unknown as Db).openOfFinishedRuns(10_000),
        );
      expect(await open()).not.toContain(runId);

      // 快照更新:选中,仍暂记,补到 46.2
      await repo.saveUsageSnapshot(runId, { ...partial(20000, true), seq: 2 });
      expect(await open()).toContain(runId);
      for (let i = 0; i < 20 && (await open()).includes(runId); i++) await charging.sweep(200);
      expect(await charge(runId)).toMatchObject({ state: "provisional", chargedMicro: "46200000" });

      // 最终费用到了(与最后一份快照相同):选中、结清
      await repo.recordCost(runId, partial(20000, true));
      expect(await open()).toContain(runId);
      for (let i = 0; i < 20 && (await charge(runId))?.state !== "settled"; i++) {
        await charging.sweep(200);
      }
      expect(await charge(runId)).toMatchObject({
        state: "settled",
        chargedMicro: "46200000",
        incomplete: 0,
      });
      expect((await wallet.balance(acct)).availableMicroCredits).toBe(
        (1000n * C - 46_200_000n).toString(),
      );
      expect(await open()).not.toContain(runId);
    });

    it("快照暂记 92.4 → 最终费用只有总 token(无明细)按主模型价算出 69.3 → 只退差额一次;净扣、钱包、流水(扣款 − 退还)一致", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const runId = await enqueue(acct);
      const cost = (input: number, complete: boolean) => ({
        input,
        output: 0,
        partial: true,
        metering: {
          source: "sdk_model_usage",
          complete,
          partial: true,
          models: [
            {
              modelId: "up-main",
              inputTokens: input,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
            },
          ],
        },
      });
      // 流水里的净扣 = 结算(settle)扣款合计 − 退还(refund)合计
      const ledgerSum = async (kind: string) => {
        const [rows] = (await pool.query(
          "SELECT COALESCE(SUM(amount_micro_credits), 0) AS s FROM billing_ledger WHERE account_id = ? AND kind = ?",
          [acct, kind],
        )) as unknown as [{ s: string }[]];
        return BigInt(String(rows[0]?.s ?? "0").split(".")[0] || "0");
      };
      const check = async (charged: bigint, state: string, refunded = 0n) => {
        expect(await charge(runId)).toMatchObject({
          chargedMicro: charged.toString(),
          refundedMicro: refunded ? refunded.toString() : null,
          state,
        });
        expect((await ledgerSum("settle")) - (await ledgerSum("refund"))).toBe(charged);
        expect(await ledgerSum("refund")).toBe(refunded);
        expect((await wallet.balance(acct)).availableMicroCredits).toBe(
          (1000n * C - charged).toString(),
        );
      };
      const settleUntilStable = async () => {
        for (let i = 0; i < 20; i++) {
          const before = JSON.stringify(await charge(runId));
          await charging.sweep(500);
          if (JSON.stringify(await charge(runId)) === before) return;
        }
      };

      await new MysqlRunRepo(db).saveUsageSnapshot(runId, { ...cost(40000, true), seq: 1 });
      await finish(runId, "cancelled", null);
      await charging.settle(runId, { final: true });
      await check(92_400_000n, "provisional"); // 期限内的快照:先按它扣,暂记

      // 最终费用只有总 token:按主模型价 69.3,能完整计价 → 退差额 23.1
      await new MysqlRunRepo(db).recordCost(runId, { input: 30000, output: 0, partial: true });
      await settleUntilStable();
      await check(69_300_000n, "settled", 23_100_000n);

      await charging.settle(runId, { final: true });
      await settleUntilStable();
      await check(69_300_000n, "settled", 23_100_000n);
    });

    it("升级:旧规则留下的多扣暂记 —— 迁移 0051 后清扫按现行规则重新结算一次:各退差额一次,不再进入清扫", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const meter = (input: number, complete: boolean) => ({
        input,
        output: 0,
        partial: true,
        metering: {
          source: "sdk_model_usage",
          complete,
          partial: true,
          models: [
            {
              modelId: "up-main",
              inputTokens: input,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
            },
          ],
        },
      });
      const open = () =>
        db.transaction((tx) =>
          new MysqlRunChargeStore(tx as unknown as Db).openOfFinishedRuns(10_000),
        );
      const ledgerSum = async (kind: string) => {
        const [rows] = (await pool.query(
          "SELECT COALESCE(SUM(amount_micro_credits), 0) AS s FROM billing_ledger WHERE account_id = ? AND kind = ?",
          [acct, kind],
        )) as unknown as [{ s: string }[]];
        return BigInt(String(rows[0]?.s ?? "0").split(".")[0] || "0");
      };

      // 造出旧规则停住的样子:先按不完整的 4 万输入扣了 92.4,之后费用改成 3 万输入(69.3),
      // 旧规则不退款,记录停在暂记,应扣写成 69.3,指纹与当前费用一致
      const legacy = async (complete: boolean) => {
        const runId = await enqueue(acct);
        await finish(runId, "cancelled", meter(40000, false));
        await charging.settle(runId, { final: true });
        await db
          .update(runs)
          .set({ cost: meter(30000, complete) })
          .where(eq(runs.id, runId));
        await pool.query(
          `UPDATE run_charges rc JOIN runs r ON r.id = rc.run_id
             SET rc.state = 'provisional', rc.incomplete = 1, rc.estimated_micro = 69300000,
                 rc.settled_cost_digest = SHA2(CAST(r.cost AS CHAR), 256)
           WHERE rc.run_id = ?`,
          [runId],
        );
        return runId;
      };
      const full = await legacy(true);
      const partial = await legacy(false);
      for (const id of [full, partial]) {
        expect(await charge(id)).toMatchObject({ state: "provisional", chargedMicro: "92400000" });
      }
      // 迁移前:问题能复现 —— 清扫不选,直接结算也提前返回
      expect(await open()).not.toContain(full);
      expect(await charging.settle(full, { final: true })).toBe("none");

      // 执行 0051 迁移文件里的语句(原样读取)
      const fs = await import("node:fs/promises");
      const migration = await fs.readFile("drizzle/0051_reevaluate_overpaid.sql", "utf8");
      for (const stmt of migration.split("--> statement-breakpoint")) {
        const sqlText = stmt
          .split("\n")
          .filter((l) => !l.trim().startsWith("--"))
          .join("\n")
          .trim();
        if (sqlText) await pool.query(sqlText);
      }
      const selected = await open();
      expect(selected).toContain(full);
      expect(selected).toContain(partial);

      for (let i = 0; i < 20 && (await open()).some((id) => id === full || id === partial); i++) {
        await charging.sweep(500);
      }
      // 完整计价的:退差额 23.1,一次
      expect(await charge(full)).toMatchObject({
        state: "settled",
        chargedMicro: "69300000",
        refundedMicro: "23100000",
      });
      // 计量不完整的旧记录:按现行规则能计价(认得出的部分按自己的价),同样退差额
      expect(await charge(partial)).toMatchObject({
        state: "settled",
        chargedMicro: "69300000",
        refundedMicro: "23100000",
      });
      expect(await open()).not.toContain(partial);
      expect(await open()).not.toContain(full);

      await charging.sweep(500);
      await charging.settle(full, { final: true });
      expect(await ledgerSum("refund")).toBe(46_200_000n);
      expect((await ledgerSum("settle")) - (await ledgerSum("refund"))).toBe(2n * 69_300_000n);
      expect((await wallet.balance(acct)).availableMicroCredits).toBe(
        (1000n * C - 2n * 69_300_000n).toString(),
      );
    });

    it("worker 中途挂掉:按运行中的用量快照结算(暂记、不完整)→ 最终费用补写后只补差额;有最终费用后不再写快照", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const runId = await enqueue(acct);
      const repo = new MysqlRunRepo(db);
      const snapshot = {
        input: 10000,
        output: 0,
        partial: true,
        metering: {
          source: "sdk_model_usage",
          complete: true,
          partial: true,
          models: [
            {
              modelId: "up-main",
              inputTokens: 10000,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
            },
          ],
        },
      };
      await repo.saveUsageSnapshot(runId, snapshot);
      // 回收判失败(没有最终费用),已过宽限期
      await finish(runId, "failed", null, SWEEP_GRACE_MS + 1000);
      const open = () =>
        db.transaction((tx) =>
          new MysqlRunChargeStore(tx as unknown as Db).openOfFinishedRuns(10_000),
        );
      expect(await open()).toContain(runId);
      for (let i = 0; i < 20 && (await charge(runId))?.state === "open"; i++)
        await charging.sweep(500);
      expect(await charge(runId)).toMatchObject({
        state: "provisional",
        incomplete: 1,
        estimatedMicro: "23100000",
        chargedMicro: "23100000",
      });
      expect(await open()).not.toContain(runId);

      // 恢复记录补写了最终费用:快照不再更新,结算补差额
      await repo.recordCost(runId, COST);
      await repo.saveUsageSnapshot(runId, { ...snapshot, input: 1 });
      const [row] = await db.select({ s: runs.usageSnapshot }).from(runs).where(eq(runs.id, runId));
      expect((row?.s as { input: number }).input).toBe(10000);
      expect(await open()).toContain(runId);
      for (let i = 0; i < 20 && (await charge(runId))?.state !== "settled"; i++)
        await charging.sweep(500);
      expect(await charge(runId)).toMatchObject({
        state: "settled",
        incomplete: 0,
        chargedMicro: EXPECTED.toString(),
      });
      expect((await wallet.balance(acct)).availableMicroCredits).toBe(
        (1000n * C - EXPECTED).toString(),
      );
    });

    it("完整费用先作为快照暂记 → 原样补进最终费用 → 清扫转已结清,不重复扣", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const runId = await enqueue(acct);
      const repo = new MysqlRunRepo(db);
      await repo.saveUsageSnapshot(runId, COST); // 与最终费用一模一样
      await finish(runId, "failed", null, SWEEP_GRACE_MS + 1000);
      const open = () =>
        db.transaction((tx) =>
          new MysqlRunChargeStore(tx as unknown as Db).openOfFinishedRuns(10_000),
        );
      for (let i = 0; i < 20 && (await charge(runId))?.state === "open"; i++)
        await charging.sweep(500);
      const due = EXPECTED;
      expect(await charge(runId)).toMatchObject({
        state: "provisional",
        incomplete: 1,
        chargedMicro: due.toString(),
      });
      expect(await open()).not.toContain(runId);

      await repo.recordCost(runId, COST);
      expect(await open()).toContain(runId);
      for (let i = 0; i < 20 && (await charge(runId))?.state !== "settled"; i++)
        await charging.sweep(500);
      expect(await charge(runId)).toMatchObject({
        state: "settled",
        incomplete: 0,
        estimatedMicro: EXPECTED.toString(),
        chargedMicro: due.toString(),
      });
      expect(await open()).not.toContain(runId);
      expect((await wallet.balance(acct)).availableMicroCredits).toBe((1000n * C - due).toString());
    });

    it("等最终费用 24 小时:期限内按快照暂记;过期按快照结清且只处理一次(认不出的模型按主模型价)", async () => {
      const { enqueue, charging } = setup();
      const acct = await fund(1000n);
      const repo = new MysqlRunRepo(db);
      const H = 3600_000;
      const open = () =>
        db.transaction((tx) =>
          new MysqlRunChargeStore(tx as unknown as Db).openOfFinishedRuns(10_000),
        );
      const snap = (modelId: string) => ({
        input: 10000,
        output: 0,
        partial: true,
        metering: {
          source: "sdk_model_usage",
          complete: true,
          partial: true,
          models: [
            {
              modelId,
              inputTokens: 10000,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
            },
          ],
        },
      });
      const settleAll = async (ids: string[]) => {
        for (let i = 0; i < 20 && (await open()).some((x) => ids.includes(x)); i++) {
          await charging.sweep(500);
        }
      };

      const ok = await enqueue(acct);
      const unknown = await enqueue(acct);
      await repo.saveUsageSnapshot(ok, snap("up-main"));
      await repo.saveUsageSnapshot(unknown, snap("someone-else")); // 认不出的模型
      for (const id of [ok, unknown]) await finish(id, "failed", null, 1 * H);
      await settleAll([ok, unknown]);
      expect(await charge(ok)).toMatchObject({ state: "provisional", chargedMicro: "23100000" });
      // 认不出的模型按主模型价:期限内同样先按 23.1 暂记
      expect(await charge(unknown)).toMatchObject({
        state: "provisional",
        chargedMicro: "23100000",
      });

      // 模拟 24 小时过去:把运行结束时刻往前挪(期限按数据库时钟算)
      for (const id of [ok, unknown]) {
        await pool.query("UPDATE runs SET ended_at = ended_at - INTERVAL 24 HOUR WHERE id = ?", [
          id,
        ]);
      }
      const selected = await open();
      expect(selected).toContain(ok);
      expect(selected).toContain(unknown);
      await settleAll([ok, unknown]);
      expect(await charge(ok)).toMatchObject({
        state: "settled",
        incomplete: 0,
        chargedMicro: "23100000",
      });
      expect(await charge(unknown)).toMatchObject({
        state: "settled",
        incomplete: 0,
        chargedMicro: "23100000",
      });
      const after = await open();
      expect(after).not.toContain(ok);
      expect(after).not.toContain(unknown);
      expect((await wallet.balance(acct)).availableMicroCredits).toBe(
        (1000n * C - 46_200_000n).toString(),
      );
    });

    it("欠款补扣:超过冻结额 → 余额能补多少补多少、其余留欠 → 充值后立刻补齐 → 重复执行不再扣(核对钱包、流水、实扣、欠额)", async () => {
      const { enqueue, charging } = setup(30n * C);
      const acct = await fund(50n);
      const runId = await enqueue(acct);
      const ledgerCharged = async () => {
        const [rows] = (await pool.query(
          "SELECT COALESCE(SUM(amount_micro_credits), 0) AS s FROM billing_ledger WHERE account_id = ? AND kind = 'settle'",
          [acct],
        )) as unknown as [{ s: string }[]];
        return BigInt(String(rows[0]?.s ?? "0").split(".")[0] || "0");
      };
      const check = async (
        charged: bigint,
        owed: string | null,
        state: string,
        available: bigint,
      ) => {
        expect(await charge(runId)).toMatchObject({
          chargedMicro: charged.toString(),
          owedMicro: owed,
          state,
        });
        expect(await ledgerCharged()).toBe(charged);
        expect(await wallet.balance(acct)).toMatchObject({
          availableMicroCredits: available.toString(),
          reservedMicroCredits: "0",
        });
      };
      const open = () =>
        db.transaction((tx) =>
          new MysqlRunChargeStore(tx as unknown as Db).openOfFinishedRuns(10_000),
        );

      await finish(runId); // 实际 57.75,冻结只有 30
      await charging.settle(runId, { final: true });
      // 冻结扣 30,超出的 27.75 先用剩下的 20 补,欠 7.75
      await check(50n * C, "7750000", "provisional", 0n);
      // 余额为 0:清扫不捞它
      expect(await open()).not.toContain(runId);
      await charging.settle(runId, { final: true });
      await check(50n * C, "7750000", "provisional", 0n);

      await wallet.credit({
        accountId: acct,
        amountMicroCredits: (100n * C).toString(),
        idempotencyKey: randomUUID(),
        actorId: "test",
        reason: "充值",
      });
      expect(await open()).toContain(runId);
      // 到账后立刻收回(不等清扫)
      expect(await charging.collectDebts(acct)).toBe(0);
      await check(57_750_000n, null, "settled", 150n * C - 57_750_000n);
      expect(await charge(runId)).toMatchObject({ incomplete: 0 });

      expect(await open()).not.toContain(runId);
      await charging.settle(runId, { final: true });
      await charging.sweep(500);
      await check(57_750_000n, null, "settled", 150n * C - 57_750_000n);
    });

    for (const scope of ["account", "key"] as const) {
      it(`月度上限计入欠额(${scope === "account" ? "账号" : "Key"}):超限留欠 → 再发起被拒;充值补扣后已用不变`, async () => {
        const { charging } = setup(30n * C);
        const acct = await fund(50n);
        const limit = (50n * C).toString();
        let keyId: string | undefined;
        if (scope === "account") {
          await db.insert(users).values({
            id: acct,
            email: `limit-${acct}@example.test`,
            passwordHash: "x",
            role: "user",
            monthlyLimitMicroCredits: limit,
          } as never);
        } else {
          const keys = new MysqlApiKeyRepo(db);
          keyId = randomUUID().slice(0, 24);
          await keys.create({ id: keyId, ownerId: acct, hashedKey: randomUUID() });
          await keys.setMonthlyLimit(keyId, limit);
        }
        const enqueuer = enqueuerFor(charging, acct, keyId);
        const go = () => enqueuer.enqueue({ runId: randomUUID(), sessionId: "s", prompt: "hi" });
        const since = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);
        const query = new MysqlRunChargeQuery(db);
        const shown = async () =>
          scope === "account"
            ? (await query.monthUsageByAccount(since, acct)).get(acct)
            : (await query.monthUsageByKey(acct, since)).get(keyId ?? "");
        const code = scope === "account" ? "account_limit_exceeded" : "key_limit_exceeded";

        const first = await go();
        await finish(first.id); // 实际 57.75,冻结 30,余额剩 20 先补上,欠 7.75
        await charging.settle(first.id, { final: true });
        expect(await charge(first.id)).toMatchObject({
          chargedMicro: "50000000",
          owedMicro: "7750000",
        });
        expect(await shown()).toBe(57_750_000n);
        // 欠着钱先被欠款拦下
        await expect(go()).rejects.toMatchObject({ code: "outstanding_debt" });
        expect((await wallet.balance(acct)).reservedMicroCredits).toBe("0");

        await wallet.credit({
          accountId: acct,
          amountMicroCredits: (100n * C).toString(),
          idempotencyKey: randomUUID(),
          actorId: "test",
          reason: "充值",
        });
        for (let i = 0; i < 20 && (await charge(first.id))?.state !== "settled"; i++) {
          await charging.sweep(500);
        }
        expect(await charge(first.id)).toMatchObject({ chargedMicro: "57750000", owedMicro: null });
        expect(await shown()).toBe(57_750_000n);
        await expect(go()).rejects.toMatchObject({ code });
      });
    }

    for (const scope of ["account", "key"] as const) {
      it(`跨月(${scope === "account" ? "账号" : "Key"}):月底受理 → 下月连续追加冻结 → 记在受理月份、受它的上限约束,展示同口径`, async () => {
        // 北京时间 1 月 31 日 23:30 与 2 月 1 日 0:30(月界按北京时间)
        const JAN = Date.UTC(2026, 0, 31, 15, 30);
        const FEB = Date.UTC(2026, 0, 31, 16, 30);
        const clock = { t: JAN };
        const { charging } = setup(30n * C, () => clock.t);
        const acct = await fund(1000n);
        let keyId: string | undefined;
        if (scope === "account") {
          await db.insert(users).values({
            id: acct,
            email: `xmonth-${acct}@example.test`,
            passwordHash: "x",
            role: "user",
            monthlyLimitMicroCredits: (50n * C).toString(),
          } as never);
        } else {
          const keys = new MysqlApiKeyRepo(db);
          keyId = randomUUID().slice(0, 24);
          await keys.create({ id: keyId, ownerId: acct, hashedKey: randomUUID() });
          await keys.setMonthlyLimit(keyId, (50n * C).toString());
        }
        const query = new MysqlRunChargeQuery(db);
        const shown = async (at: number) => {
          const since = billingMonthStart(at);
          return scope === "account"
            ? ((await query.monthUsageByAccount(since)).get(acct) ?? 0n)
            : ((await query.monthUsageByKey(acct, since)).get(keyId ?? "") ?? 0n);
        };
        const enqueuer = enqueuerFor(charging, acct, keyId);

        const r1 = await enqueuer.enqueue({ runId: randomUUID(), sessionId: "s", prompt: "hi" });
        clock.t = FEB;
        expect(await charging.topUp(r1.id)).toBe(true); // 1 月剩 20
        expect(await charging.topUp(r1.id)).toBe(false);
        expect(await charging.topUp(r1.id)).toBe(false);
        expect(await charge(r1.id)).toMatchObject({ reservedMicro: (50n * C).toString() });
        expect((await wallet.balance(acct)).reservedMicroCredits).toBe((50n * C).toString());
        expect(await shown(JAN)).toBe(50n * C);
        expect(await shown(FEB)).toBe(0n);

        const r2 = await enqueuer.enqueue({ runId: randomUUID(), sessionId: "s", prompt: "hi" });
        expect(await charge(r2.id)).toMatchObject({ reservedMicro: (30n * C).toString() });
        expect(await shown(FEB)).toBe(30n * C);
        expect(await shown(JAN)).toBe(50n * C);
      });
    }

    it("免除欠款与扣回:运行结案、流水留痕、余额不变;积分账目汇总按月计入(核对本月增量)", async () => {
      const { enqueue, charging } = setup(30n * C);
      const query = new MysqlRunChargeQuery(db);
      const before = await query.ledgerOverview(Date.now(), 1);
      const acct = await fund(50n);
      const runId = await enqueue(acct);
      await finish(runId);
      await charging.settle(runId, { final: true });
      expect(await charge(runId)).toMatchObject({ owedMicro: "7750000" });
      expect(await query.owedOf(acct)).toBe(7_750_000n);
      const mid = await query.ledgerOverview(Date.now(), 1);
      expect(BigInt(mid.owed) - BigInt(before.owed)).toBe(7_750_000n);

      const done = await charging.waiveDebts(acct, {
        actorId: "admin",
        reason: "故障",
        tag: "00000000000000aa",
      });
      expect(done).toEqual({ runs: 1, totalMicro: 7_750_000n });
      expect(await charge(runId)).toMatchObject({
        owedMicro: null,
        waivedMicro: "7750000",
        state: "settled",
        incomplete: 0,
      });
      expect(await query.owedOf(acct)).toBe(0n);
      const items = (await wallet.ledger(acct)).items;
      expect(items.find((e) => e.kind === "waive")).toMatchObject({
        reference: `waive:00000000000000aa:${runId}:0`,
        amountMicroCredits: "7750000",
        reason: "故障",
      });
      expect(await wallet.balance(acct)).toMatchObject({ availableMicroCredits: "0" });

      // 充值后不会再补扣已免除的;扣回从可用余额减
      await wallet.credit({
        accountId: acct,
        amountMicroCredits: (10n * C).toString(),
        idempotencyKey: randomUUID(),
        actorId: "test",
        reason: "充值",
      });
      expect(await charging.collectDebts(acct)).toBe(0);
      await wallet.debit({
        accountId: acct,
        amountMicroCredits: (4n * C).toString(),
        idempotencyKey: randomUUID(),
        actorId: "admin",
        reason: "误发",
      });
      expect(await wallet.balance(acct)).toMatchObject({
        availableMicroCredits: (6n * C).toString(),
      });

      const after = await query.ledgerOverview(Date.now(), 1);
      const m0 = before.months[0];
      const m1 = after.months[0];
      if (!m0 || !m1) throw new Error("missing month");
      const d = (a: string, b: string) => BigInt(a) - BigInt(b);
      // 本月:人工发放 50 + 10;消耗 50(冻结 30 + 补扣 20);扣回 4;免除 7.75
      expect(d(m1.inflow.manual, m0.inflow.manual)).toBe(60n * C);
      expect(d(m1.consumed, m0.consumed)).toBe(50n * C);
      expect(d(m1.debited, m0.debited)).toBe(4n * C);
      expect(d(m1.waived, m0.waived)).toBe(7_750_000n);
      expect(d(after.owed, before.owed)).toBe(0n);
      expect(d(after.available, before.available)).toBe(6n * C);
      expect(after.months).toHaveLength(1);
      expect((await query.ledgerOverview(Date.now(), 12)).months).toHaveLength(12);
    });

    it("同一幂等键并发两次、余额只够冻结一次:后到的拿到原任务(重复键),而不是 402", async () => {
      const { charging } = setup(50n * C);
      const acct = await fund(60n); // 冻 50 后只剩 10,低于 20 的门槛
      const enqueuer = enqueuerFor(charging, acct);
      const key = `idem-once-${randomUUID()}`;
      const req = () =>
        enqueuer.enqueue({
          runId: randomUUID(),
          sessionId: "s",
          prompt: "hi",
          idempotencyKey: key,
        });
      const out = await Promise.allSettled([req(), req()]);
      expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
      const failed = out.find((o) => o.status === "rejected") as PromiseRejectedResult;
      expect(failed.reason).toBeInstanceOf(DuplicateIdempotencyKey);
      expect((await wallet.balance(acct)).reservedMicroCredits).toBe((50n * C).toString());
    });

    it("同一幂等键并发两次、Key 月度上限只够一次:同样拿到原任务", async () => {
      const { charging } = setup(50n * C);
      const acct = await fund(10_000n);
      const keys = new MysqlApiKeyRepo(db);
      const keyId = randomUUID().slice(0, 24);
      await keys.create({ id: keyId, ownerId: acct, hashedKey: randomUUID() });
      await keys.setMonthlyLimit(keyId, (50n * C).toString());
      const enqueuer = enqueuerFor(charging, acct, keyId);
      const key = `idem-key-${randomUUID()}`;
      const req = () =>
        enqueuer.enqueue({
          runId: randomUUID(),
          sessionId: "s",
          prompt: "hi",
          idempotencyKey: key,
        });
      const out = await Promise.allSettled([req(), req()]);
      const failed = out.find((o) => o.status === "rejected") as PromiseRejectedResult;
      expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
      expect(failed.reason).toBeInstanceOf(DuplicateIdempotencyKey);
    });

    it("升级遗留:配置过美元上限、未按积分设置的账号 —— 拒绝受理;管理员设置后按新上限", async () => {
      const userRepo = new MysqlUserRepo(db);
      const acct = await fund(1000n);
      // 模拟升级前就存在的账号:只有旧美元上限,新积分上限列为 NULL(0047 迁移后的样子)
      await db.insert(users).values({
        id: acct,
        email: `legacy-${acct}@example.test`,
        passwordHash: "x",
        role: "user",
        monthlyQuotaMicroUsd: 5_000_000,
      } as never);
      expect((await userRepo.get(acct))?.legacyMonthlyLimitMicroUsd).toBe(5_000_000);

      await expect(setup().enqueue(acct)).rejects.toMatchObject({
        code: "account_limit_pending",
      });

      await userRepo.adminUpdate(acct, { monthlyLimitMicroCredits: (500n * C).toString() });
      const after = await userRepo.get(acct);
      expect(after?.legacyMonthlyLimitMicroUsd).toBeUndefined();
      expect(after?.monthlyLimitMicroCredits).toBe((500n * C).toString());
      await expect(setup().enqueue(acct)).resolves.toBeTruthy();

      // 明确设为不限,同样算处理完毕
      const other = await fund(1000n);
      await db.insert(users).values({
        id: other,
        email: `legacy-${other}@example.test`,
        passwordHash: "x",
        role: "user",
        monthlyQuotaMicroUsd: 0,
      } as never);
      await userRepo.adminUpdate(other, { monthlyLimitMicroCredits: null });
      expect((await userRepo.get(other))?.legacyMonthlyLimitMicroUsd).toBeUndefined();
      await expect(setup().enqueue(other)).resolves.toBeTruthy();
    });
  });
}
