import type { Capability } from "@/lib/modules/capabilities/domain/catalog";
import type { RunModelBinding } from "@/lib/modules/model-gateway/domain/resolve-run-models";
import { type RunPricing, isUnavailableAtAdmission } from "@/lib/shared";
import { describe, expect, it } from "vitest";
import { InMemoryChargeWorld } from "../../adapters/in-memory-run-charge-store";
import { billingMonthWindow } from "../../domain/run-charge";
import { ChargeRejected, RunCharging } from "../run-charging";

const C = 1_000_000n; // 1 积分
// 售价:输入 2310 积分/百万 token,输出 11550 积分/百万 token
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

function setup(reserve = 300n * C, now?: () => number) {
  const world = new InMemoryChargeWorld();
  const charging = new RunCharging({
    bind: async () => binding,
    reserveTargetOf: async () => reserve,
    pricedModels: async () => [model],
    transaction: world.transaction,
    now,
  });
  const admit = (runId: string, over: { accountId?: string; apiKeyId?: string | null } = {}) =>
    world.transaction(async (store) => {
      const p = await charging.admit(store, {
        runId,
        accountId: over.accountId ?? "u1",
        apiKeyId: over.apiKeyId ?? null,
        main: "m-main",
      });
      world.setRun(runId, {
        status: "pending",
        cost: null,
        pricing: isUnavailableAtAdmission(p) ? null : p,
        startedAt: null,
      });
      return p;
    });
  // 2 万输入 + 1 千输出 = 46.2 + 11.55 = 57.75 积分
  const finish = (runId: string, status = "success") =>
    world.setRun(runId, {
      status,
      pricing,
      startedAt: 1,
      cost: {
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
      },
    });
  return { world, charging, admit, finish };
}

const EXPECTED = 57_750_000n.toString();

describe("旧数据:已下线的试算留下的记录", () => {
  it("结束后只记应扣、实扣 0,钱包不动;运行中不再追加冻结;不占月度额度", async () => {
    const { world, charging, finish } = setup(30n * C);
    world.credit("u1", 1000n * C);
    await world.transaction((s) =>
      s.insert({
        runId: "old",
        accountId: "u1",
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
      }),
    );
    world.setRun("old", { status: "running", cost: null, pricing, startedAt: 1 });
    expect(await charging.topUp("old")).toBe(true);
    expect(world.balance("u1")).toEqual({ available: 1000n * C, reserved: 0n });
    finish("old");
    expect(await charging.settle("old")).toBe("settled");
    expect(world.charge("old")).toMatchObject({
      estimatedMicro: EXPECTED,
      chargedMicro: "0",
      state: "settled",
    });
    expect(world.balance("u1")).toEqual({ available: 1000n * C, reserved: 0n });
    const used = await world.transaction((s) =>
      s.monthUsage({ accountId: "u1", ...billingMonthWindow(Date.now()) }),
    );
    expect(used).toBe(0n);
  });
});

describe("受理与结算", () => {
  it("余额不足:拒绝,且整个事务回滚(不留 run_charges)", async () => {
    const { world, admit } = setup();
    world.credit("u1", 10n * C);
    await expect(admit("r1")).rejects.toBeInstanceOf(ChargeRejected);
    expect(world.charge("r1")).toBeNull();
    expect(world.balance("u1")).toEqual({ available: 10n * C, reserved: 0n });
  });

  it("冻结 min(目标, 可用);结束按实际扣除、其余释放", async () => {
    const { world, charging, admit, finish } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    expect(world.balance("u1")).toEqual({ available: 700n * C, reserved: 300n * C });
    finish("r1");
    await charging.settle("r1");
    expect(world.balance("u1")).toEqual({ available: 1000n * C - 57_750_000n, reserved: 0n });
    expect(world.charge("r1")).toMatchObject({ chargedMicro: EXPECTED, state: "settled" });
  });

  it("实际超出冻结:超出部分补扣;余额不够补扣记欠额并标待核对", async () => {
    const { world, charging, admit, finish } = setup(50n * C);
    world.credit("u1", 1000n * C);
    await admit("r1");
    finish("r1");
    await charging.settle("r1");
    expect(world.balance("u1").available).toBe(1000n * C - 57_750_000n);

    const t = setup(50n * C);
    t.world.credit("u1", 52n * C);
    await t.admit("r1");
    t.finish("r1");
    await t.charging.settle("r1");
    const c = t.world.charge("r1");
    // 欠款没收齐:保持可重试(暂记),充值后补扣
    expect(c).toMatchObject({ incomplete: true, state: "provisional" });
    expect(BigInt(c?.owedMicro ?? "0")).toBeGreaterThan(0n);
    expect(BigInt(c?.chargedMicro ?? "0") + BigInt(c?.owedMicro ?? "0")).toBe(57_750_000n);
  });

  it("同一 Key 并发两次运行,月度额度只够一次:只有一次成功", async () => {
    const { world, admit } = setup(300n * C);
    world.credit("u1", 10_000n * C);
    world.setKeyLimit("k1", 300n * C);
    const out = await Promise.allSettled([
      admit("r1", { apiKeyId: "k1" }),
      admit("r2", { apiKeyId: "k1" }),
    ]);
    expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    const rejected = out.find((o) => o.status === "rejected") as PromiseRejectedResult;
    expect((rejected.reason as ChargeRejected).code).toBe("key_limit_exceeded");
    expect(world.balance("u1").reserved).toBe(300n * C);
  });

  it("账号月度上限包含在途冻结;同账号不同 Key 共用余额", async () => {
    const { world, admit } = setup(300n * C);
    world.credit("u1", 500n * C);
    world.setAccountLimit("u1", 10_000n * C);
    await admit("r1", { apiKeyId: "k1" });
    await admit("r2", { apiKeyId: "k2" });
    expect(world.charge("r2")?.reservedMicro).toBe((200n * C).toString());
    await expect(admit("r3", { apiKeyId: "k3" })).rejects.toMatchObject({
      code: "insufficient_balance",
    });
  });
});

