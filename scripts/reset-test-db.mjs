// 重置测试库:删库重建,再跑一遍迁移建表。只认库名里带 test 的库。
//
// 为什么要有:端到端测试每跑一轮都在测试库里留下几百个账号、智能体与运行,不清理的话
// 测试库越积越大(几万个账号以后),页面与汇总查询变慢,浏览器测试在机器忙时开始超时。
//
// 用法:OWA_TEST_DATABASE_URL=mysql://…/owa_test pnpm test:db:reset
//   有别的连接正在用这个库(比如另一个窗口在跑测试)时拒绝执行,加 --force 才继续。

import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";

const raw = process.env.OWA_TEST_DATABASE_URL;
if (!raw) {
  console.error("需要 OWA_TEST_DATABASE_URL(测试库的连接地址)");
  process.exit(1);
}
const u = new URL(raw);
const name = decodeURIComponent(u.pathname.replace(/^\//, ""));
// 库名要拼进 DDL,只允许字母数字下划线;且必须是测试库 —— 防止把开发库、生产库当成测试库删掉
if (!/^[A-Za-z0-9_]+$/.test(name) || !/test/i.test(name)) {
  console.error(`拒绝执行:库名「${name}」不像测试库(库名里要带 test)`);
  process.exit(1);
}

const conn = await mysql.createConnection({
  host: u.hostname,
  port: Number(u.port || 3306),
  user: decodeURIComponent(u.username),
  password: decodeURIComponent(u.password),
});
try {
  const [others] = await conn.query(
    "SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB = ? AND ID <> CONNECTION_ID()",
    [name],
  );
  const busy = Number(others[0]?.n ?? 0);
  if (busy > 0 && !process.argv.includes("--force")) {
    console.error(`还有 ${busy} 个连接在用 ${name}(可能有测试在跑);确认没有后加 --force 重试`);
    process.exit(1);
  }
  await conn.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await conn.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  console.log(`✓ 已清空并重建 ${name},接下来建表`);
} finally {
  await conn.end();
}

// 建表:与开发库同一套迁移
const migrate = spawnSync("npx", ["tsx", "src/lib/db/migrate.ts"], {
  stdio: "inherit",
  env: { ...process.env, OWA_DATABASE_URL: raw },
});
process.exit(migrate.status ?? 1);
