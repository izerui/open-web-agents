#!/usr/bin/env node
/**
 * 用 Next 的 standalone 产物起 e2e 服务。
 *
 * 为什么不直接用 `pnpm start`(即 next start):
 * next.config.ts 里是 `output: "standalone"`,而 next start 与 standalone 是官方
 * 明说不兼容的组合 —— next start 启动时会自己警告一句"请改用 node .next/standalone/server.js"。
 * 更要紧的是它在本机实测每条请求固定多花约 1 秒(同机、同库、同构建产物对比:
 * next start ~1s/请求,standalone ~2ms/请求)。e2e 的 beforeAll 要串行做十几次请求,
 * 这点开销足以把 hook 拖过超时线 —— 而 standalone 才是 Dockerfile 里真正的部署形态
 * (CMD ["node", "server.js"]),用它跑 e2e 顺带把部署路径也验了。
 *
 * 这个脚本只补两件 next start 替我们做、而 standalone 的 server.js 不做的事:
 *   1. 读 .env.local —— server.js 只认 process.env,假定变量由容器编排注入
 *   2. 把 .next/static 放进产物里 —— 镜像里那是 Dockerfile 单独 COPY 进去的
 * 之后就把控制权完全交给产物自己的 server.js。
 *
 * 用法:node scripts/start-standalone.mjs(端口等全部走环境变量,与 next start 一致)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import nextEnv from "@next/env";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const standaloneDir = path.join(root, ".next", "standalone");
const serverEntry = path.join(standaloneDir, "server.js");

if (!fs.existsSync(serverEntry)) {
  console.error(
    `[e2e] 找不到 standalone 产物:${serverEntry}\n[e2e] next.config.ts 是 output:"standalone",先跑一次 pnpm build`,
  );
  process.exit(1);
}

// 1. 环境变量:next start 会自己加载 .env.local,standalone 的 server.js 不会。
//    @next/env 不覆盖已存在的变量,所以 CI 注入的那些照样优先,只有缺的才由文件补上
process.env.NODE_ENV ??= "production";
nextEnv.loadEnvConfig(root, false);

// server.js 会 process.chdir 到产物目录;相对路径的 OWA_DATA_DIR 会跟着漂进 .next/standalone。
// 按 next start 的老语义(相对仓库根)先钉成绝对路径,免得两次运行落到不同目录
const dataDir = process.env.OWA_DATA_DIR;
if (dataDir && !path.isAbsolute(dataDir)) {
  process.env.OWA_DATA_DIR = path.resolve(root, dataDir);
}

// 2. 静态资产:build 只把 .next/static 留在 .next 下,standalone 目录里没有。
//    少了它页面照样出 HTML,但引用的 CSS/JS 全 404 —— 页面用例会以"样式没生效"这种
//    极难归因的方式失败。每次都覆盖拷贝而不是"存在就跳过":chunk 文件名带构建哈希,
//    上一轮的旧副本会让新页面引用到不存在的文件,同样是静默的 404
const staticSrc = path.join(root, ".next", "static");
const staticDst = path.join(standaloneDir, ".next", "static");
if (fs.existsSync(staticSrc)) {
  fs.cpSync(staticSrc, staticDst, { recursive: true, force: true });
} else {
  console.error("[e2e] 警告:.next/static 不存在,页面能出但样式/JS 会 404");
}

// 交给产物自己的 server.js:它负责 process.chdir、读 PORT/HOSTNAME、起 http 服务
await import(pathToFileURL(serverEntry).href);