describe("运行中追加与停止", () => {
  it("接近冻结额自动追加;追加不成且已超出 → stop", async () => {
    const { world, charging, admit } = setup(30n * C);
    world.credit("u1", 70n * C);
    await admit("r1");
    // 1.1 万输入 = 25.41 积分 ≥ 30 的八成(24) → 追加一份 30
    expect(
      await charging.progress("r1", { input: 11_000, output: 0, cacheRead: 0, cacheWrite: 0 }),
    ).toBe("continue");
    expect(world.charge("r1")?.holds).toHaveLength(2);
    expect(world.balance("u1").reserved).toBe(60n * C);
    // 3 万输入 = 69.3 积分,只剩 10 积分可追加 → 追加 10;再涨到超出 70 且无余额 → stop
    expect(
      await charging.progress("r1", { input: 30_000, output: 0, cacheRead: 0, cacheWrite: 0 }),
    ).toBe("continue");
    expect(world.balance("u1")).toEqual({ available: 0n, reserved: 70n * C });
    expect(
      await charging.progress("r1", { input: 40_000, output: 0, cacheRead: 0, cacheWrite: 0 }),
    ).toBe("stop");
  });
});

describe("幂等与清扫", () => {
  it("运行未结束不结算;重复结算只生效一次", async () => {
    const { world, charging, admit, finish } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    expect(await charging.settle("r1")).toBe("pending");
    finish("r1");
    expect(await charging.settle("r1")).toBe("settled");
    expect(await charging.settle("r1")).toBe("none");
    expect(world.balance("u1").available).toBe(1000n * C - 57_750_000n);
  });

  it("模型不可用:照常建运行(执行时失败),冻结为 0", async () => {
    const world = new InMemoryChargeWorld();
    const { ModelUnavailable } = await import(
      "@/lib/modules/model-gateway/domain/resolve-run-models"
    );
    const charging = new RunCharging({
      bind: async () => {
        throw new ModelUnavailable("model_disabled", "停用");
      },
      reserveTargetOf: async () => 300n * C,
      pricedModels: async () => [model],
      transaction: world.transaction,
    });
    const p = await world.transaction((s) =>
      charging.admit(s, { runId: "r1", accountId: "u1", apiKeyId: null, main: "x" }),
    );
    // 不可执行的标记,而不是 null(null 会被当成缺快照的旧任务,执行时现解析)
    expect(p).toEqual({ unavailableAtAdmission: { code: "model_disabled", message: "停用" } });
    expect(world.charge("r1")).toMatchObject({ reservedMicro: "0", holds: [] });
  });
});

