# 还原度修复 · 子代理共同规则（必读）

你在 Open Web Agents（Next.js 16 App Router、React、Tailwind v4、shadcn、biome、vitest、playwright、mysql2/drizzle）上修复「原型还原度排查」发现的问题。所有界面文案、提交说明、汇报用中文。

## 你在哪里
- 独立 git worktree（Agent 隔离），基线是 main 的 `5f36915`。只在你的 worktree 里改代码、提交。不要改主仓库 `/Users/liuyuhua/github/open-web-agents` 的工作区/分支/index（可以只读）。
- 开工：`pnpm install --frozen-lockfile --prefer-offline`；`cp /Users/liuyuhua/github/open-web-agents/.env.local ./`。

## 必读
1. 修复计划 `docs/design-demos/coze-v3/dir-2-chat-build/implementation/fidelity/FIXPLAN.md`（**「已定的取舍」11 条必须照做**，分组与共享文件归属）
2. 你这组的发现清单：`docs/design-demos/coze-v3/dir-2-chat-build/implementation/fidelity/<区域>/FINDINGS.md`（每条有原型行为、产品现状、代码位置、建议）；对照图在主仓库同路径下（只读，用看图能力看）
3. 原型（标准答案）：`docs/design-demos/coze-v3/dir-2-chat-build/prototype/*.html`（`file://` 打开）
4. 已有基础：`src/components/shell/*`、`src/lib/nav/routes.ts`、`src/components/agent-avatar.tsx`、`src/lib/format-time.ts`（`formatTime(ms, now?)`，全站时间统一用它）、`src/components/ui/*`

## 规则
- **TDD**：纯逻辑、接口、数据整形先写失败的 vitest 测试（`src/**/*.test.ts`，node 环境），看它失败再实现。界面用浏览器验证。可测的判断抽成纯函数。
- 每条发现都要处理：修好；或者说明为什么不修（与取舍冲突、需要后端大改等）。不能修的写进汇报。
- 只改你这组范围内的文件；必须改共享文件（`src/components/shell/*`、`src/components/ui/*`、`src/lib/*`、`src/app/globals.css`、`src/lib/nav/routes.ts`、`src/lib/container.ts`）时改动要小，并在汇报里逐条列出。不改设计令牌的值。
- 新增数据库迁移只允许 D 组（api_keys.key_hint），且只能加列。
- 不改现有账号的角色/密码/余额；自己造的测试数据用完删掉；账务操作（发放、下单、确认订单）只走到确认框。
- 停服务只按自己的 PID/端口停，**禁止 pkill 全杀**。
- 可读性底线：正文 ≥14px、标签 ≥12px、对比度 ≥4.5:1、手机可点 ≥44×44；不加模板装饰；不用 emoji 当图标。

## 验证（结果写进汇报）
- `pnpm typecheck`、`npx biome check src e2e`（加上你改过的 playwright 文件）、`pnpm test`、`pnpm build` 全过
- 浏览器：`PORT=<你的端口> pnpm dev`；普通账号 `design-review@example.test` / `design-review-123`；管理员视角改用 `OWA_AUTH_REQUIRED=0 PORT=<端口> pnpm dev`（同一 worktree 不能同时起两个 dev，先后切换）。需要真跑模型的状态（本机没积分、开发库没 Redis）用 playwright `page.route` 塞模拟数据核对。修过的每一条都在 1440（必要时 375）下截图确认，存到 `docs/design-demos/coze-v3/dir-2-chat-build/implementation/fidelity/<区域>/after/`
- 你改到的 playwright 用例按新界面同步更新（跑不了就写明未运行）
- 收尾：停掉你的 dev 服务和 agent-browser 会话

## 交付
- 在 worktree 分支上提交（可多次），说明用一句完整中文，末尾一行 `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`
- 最终回复：逐条（编号）说明修了什么 / 为什么没修；共享文件改动清单；新增或改动的接口；验证命令与结果；after 截图目录；分支名与最后提交号
