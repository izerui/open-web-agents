// RunRepo 的【端口契约】测试套件。
//
// 内存 fake 与 MySQL adapter 跑同一套断言 —— 这是"基础设施可替换"从口号变成事实的地方:
// 只要新 adapter 通过本套件,上层就能无感替换。
//
// 时间一律由调用方传入(now 参数),不读系统时钟,故契约可确定性地断言租约边界。

import { DuplicateIdempotencyKey, type RunRepo } from "@/lib/modules/run/ports";
import { describe, expect, it } from "vitest";

export interface ContractHarness {
  /** 每个用例前拿一个干净的 repo。 */
  makeRepo(): Promise<RunRepo>;
  /** 用例后清理(关连接等)。 */
  cleanup?(): Promise<void>;
}

export function runRepoContract(name: string, harness: ContractHarness): void {
  describe(`RunRepo 契约:${name}`, () => {
    it("新建的 run 处于 pending 且无租约", async () => {
      const repo = await harness.makeRepo();
      const run = await repo.create({ id: "r1", sessionId: "s1" });
      expect(run.state).toBe("pending");
      expect(run.leaseUntil).toBeNull();
    });

    it("认领 pending 并置租约到 now+leaseMs", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      const claimed = await repo.claimNext(1000, 100);
      expect(claimed?.id).toBe("r1");
      expect(claimed?.state).toBe("running");
      expect(claimed?.leaseUntil).toBe(1100);
    });

    it("队列空时认领返回 null", async () => {
      const repo = await harness.makeRepo();
      expect(await repo.claimNext(1000, 100)).toBeNull();
    });

    it("租约未过期的 running 不会被重复认领", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      expect(await repo.claimNext(1000, 500)).toBeNull();
    });

    it("【至多一次】租约过期的 running 不会被重新认领 —— 重跑会重放外部副作用", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      expect(await repo.claimNext(1000, 2000)).toBeNull();
    });

    it("租约过期的 running 不阻塞同会话的下一轮", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      await new Promise((r) => setTimeout(r, 1100)); // MySQL created_at 精度到秒,保证先后
      await repo.create({ id: "r2", sessionId: "s1" });
      expect((await repo.claimNext(1000, 2000))?.id).toBe("r2");
    });

    it("并发认领同一个 run 只有一个成功(乐观锁)", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      const results = await Promise.all([
        repo.claimNext(1000, 100),
        repo.claimNext(1000, 100),
        repo.claimNext(1000, 100),
      ]);
      expect(results.filter((r) => r !== null)).toHaveLength(1);
    });

    it("touch 续租可阻止被抢走", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      await repo.touch("r1", 5000);
      expect(await repo.claimNext(1000, 2000)).toBeNull();
    });

    it("complete 落终态并清租约,不再被认领", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      await repo.complete("r1", "success");
      const run = await repo.get("r1");
      expect(run?.state).toBe("success");
      expect(run?.leaseUntil).toBeNull();
      expect(await repo.claimNext(1000, 9999)).toBeNull();
    });

    it("reclaimOrphans 把过期 running 判为 failed,并返回被判定的运行", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      const reclaimed = await repo.reclaimOrphans(2000);
      expect(reclaimed.map((r) => [r.id, r.sessionId])).toEqual([["r1", "s1"]]);
      expect((await repo.get("r1"))?.state).toBe("failed");
      // 判了失败就不会再被认领,也不会被第二次回收
      expect(await repo.claimNext(1000, 3000)).toBeNull();
      expect(await repo.reclaimOrphans(3000)).toEqual([]);
    });

    it("并发回收时每条运行只归一个回收者(失败事件恰好发一次)", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.create({ id: "r2", sessionId: "s2" });
      await repo.claimNext(1000, 100);
      await repo.claimNext(1000, 100);
      const results = await Promise.all([
        repo.reclaimOrphans(2000),
        repo.reclaimOrphans(2000),
        repo.reclaimOrphans(2000),
      ]);
      expect(
        results
          .flat()
          .map((r) => r.id)
          .sort(),
      ).toEqual(["r1", "r2"]);
    });

    it("reclaimOrphans 不动租约内的 running", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      expect(await repo.reclaimOrphans(500)).toEqual([]);
    });

    it("reclaimOrphans 不动已完成的 run", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.claimNext(1000, 100);
      await repo.complete("r1", "success");
      expect(await repo.reclaimOrphans(99999)).toEqual([]);
    });

    it("expireQueued 只把创建早于期限、还在排队的判为 failed;执行中、已结束的不动", async () => {
      const repo = await harness.makeRepo();
      // 先建并认领 running(认领取最早的 pending),再建并跑完 done,最后建 queued
      await repo.create({ id: "running", sessionId: "s2" });
      expect((await repo.claimNext(60_000, Date.now()))?.id).toBe("running");
      await repo.create({ id: "done", sessionId: "s3" });
      expect((await repo.claimNext(60_000, Date.now()))?.id).toBe("done");
      await repo.complete("done", "success");
      await repo.create({ id: "queued", sessionId: "s1" });

      // 期限早于创建:都不动
      expect(await repo.expireQueued(Date.now() - 60_000)).toEqual([]);
      const age = await repo.oldestQueuedAgeMs();
      expect(age).not.toBeNull();
      expect(age as number).toBeGreaterThanOrEqual(0);

      const expired = await repo.expireQueued(Date.now() + 60_000);
      expect(expired.map((r) => [r.id, r.sessionId])).toEqual([["queued", "s1"]]);
      expect((await repo.get("queued"))?.state).toBe("failed");
      expect((await repo.get("running"))?.state).toBe("running");
      expect((await repo.get("done"))?.state).toBe("success");
      // 判了失败不会再被认领,也不会第二次判定
      expect(await repo.claimNext(60_000, Date.now())).toBeNull();
      expect(await repo.expireQueued(Date.now() + 60_000)).toEqual([]);
    });

    it("并发判排队超时时每条运行只归一方;队列空时最早排队时长为 null", async () => {
      const repo = await harness.makeRepo();
      expect(await repo.oldestQueuedAgeMs()).toBeNull();
      await repo.create({ id: "q1", sessionId: "s1" });
      await repo.create({ id: "q2", sessionId: "s2" });
      const results = await Promise.all([
        repo.expireQueued(Date.now() + 60_000),
        repo.expireQueued(Date.now() + 60_000),
        repo.expireQueued(Date.now() + 60_000),
      ]);
      expect(
        results
          .flat()
          .map((r) => r.id)
          .sort(),
      ).toEqual(["q1", "q2"]);
      expect(await repo.oldestQueuedAgeMs()).toBeNull();
    });

    it("幂等键:重复 create 抛 DuplicateIdempotencyKey,且能按键找回原运行", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1", idempotencyKey: "k:abc" });
      await expect(
        repo.create({ id: "r2", sessionId: "s2", idempotencyKey: "k:abc" }),
      ).rejects.toBeInstanceOf(DuplicateIdempotencyKey);
      expect((await repo.findByIdempotencyKey("k:abc"))?.id).toBe("r1");
      expect(await repo.get("r2")).toBeNull();
      expect(await repo.findByIdempotencyKey("k:none")).toBeNull();
    });

    it("不带幂等键的运行互不冲突", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.create({ id: "r2", sessionId: "s1" });
      expect(await repo.get("r2")).not.toBeNull();
    });

    it("同一会话串行认领,不同会话仍可并行", async () => {
      const repo = await harness.makeRepo();
      await repo.create({ id: "r1", sessionId: "s1" });
      await repo.create({ id: "r2", sessionId: "s1" });
      await repo.create({ id: "r3", sessionId: "s2" });

      const first = await repo.claimNext(1000, 100);
      const parallel = await repo.claimNext(1000, 100);
      expect(first?.id).toBe("r1");
      expect(parallel?.id).toBe("r3");

      expect(await repo.claimNext(1000, 100)).toBeNull();
      await repo.complete("r1", "success", first?.fence);
      expect((await repo.claimNext(1000, 100))?.id).toBe("r2");
    });

    it("get 不存在的 run 返回 null", async () => {
      const repo = await harness.makeRepo();
      expect(await repo.get("nope")).toBeNull();
    });

    // 取消。状态机里 pending/running --cancel--> cancelled 两条边一直写着,
    // 但曾经【没有任何生产者】—— 界面上的"停止"只调 fetch 的 abort,而运行不绑定在
    // 那个 HTTP 请求上,服务端 agent 继续跑到底并落 success。cancelled 是不可达状态,
    // 用户以为停了其实没停,费用与副作用继续产生。
    describe("cancel", () => {
      it("排队中的运行可以取消", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "r1", sessionId: "s1" });
        expect(await repo.cancel("r1")).toBe(true);
        expect((await repo.get("r1"))?.state).toBe("cancelled");
      });

      it("执行中的运行可以取消,并清掉租约", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "r1", sessionId: "s1" });
        await repo.claimNext(30_000, 1000);
        expect(await repo.cancel("r1")).toBe(true);
        const r = await repo.get("r1");
        expect(r?.state).toBe("cancelled");
        expect(r?.leaseUntil).toBeNull();
      });

      it("【中止执行】取消后续租返回 false —— 这是 worker 中止本轮的唯一信号", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "r1", sessionId: "s1" });
        const claimed = await repo.claimNext(30_000, 1000);
        expect(await repo.touch("r1", 60_000, claimed?.fence)).toBe(true);
        await repo.cancel("r1");
        expect(await repo.touch("r1", 60_000, claimed?.fence)).toBe(false);
      });

      it("取消后 worker 写不回结果 —— 不能把 cancelled 翻成 success", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "r1", sessionId: "s1" });
        const claimed = await repo.claimNext(30_000, 1000);
        await repo.cancel("r1");
        expect(await repo.complete("r1", "success", claimed?.fence)).toBe(false);
        expect((await repo.get("r1"))?.state).toBe("cancelled");
      });

      it("已是终态的运行取消无效(返回 false,状态不变)", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "r1", sessionId: "s1" });
        const c = await repo.claimNext(30_000, 1000);
        await repo.complete("r1", "success", c?.fence);
        expect(await repo.cancel("r1")).toBe(false);
        expect((await repo.get("r1"))?.state).toBe("success");
      });

      it("取消不存在的 run 返回 false", async () => {
        const repo = await harness.makeRepo();
        expect(await repo.cancel("nope")).toBe(false);
      });

      it("已取消的运行不会再被认领", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "r1", sessionId: "s1" });
        await repo.cancel("r1");
        expect(await repo.claimNext(1000, 99999)).toBeNull();
      });
    });

    describe("会话维度聚合", () => {
      it("按会话分别计数,不串味", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "a1", sessionId: "s1" });
        await repo.create({ id: "a2", sessionId: "s1" });
        await repo.create({ id: "b1", sessionId: "s2" });

        const stats = await repo.statsBySessions(["s1", "s2"]);
        expect(stats.get("s1")?.runs).toBe(2);
        expect(stats.get("s2")?.runs).toBe(1);
      });

      it("一轮都没跑过的会话不出现在结果里(调用方按 0 处理)", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "a1", sessionId: "s1" });

        const stats = await repo.statsBySessions(["s1", "empty"]);
        expect(stats.has("empty")).toBe(false);
      });

      it("只统计问到的会话", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "a1", sessionId: "s1" });
        await repo.create({ id: "b1", sessionId: "s2" });

        const stats = await repo.statsBySessions(["s1"]);
        expect([...stats.keys()]).toEqual(["s1"]);
      });

      it("空数组返回空结果,不打库", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "a1", sessionId: "s1" });
        expect((await repo.statsBySessions([])).size).toBe(0);
      });

      it("重复 sessionId 不会把计数翻倍", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "a1", sessionId: "s1" });
        await repo.create({ id: "a2", sessionId: "s1" });

        const stats = await repo.statsBySessions(["s1", "s1", "s1"]);
        expect(stats.get("s1")?.runs).toBe(2);
      });

      it("终态运行照样计入 —— 会话跑过多少轮与结局无关", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "a1", sessionId: "s1" });
        const c = await repo.claimNext(30_000, 1000);
        await repo.complete("a1", "failed", c?.fence);
        await repo.create({ id: "a2", sessionId: "s1" });
        await repo.cancel("a2");

        expect((await repo.statsBySessions(["s1"])).get("s1")?.runs).toBe(2);
      });

      it("active 只数还没结束的运行(排队中与运行中)", async () => {
        const repo = await harness.makeRepo();
        await repo.create({ id: "a1", sessionId: "s1" });
        const c = await repo.claimNext(30_000, 1000);
        await repo.complete("a1", "success", c?.fence);
        await repo.create({ id: "a2", sessionId: "s1" });
        await repo.create({ id: "a3", sessionId: "s1" });
        await repo.cancel("a3");
        await repo.create({ id: "b1", sessionId: "s2" });
        await repo.cancel("b1");

        const stats = await repo.statsBySessions(["s1", "s2"]);
        expect(stats.get("s1")?.active).toBe(1);
        expect(stats.get("s2")?.active).toBe(0);
      });

      it("lastRunAt 落在合理的时间区间内", async () => {
        const repo = await harness.makeRepo();
        const before = Date.now();
        await repo.create({ id: "a1", sessionId: "s1" });
        const after = Date.now();

        const at = (await repo.statsBySessions(["s1"])).get("s1")?.lastRunAt ?? 0;
        // MySQL 的 timestamp 只到秒,向下取整后可能略早于 before,故留 1 秒余量
        expect(at).toBeGreaterThanOrEqual(before - 1000);
        expect(at).toBeLessThanOrEqual(after + 1000);
      });
    });
  });
}