describe("取消后迟到的用量", () => {
  const cancelledNoCost = (world: InMemoryChargeWorld, id: string) =>
    world.setRun(id, { status: "cancelled", cost: null, pricing, startedAt: 1 });

  it("清扫时没有用量 → 暂记、释放冻结、标不完整;worker 补记后补扣一次,重复结算不再扣", async () => {
    const { world, charging, admit, finish } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    cancelledNoCost(world, "r1");
    expect(await charging.sweep()).toBe(1);
    expect(world.charge("r1")).toMatchObject({
      state: "provisional",
      incomplete: true,
      chargedMicro: "0",
    });
    expect(world.balance("u1")).toEqual({ available: 1000n * C, reserved: 0n });
    // 暂记、用量未到:再清扫、再结算都不动
    expect(await charging.sweep()).toBe(0);
    expect(await charging.settle("r1")).toBe("none");

    finish("r1", "cancelled"); // worker 收尾补记了真实花费
    expect(await charging.settle("r1", { final: true })).toBe("settled");
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      incomplete: false,
      estimatedMicro: EXPECTED,
      chargedMicro: EXPECTED,
    });
    expect(world.balance("u1")).toEqual({ available: 1000n * C - 57_750_000n, reserved: 0n });
    expect(await charging.settle("r1", { final: true })).toBe("none");
    expect(await charging.sweep()).toBe(0);
    expect(world.balance("u1").available).toBe(1000n * C - 57_750_000n);
  });

  it("worker 那次结算没成功:清扫看到暂记且用量已补记,同样补齐", async () => {
    const { world, charging, admit, finish } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    cancelledNoCost(world, "r1");
    await charging.sweep();
    finish("r1", "cancelled");
    expect(await charging.sweep()).toBe(1);
    expect(world.charge("r1")?.chargedMicro).toBe(EXPECTED);
    expect(world.balance("u1").available).toBe(1000n * C - 57_750_000n);
  });

  it("补扣时余额不够:记欠额、标待核对,实扣 + 欠额 = 应扣", async () => {
    const { world, charging, admit, finish } = setup(30n * C);
    world.credit("u1", 30n * C);
    await admit("r1");
    cancelledNoCost(world, "r1");
    await charging.sweep();
    // 暂记期间余额被别的运行用掉了一部分
    world.setRun("other", { status: "pending", cost: null, pricing, startedAt: null });
    await world.transaction((s) => s.reserveWallet("u1", "x", 10n * C));
    finish("r1", "cancelled");
    await charging.settle("r1", { final: true });
    const c = world.charge("r1");
    expect(c).toMatchObject({ state: "provisional", incomplete: true });
    expect(BigInt(c?.chargedMicro ?? "0") + BigInt(c?.owedMicro ?? "0")).toBe(57_750_000n);
    expect(BigInt(c?.owedMicro ?? "0")).toBeGreaterThan(0n);
  });

  it("从没开始执行就取消:确认没调用模型,直接按 0 结清,不标不完整", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    world.setRun("r1", { status: "cancelled", cost: null, pricing, startedAt: null });
    await charging.sweep();
    expect(world.charge("r1")).toMatchObject({ state: "settled", incomplete: false });
  });

  it("worker 确认用量已定且没有花费:直接结清,不留暂记", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    world.setRun("r1", { status: "failed", cost: null, pricing, startedAt: 1 });
    expect(await charging.settle("r1", { final: true })).toBe("settled");
    expect(world.charge("r1")).toMatchObject({ chargedMicro: "0", incomplete: false });
  });
});

describe("升级遗留的美元上限", () => {
  it("旧上限未按积分重新设置时拒绝(account_limit_pending),不当成不限", async () => {
    const { world, admit } = setup();
    world.credit("u1", 1000n * C);
    world.setLegacyPending("u1");
    await expect(admit("r1")).rejects.toMatchObject({ code: "account_limit_pending" });
    expect(world.balance("u1")).toEqual({ available: 1000n * C, reserved: 0n });
  });

  it("管理员按积分设置了上限之后按新上限执行", async () => {
    const { world, admit } = setup();
    world.credit("u1", 1000n * C);
    world.setLegacyPending("u1");
    world.setAccountLimit("u1", 500n * C);
    await admit("r1");
    expect(world.charge("r1")?.reservedMicro).toBe((300n * C).toString());
  });
});

describe("认不出模型或缺价目的部分:按本次运行主模型售价计,直接结清", () => {
  const usage = (models: [string, number][], complete = true) => ({
    input: 0,
    output: 0,
    metering: {
      source: "sdk_model_usage",
      complete,
      models: models.map(([modelId, input]) => ({
        modelId,
        inputTokens: input,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      })),
    },
  });

  it("认得出的按自己的价,认不出的按主模型价,结清不留暂记", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    // 1 万输入(主模型自己)+ 1 万输入(上游回报的模型名对不上)
    world.setRun("r1", {
      status: "failed",
      cost: usage([
        ["up-main", 10000],
        ["claude-x-20250929", 10000],
      ]),
      pricing,
      startedAt: 1,
    });
    expect(await charging.settle("r1", { final: true })).toBe("settled");
    const due = 46_200_000n;
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      incomplete: false,
      estimatedMicro: "46200000",
      chargedMicro: due.toString(),
    });
    expect(world.deducted("u1")).toBe(due);
  });

  it("没有按模型的明细:用总 token 数按主模型价计", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    world.setRun("r1", {
      status: "cancelled",
      cost: { input: 20000, output: 1000, partial: true },
      pricing,
      startedAt: 1,
    });
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({ state: "settled", chargedMicro: EXPECTED });
  });

  it("计量不完整(有条目解析不了)也按能解析的部分结清", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    world.setRun("r1", {
      status: "failed",
      cost: usage([["up-main", 10000]], false),
      pricing,
      startedAt: 1,
    });
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({ state: "settled", chargedMicro: "23100000" });
  });

  it("连主模型的价目都取不到:算不出,暂记、不扣", async () => {
    const world = new InMemoryChargeWorld();
    world.credit("u1", 1000n * C);
    const charging = new RunCharging({
      bind: async () => binding,
      reserveTargetOf: async () => 300n * C,
      pricedModels: async () => null,
      transaction: world.transaction,
    });
    await world.transaction((st) =>
      charging.admit(st, { runId: "r1", accountId: "u1", apiKeyId: null, main: "m-main" }),
    );
    world.setRun("r1", {
      status: "failed",
      cost: usage([["up-main", 10000]]),
      pricing,
      startedAt: 1,
    });
    expect(await charging.settle("r1", { final: true })).toBe("provisional");
    expect(world.charge("r1")).toMatchObject({ chargedMicro: "0", incomplete: true });
  });

  it("同一运行补扣多次(快照 1 万 → 快照 2 万 → 最终 3 万):每次编号不同,不漏扣", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    const snap = (n: number, seq: number) => ({ ...usage([["up-main", n]]), seq });
    world.setRun("r1", {
      status: "failed",
      cost: null,
      usageSnapshot: snap(10000, 1),
      pricing,
      startedAt: 1,
    });
    await charging.sweep(); // 快照暂记 23.1
    world.setRun("r1", {
      status: "failed",
      cost: null,
      usageSnapshot: snap(20000, 2),
      pricing,
      startedAt: 1,
    });
    await charging.sweep(); // 再补 23.1
    world.setRun("r1", {
      status: "failed",
      cost: usage([["up-main", 30000]]),
      usageSnapshot: snap(20000, 2),
      pricing,
      startedAt: 1,
    });
    await charging.sweep(); // 最终费用:再补 23.1
    expect(world.charge("r1")).toMatchObject({ state: "settled", chargedMicro: "69300000" });
    expect(world.deducted("u1")).toBe(69_300_000n);
  });
});

