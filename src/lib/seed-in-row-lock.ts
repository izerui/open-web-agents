import type { Db } from "@/lib/db/client";
import { MysqlAgentRepo } from "@/lib/modules/agent/adapters/mysql-agent-repo";
import type { SeedBuiltinDeps } from "@/lib/modules/agent/application/seed-builtin";

/**
 * 内置智能体播种的事务,属于组装层(与 container.ts 同级)。
 * 行锁由 seedBuiltin 在事务开头取(agents.lockRow),fn 抛错就整体回滚。
 * 内置智能体所有登录用户都能用,靠的是 isBuiltinAgent 规则,不写授权记录。
 */
export function mysqlSeedInRowLock(db: Db): SeedBuiltinDeps["inRowLock"] {
  return (fn) =>
    db.transaction(async (tx) => fn({ agents: new MysqlAgentRepo(tx as unknown as Db) }));
}
