# 复查后第二轮修复（2026-11-13）

依据：四个区域的 `*/RECHECK.md`（逐条复核与新发现 N*）。共同规则同 `FIX-BRIEF.md`（TDD、共享文件最小改动并列出、禁止 pkill、中文、提交说明末尾 Co-Authored-By 行、验证四件套 + 浏览器截图），截图存 `fidelity/<区域>/after2/`（不入库）。本轮不允许新增数据库迁移。

## 用户本轮决定
- 对话里外链：改成**中文确认框**（显示要去的域名，「打开链接 / 复制链接 / 取消」），弹框不画在对话流里（用 Dialog）
- 探索首页「立即使用」交给现成智能体时**附件自动带过去**（建完会话后上传到工作区，进对话时输入框附件条里已有）
- 设计器「下一步」提示条**不持久化**（不修 build N5）
- 订单号**两边都用短号**（前 8 位大写，悬停/复制完整编号；管理端搜索支持短号）

## 分组

**A 对话**（`features/workbench/*`、`components/ai-elements/message.tsx`）— chat/RECHECK.md
- N1 外链中文确认框（按上面决定）
- N2 对话页 toast 不挡输入框：等确认的常驻通知改右上角（或桌面不弹，审批卡已在输入框上方——二选一，倾向右上角白卡片同原型），对话页其他底部 toast 上移避开输入框；可给 sonner 加可选 offset/position，**改 `components/ui/sonner.tsx` 只能加可选能力，不改全站默认**
- F15 新会话弹层的市场单价：`/api/agents` 对市场条目带回平均花费（复用市场列表的计算）或改读市场接口
- N3「作为新消息发送」带上问题：「关于「Q」：按 A。」，多题同理，全角
- N4 补 toast：取消排队、重跑、离开运行中的会话
- F26 剩余半角（approval-bar.tsx:467 等）
- explore-studio N4：对话页左栏没标题的会话改用与 ⌘K 一致的「新对话 · MM-DD HH:mm」（共用 `components/shell/palette-logic.ts` 的 sessionTitle，可把它挪到 `src/lib` 下共享）

**B 构建页**（`features/build/*`、`features/runs/*` 中仅「单个智能体运行」相关部分）— build/RECHECK.md
- N4 修复类改动应用后（或已有评测用例时），下一步改为「配置变了，之前的评测结论作废」+「重新运行评测 / 看看改动」
- N2 + F25 试聊失败：用 `errorText`，去掉 `Error:`，积分不足给「去充值」；服务端 `run-charge.ts:87` 文案改全角逗号
- F14 运行阶段：单个智能体页去掉「智能体」列，来源改分段按钮（若 `runs-view.tsx` 是开发者运行页共用组件，用 props 区分，开发者页行为不变）
- N7 契约差异卡限高可折叠或按字段摘要
- N1 设计器输入框横向滚动条；N3 本地模式「本月用量读取中…」失败时隐藏；N6 提示词摘要「。；」
- F25 375 宽下阶段徽标被截断
- explore-studio N3：从市场进来的只读构建页/接入页，写「市场智能体 · X 发布」，所有者用市场作者（不要写「分享给你」「另一个账号」）

**C 外壳 / 探索 / 我的**（`components/shell/*`、`features/explore|studio|me|auth`、`lib/nav/routes.ts`）— explore-studio/RECHECK.md
- F14 / N2 本地模式：顶栏「账户」与账户侧栏、⌘K 在没有积分账户时不指向/不列出积分页（「账户」改指 `/account/usage` 或可用的第一页），菜单去掉「账号安全」（本地模式无密码）；账单页对本地模式给说明性空态而不是「账号不存在」，页头不出现「你 的」
- N1「我的」页「我的订单」直达订单子页签（给 `package-view` 加 `view=orders` 参数支持，这个文件归 D 组时只加参数读取，最小改动）
- F15 ⌘K：「新会话」真的弹出选智能体（对话页处理 `?new=1`——这在 `features/workbench`，只加读取参数后打开现有新会话弹层，最小改动并列出）；智能体发布状态标签：内置写「内置」、分享来的写「分享」，不要一律「草稿」；智能体组限前 8 条 + 「在工作室查看全部」
- F7 探索首页「立即使用」带附件（按上面决定）
- N5「我的」页：登出确认改底部抽屉 + 实心红色按钮（窄屏）；入口行右侧附加信息（待处理订单数、近 7 天运行数，接口已有就用，没有就不加）

**D 开发者 / 账户 / 管理**（`features/admin|billing|integration|runs(开发者运行页)|usage|audit|settings|models`）— dev-account-admin/RECHECK.md
- N1（最高优先）账号详情抽屉的「积分账户 / 平台运行 / 操作记录」带上账号：`/admin/billing?tab=accounts&account=<id>`、平台运行按账号筛选、审计按操作者筛选；目标页要能从地址读筛选（补齐 F-30）。写测试防止再落到错误账号
- N2 流水「说明」列按 kind + reference 拼可读句子（运行加智能体名、订单加套餐名），不显示 `run:…:0`
- N4 + F-11 + explore-studio N6：积分显示整数不带 `.00`、有小数最多 2 位，0 统一、千分位统一（改 `lib/modules/billing/domain/credits-display.ts` 的 `creditsBalance` 等，先写测试；这是全站显示，改后全站受益）
- N3 订单短号（按上面决定）：用户侧订单表与管理端一致，管理端搜索支持短号
- N5 管理端套餐目录按积分排序；N6 本区域半角标点与多余空格（「每分钟上限填 正整数」等）