describe("补结算以真实已扣为基准(费用先往下、再往上修正)", () => {
  // 输入 2310 积分/百万 token:4 万 = 92.4,3 万 = 69.3,5 万 = 115.5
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
  let seq = 0;
  const asRun = (c: unknown) =>
    (c as { metering?: { complete?: boolean } } | null)?.metering?.complete === false
      ? {
          status: "cancelled",
          cost: null,
          usageSnapshot: { ...(c as object), seq: ++seq },
          pricing,
          startedAt: 1,
        }
      : { status: "cancelled", cost: c, pricing, startedAt: 1 };
  const A = 92_400_000n;
  const B = 69_300_000n;
  const D = 115_500_000n;

  const liveFlow = () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    // 还不是最终费用的一步(complete=false)走期限内的快照:暂记,费用之后还会变
    const set = (c: unknown) => world.setRun("r1", asRun(c));
    const check = (charged: bigint, refunded: bigint, estimated: bigint, state: string) => {
      expect(world.charge("r1")).toMatchObject({
        chargedMicro: charged.toString(),
        refundedMicro: refunded ? refunded.toString() : null,
        estimatedMicro: estimated.toString(),
        state,
      });
      // 记录的净扣 = 钱包真正扣掉的净额 = 余额减少的
      expect(world.deducted("u1")).toBe(charged);
      expect(world.balance("u1")).toEqual({ available: 1000n * C - charged, reserved: 0n });
    };
    return { world, charging, admit, set, check };
  };

  it("暂记 92.4 → 修正为 69.3 但仍不完整(不退)→ 补齐 115.5 补扣 23.1 → 重复结算不再扣", async () => {
    const { charging, admit, set, check } = liveFlow();
    await admit("r1");

    set(cost(40000, false));
    expect(await charging.settle("r1", { final: true })).toBe("provisional");
    check(A, 0n, A, "provisional");

    set(cost(30000, false)); // 往下修正,但费用仍不完整:不能确认应扣减少,不退
    expect(await charging.sweep()).toBe(1);
    check(A, 0n, B, "provisional");
    expect(await charging.sweep()).toBe(0);

    set(cost(50000, true)); // 补齐
    expect(await charging.sweep()).toBe(1);
    check(D, 0n, D, "settled"); // 从净扣 92.4 补到 115.5

    expect(await charging.sweep()).toBe(0);
    expect(await charging.settle("r1", { final: true })).toBe("none");
    check(D, 0n, D, "settled");
  });

  it("已扣非零 → 取不到锁定价目时不退;最终费用只有总 token(无明细)时按主模型价算出减少,只退差额一次", async () => {
    const { charging, admit, set, check } = liveFlow();
    await admit("r1");
    set(cost(40000, false)); // 快照暂记 92.4
    await charging.settle("r1", { final: true });
    check(A, 0n, A, "provisional");

    // 另一个运行:锁定价目取不到 —— 算不出不等于应扣减少,不退
    const noPrice = setup();
    noPrice.world.credit("u1", 1000n * C);
    await noPrice.admit("r2");
    noPrice.world.setRun("r2", {
      status: "cancelled",
      cost: cost(40000, true),
      pricing,
      startedAt: 1,
    });
    await noPrice.charging.settle("r2", { final: true });
    const missing = new RunCharging({
      bind: async () => binding,
      reserveTargetOf: async () => 300n * C,
      pricedModels: async () => null,
      transaction: noPrice.world.transaction,
    });
    noPrice.world.setRun("r2", {
      status: "cancelled",
      cost: cost(30000, true),
      pricing,
      startedAt: 1,
    });
    await missing.settle("r2", { final: true });
    expect(noPrice.world.charge("r2")).toMatchObject({
      chargedMicro: A.toString(),
      refundedMicro: null,
    });
    expect(noPrice.world.deducted("u1")).toBe(A);

    // 最终费用到了,只有总 token:3 万输入按主模型价 69.3 → 退差额 23.1
    set({ input: 30000, output: 0, partial: true });
    expect(await charging.sweep()).toBe(1);
    check(B, A - B, B, "settled");
    expect(await charging.sweep()).toBe(0);
    expect(await charging.settle("r1", { final: true })).toBe("none");
    check(B, A - B, B, "settled");
  });

  it("用量完整的首次结算就少于冻结时,冻结释放即可,不产生退还", async () => {
    const { world, charging, admit, set } = liveFlow();
    await admit("r1");
    set(cost(30000, true));
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({ chargedMicro: B.toString(), refundedMicro: null });
    expect(world.deducted("u1")).toBe(B);
  });
});

