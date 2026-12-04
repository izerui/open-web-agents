import { setTimeout as delay } from "node:timers/promises";
import type { Db } from "@/lib/db/client";
import { MysqlAgentRepo } from "@/lib/modules/agent/adapters/mysql-agent-repo";
import type { SeedBuiltinDeps } from "@/lib/modules/agent/application/seed-builtin";

/**
 * 内置智能体播种的事务,属于组装层(与 container.ts 同级)。
 * 行锁由 seedBuiltin 在事务开头取(agents.lockRow),fn 抛错就整体回滚。
 * 内置智能体所有登录用户都能用,靠的是 isBuiltinAgent 规则,不写授权记录。
 */
export function mysqlSeedInRowLock(
  db: Db,
  prepare?: (tx: Db) => Promise<void>,
): SeedBuiltinDeps["inRowLock"] {
  return async (fn) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await db.transaction(async (tx) => {
          const txDb = tx as unknown as Db;
          await prepare?.(txDb);
          return fn({ agents: new MysqlAgentRepo(txDb) });
        });
      } catch (err) {
        if (
          attempt >= 3 ||
          !(err instanceof Error) ||
          !("code" in err) ||
          err.code !== "ER_LOCK_DEADLOCK"
        ) {
          throw err;
        }
        // 空库里不同 id 的间隙锁也会冲突;死锁已回滚,须重做整个事务。
        await delay(10 * (attempt + 1));
      }
    }
  };
}