describe("欠款补扣", () => {
  it("超过冻结额 → 余额能补多少补多少,剩下的记欠 → 欠着不能发起新运行 → 充值后立刻补齐 → 重复执行不再扣", async () => {
    // 单次冻结 30,余额 50:实际 57.75,冻结扣 30,超出的 27.75 先用剩下的 20 补上,欠 7.75
    const { world, charging, admit, finish } = setup(30n * C);
    world.credit("u1", 50n * C);
    await admit("r1");
    finish("r1");
    expect(await charging.settle("r1", { final: true })).toBe("provisional");
    expect(world.charge("r1")).toMatchObject({
      state: "provisional",
      incomplete: true,
      chargedMicro: (50n * C).toString(),
      owedMicro: "7750000",
    });
    expect(world.deducted("u1")).toBe(50n * C);
    expect(world.balance("u1")).toEqual({ available: 0n, reserved: 0n });

    // 余额为 0:清扫不捞它,重复结算也扣不到、不重复记欠
    expect(await charging.sweep()).toBe(0);
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({ owedMicro: "7750000", chargedMicro: "50000000" });

    // 欠着钱:不能发起新运行
    await expect(admit("r2")).rejects.toMatchObject({ code: "outstanding_debt" });
    expect(world.charge("r2")).toBeNull();

    // 充值到账后立刻收回欠款,不用等清扫
    world.credit("u1", 100n * C);
    expect(await charging.collectDebts("u1")).toBe(0);
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      incomplete: false,
      chargedMicro: "57750000",
      owedMicro: null,
    });
    expect(world.deducted("u1")).toBe(57_750_000n);
    expect(world.balance("u1")).toEqual({ available: 150n * C - 57_750_000n, reserved: 0n });
    // 结清后又能发起
    await expect(admit("r3")).resolves.toBeTruthy();

    // 重复执行:不再扣
    expect(await charging.collectDebts("u1")).toBe(0);
    expect(await charging.settle("r1", { final: true })).toBe("none");
    expect(world.deducted("u1")).toBe(57_750_000n);
  });

  it("充值后余额仍不够还清:先收一部分,剩下的继续欠着,仍不能发起", async () => {
    const { world, charging, admit, finish } = setup(30n * C);
    world.credit("u1", 30n * C);
    await admit("r1");
    finish("r1");
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({ chargedMicro: "30000000", owedMicro: "27750000" });
    world.credit("u1", 10n * C);
    expect(await charging.collectDebts("u1")).toBe(1);
    expect(world.charge("r1")).toMatchObject({ chargedMicro: "40000000", owedMicro: "17750000" });
    expect(world.balance("u1").available).toBe(0n);
    await expect(admit("r2")).rejects.toMatchObject({ code: "outstanding_debt" });
    // 清扫兜底:又有了余额也会去收
    world.credit("u1", 100n * C);
    expect(await charging.sweep()).toBe(1);
    expect(world.charge("r1")).toMatchObject({ chargedMicro: "57750000", owedMicro: null });
  });
});

describe("免除欠款(管理员)", () => {
  it("欠着的运行结案:欠额记为已免除、不再补扣,流水留痕,余额不变;之后能发起运行", async () => {
    const { world, charging, admit, finish } = setup(30n * C);
    world.credit("u1", 30n * C);
    await admit("r1");
    finish("r1");
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({ owedMicro: "27750000" });
    await expect(admit("r2")).rejects.toMatchObject({ code: "outstanding_debt" });

    const done = await charging.waiveDebts("u1", {
      actorId: "admin",
      reason: "故障",
      tag: "00000000000000aa",
    });
    expect(done).toEqual({ runs: 1, totalMicro: 27_750_000n });
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      incomplete: false,
      chargedMicro: "30000000",
      owedMicro: null,
      waivedMicro: "27750000",
    });
    expect(world.waivers("u1")).toEqual([
      {
        reference: "waive:00000000000000aa:r1:0",
        accountId: "u1",
        amount: 27_750_000n,
        actorId: "admin",
        reason: "故障",
      },
    ]);
    expect(world.balance("u1")).toEqual({ available: 0n, reserved: 0n });
    // 免除只是不收钱:本月用量照样算这 57.75,月度上限不因此放宽
    const w = billingMonthWindow(Date.now());
    expect(
      await world.transaction((s) =>
        s.monthUsage({ accountId: "u1", since: w.since, until: w.until }),
      ),
    ).toBe(57_750_000n);

    // 再充值也不会去补扣已免除的
    world.credit("u1", 100n * C);
    expect(await charging.collectDebts("u1")).toBe(0);
    expect(await charging.sweep()).toBe(0);
    expect(world.balance("u1").available).toBe(100n * C);
    await expect(admit("r2")).resolves.toBeTruthy();
    // 没有欠款:什么也不做
    expect(
      await charging.waiveDebts("u1", { actorId: "admin", reason: "x", tag: "00000000000000bb" }),
    ).toEqual({
      runs: 0,
      totalMicro: 0n,
    });
  });

  it("待核对(按快照暂记)的运行免除欠款后仍待核对;最终费用更低时多扣的照常退还,已免除的不再补扣", async () => {
    const { world, charging, admit } = setup(30n * C);
    world.credit("u1", 40n * C);
    await admit("r1");
    const usage = (input: number) => ({
      input,
      output: 1000,
      metering: {
        source: "sdk_model_usage",
        complete: true,
        models: [
          {
            modelId: "up-main",
            inputTokens: input,
            outputTokens: 1000,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
        ],
      },
    });
    // worker 挂了:只有运行中的快照(57.75),期限内暂记。冻结扣 30,补扣 10,欠 17.75
    world.setRun("r1", {
      status: "failed",
      pricing,
      startedAt: 1,
      endedAt: Date.now(),
      cost: null,
      usageSnapshot: usage(20000),
    });
    await charging.settle("r1");
    expect(world.charge("r1")).toMatchObject({
      state: "provisional",
      chargedMicro: "40000000",
      owedMicro: "17750000",
    });
    await charging.waiveDebts("u1", { actorId: "admin", reason: "故障", tag: "00000000000000aa" });
    // 用量还不完整:免除后仍待核对,不就此结案
    expect(world.charge("r1")).toMatchObject({
      state: "provisional",
      owedMicro: null,
      waivedMicro: "17750000",
    });

    // 最终费用到了:5 千输入 + 1 千输出 = 11.55 + 11.55 = 23.1,已扣 40 → 退 16.9
    world.setRun("r1", {
      status: "failed",
      pricing,
      startedAt: 1,
      endedAt: Date.now(),
      cost: usage(5000),
    });
    world.credit("u1", 100n * C);
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      chargedMicro: "23100000",
      owedMicro: null,
    });
    expect(world.balance("u1").available).toBe(100n * C + 16_900_000n);
  });

  it("免除后最终费用反而更高:只补超出已免除的部分", async () => {
    const { world, charging, admit } = setup(30n * C);
    world.credit("u1", 40n * C);
    await admit("r1");
    const usage = (input: number) => ({
      input,
      output: 1000,
      metering: {
        source: "sdk_model_usage",
        complete: true,
        models: [
          {
            modelId: "up-main",
            inputTokens: input,
            outputTokens: 1000,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
        ],
      },
    });
    world.setRun("r1", {
      status: "failed",
      pricing,
      startedAt: 1,
      endedAt: Date.now(),
      cost: null,
      usageSnapshot: usage(20000),
    });
    await charging.settle("r1"); // 应扣 57.75,扣 40,欠 17.75
    await charging.waiveDebts("u1", { actorId: "admin", reason: "故障", tag: "00000000000000aa" });
    // 最终 3 万输入 = 69.3 + 11.55 = 80.85:超出 57.75 的 23.1 才补扣
    world.setRun("r1", {
      status: "failed",
      pricing,
      startedAt: 1,
      endedAt: Date.now(),
      cost: usage(30000),
    });
    world.credit("u1", 100n * C);
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      chargedMicro: "63100000",
      owedMicro: null,
      waivedMicro: "17750000",
    });
    expect(world.balance("u1").available).toBe(100n * C - 23_100_000n);
  });
});

describe("月度上限计入已确认的欠额", () => {
  const window = billingMonthWindow(Date.now());
  for (const scope of ["account", "key"] as const) {
    it(`${scope === "account" ? "账号" : "Key"}:实际超限并留欠 → 再次发起被拒;充值补扣后月度已用不变、仍被拒`, async () => {
      // 上限 50;单次冻结 30;余额 50。实际 57.75:冻结扣 30,欠 27.75,钱包剩 20
      const { world, charging, admit, finish } = setup(30n * C);
      world.credit("u1", 50n * C);
      if (scope === "account") world.setAccountLimit("u1", 50n * C);
      else world.setKeyLimit("k1", 50n * C);
      const apiKeyId = scope === "key" ? "k1" : null;
      const used = () =>
        world.transaction((s) =>
          s.monthUsage(
            scope === "account" ? { accountId: "u1", ...window } : { apiKeyId: "k1", ...window },
          ),
        );
      const code = scope === "account" ? "account_limit_exceeded" : "key_limit_exceeded";

      await admit("r1", { apiKeyId });
      finish("r1");
      await charging.settle("r1", { final: true });
      // 余额剩 20 先补上,欠 7.75
      expect(world.charge("r1")).toMatchObject({ chargedMicro: "50000000", owedMicro: "7750000" });
      expect(await used()).toBe(57_750_000n); // 实扣 50 + 欠 7.75,不是只算实扣

      // 欠着钱先被欠款拦下
      await expect(admit("r2", { apiKeyId })).rejects.toMatchObject({ code: "outstanding_debt" });
      expect(world.charge("r2")).toBeNull();
      expect(world.balance("u1")).toEqual({ available: 0n, reserved: 0n });

      // 充值补扣:欠额转实扣,月度已用不变;欠款结清后仍被月度上限拦住
      world.credit("u1", 100n * C);
      await charging.sweep();
      expect(world.charge("r1")).toMatchObject({ chargedMicro: "57750000", owedMicro: null });
      expect(await used()).toBe(57_750_000n);
      await expect(admit("r3", { apiKeyId })).rejects.toMatchObject({ code });
    });
  }
});

describe("跨月运行:月度占用按受理月份归属", () => {
  // 北京时间 1 月 31 日 23:30 与 2 月 1 日 0:30(月界按北京时间)
  const JAN_31 = Date.UTC(2026, 0, 31, 15, 30);
  const FEB_1 = Date.UTC(2026, 0, 31, 16, 30);
  for (const scope of ["account", "key"] as const) {
    it(`${scope === "account" ? "账号" : "Key"}:月底受理 → 推进到下月 → 连续追加冻结,追加记在受理月份且受它的上限约束`, async () => {
      const clock = { t: JAN_31 };
      const { world, charging, admit } = setup(30n * C, () => clock.t);
      world.credit("u1", 1000n * C); // 余额充足,只有月度上限能拦
      if (scope === "account") world.setAccountLimit("u1", 50n * C);
      else world.setKeyLimit("k1", 50n * C);
      const apiKeyId = scope === "key" ? "k1" : null;
      const usage = (at: number) =>
        world.transaction((s) =>
          s.monthUsage({
            ...(scope === "account" ? { accountId: "u1" } : { apiKeyId: "k1" }),
            ...billingMonthWindow(at),
          }),
        );

      await admit("r1", { apiKeyId }); // 1 月受理,冻结 30
      clock.t = FEB_1; // 运行跨进 2 月
      expect(await charging.topUp("r1")).toBe(true); // 1 月只剩 20:只追加 20
      expect(await charging.topUp("r1")).toBe(false); // 1 月已满:不再追加
      expect(await charging.topUp("r1")).toBe(false);

      expect(world.charge("r1")?.reservedMicro).toBe((50n * C).toString());
      expect(world.balance("u1")).toEqual({ available: 950n * C, reserved: 50n * C });
      // 追加的冻结没有从统计里消失:全部记在 1 月
      expect(await usage(JAN_31)).toBe(50n * C);
      expect(await usage(FEB_1)).toBe(0n);

      // 2 月受理的新运行用 2 月的额度
      await admit("r2", { apiKeyId });
      expect(world.charge("r2")?.reservedMicro).toBe((30n * C).toString());
      expect(await usage(FEB_1)).toBe(30n * C);
      expect(await usage(JAN_31)).toBe(50n * C);
    });
  }
});

describe("没有最终费用时按运行中的用量快照结算", () => {
  // 快照:1 万输入(23.1 积分);最终费用:2 万输入 + 1 千输出(57.75 积分)
  const snapshot = {
    input: 10000,
    output: 0,
    partial: true,
    metering: {
      source: "sdk_model_usage",
      complete: true, // 快照自己说完整,结算也要按不完整对待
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

  it("worker 中途挂掉(没有最终费用)→ 按快照计价、保留暂记 → 最终费用补写后只补差额", async () => {
    const { world, charging, admit, finish } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    world.setRun("r1", {
      status: "failed",
      cost: null,
      usageSnapshot: snapshot,
      pricing,
      startedAt: 1,
    });
    expect(await charging.sweep()).toBe(1);
    const first = 23_100_000n;
    expect(world.charge("r1")).toMatchObject({
      state: "provisional",
      incomplete: true,
      estimatedMicro: "23100000",
      chargedMicro: first.toString(),
    });
    expect(await charging.sweep()).toBe(0); // 快照没变:不再处理

    // 恢复记录补写了最终费用
    finish("r1", "failed");
    expect(await charging.sweep()).toBe(1);
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      incomplete: false,
      estimatedMicro: EXPECTED,
      chargedMicro: 57_750_000n.toString(),
    });
    expect(world.deducted("u1")).toBe(57_750_000n);
    expect(await charging.sweep()).toBe(0);
  });

  it("有最终费用时不看快照", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    world.setRun("r1", {
      status: "success",
      cost: {
        input: 0,
        output: 0,
        metering: { source: "sdk_model_usage", complete: true, models: [] },
      },
      usageSnapshot: snapshot,
      pricing,
      startedAt: 1,
    });
    await charging.settle("r1", { final: true });
    expect(world.charge("r1")).toMatchObject({ chargedMicro: "0" });
  });
});

describe("快照与最终费用内容完全相同", () => {
  // 结算消息之后的快照就是最终费用:内容一模一样
  const full = {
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
  for (const via of ["清扫", "直接最终结算"] as const) {
    it(`完整费用先作为快照暂记 → 原样补进最终费用 → ${via}转已结清,不重复扣`, async () => {
      const { world, charging, admit } = setup();
      world.credit("u1", 1000n * C);
      await admit("r1");
      world.setRun("r1", {
        status: "failed",
        cost: null,
        usageSnapshot: full,
        pricing,
        startedAt: 1,
      });
      await charging.sweep();
      const due = 57_750_000n;
      expect(world.charge("r1")).toMatchObject({
        state: "provisional",
        incomplete: true,
        estimatedMicro: EXPECTED,
        chargedMicro: due.toString(),
      });

      world.setRun("r1", {
        status: "failed",
        cost: structuredClone(full),
        usageSnapshot: full,
        pricing,
        startedAt: 1,
      });
      if (via === "清扫") expect(await charging.sweep()).toBe(1);
      else expect(await charging.settle("r1", { final: true })).toBe("settled");
      expect(world.charge("r1")).toMatchObject({
        state: "settled",
        incomplete: false,
        estimatedMicro: EXPECTED,
        chargedMicro: due.toString(),
      });
      expect(world.deducted("u1")).toBe(due);
      expect(world.balance("u1")).toEqual({ available: 1000n * C - due, reserved: 0n });
      expect(await charging.sweep()).toBe(0);
    });
  }
});

describe("worker 中途挂掉:等最终费用 24 小时", () => {
  const H = 3600_000;
  /** 模拟时间过去:把运行结束时刻往前挪 */
  const elapse = async (world: InMemoryChargeWorld, ms: number) => {
    await world.transaction(async (s) => {
      const run = await s.runForSettle("r1");
      if (run) world.setRun("r1", { ...run, endedAt: (run.endedAt ?? Date.now()) - ms });
    });
  };
  // 快照:1 万输入(23.1 积分)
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
  it("有快照 —— 期限内暂记;过了 24 小时仍没有最终费用就按快照结清,之后不再处理", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    const ended = (agoMs: number) =>
      world.setRun("r1", {
        status: "failed",
        cost: null,
        usageSnapshot: snapshot,
        pricing,
        startedAt: 1,
        endedAt: Date.now() - agoMs,
      });
    const due = 23_100_000n;
    ended(1 * H);
    await charging.sweep();
    expect(world.charge("r1")).toMatchObject({ state: "provisional", incomplete: true });
    expect(await charging.sweep()).toBe(0);

    await elapse(world, 24 * H);
    expect(await charging.sweep()).toBe(1);
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      incomplete: false,
      estimatedMicro: "23100000",
      chargedMicro: due.toString(),
    });
    expect(await charging.sweep()).toBe(0);
    expect(world.deducted("u1")).toBe(due);

    // 期限过后才补到的最终费用:已结清,不再改(也不重复扣)
    world.setRun("r1", {
      status: "failed",
      cost: { ...snapshot, input: 20000 },
      usageSnapshot: snapshot,
      pricing,
      startedAt: 1,
      endedAt: Date.now() - 26 * H,
    });
    await charging.sweep();
    expect(world.charge("r1")?.state).toBe("settled");
    expect(world.deducted("u1")).toBe(due);
  });

  it("没有快照也没有费用(第一次收到用量前就挂了)—— 期限内暂记,过期按 0 结清", async () => {
    const { world, charging, admit } = setup();
    world.credit("u1", 1000n * C);
    await admit("r1");
    const ended = (agoMs: number) =>
      world.setRun("r1", {
        status: "failed",
        cost: null,
        pricing,
        startedAt: 1,
        endedAt: Date.now() - agoMs,
      });
    ended(1 * H);
    await charging.sweep();
    expect(world.charge("r1")).toMatchObject({ state: "provisional" });
    expect(world.balance("u1")).toEqual({ available: 1000n * C, reserved: 0n });
    await elapse(world, 24 * H);
    expect(await charging.sweep()).toBe(1);
    expect(world.charge("r1")).toMatchObject({
      state: "settled",
      incomplete: false,
      chargedMicro: "0",
    });
    expect(await charging.sweep()).toBe(0);
  });
});
