===RECHECK===

# 还原度复查 · dev-account-admin

**环境说明**
- 管理员视角用 5679（本地模式），浏览器会话 `rcd`，没有带 5678 的 cookie。普通账号视角（账号安全、Key 上限范围）用 playwright 在单独的上下文里登录 5678 的 design-review 账号。
- 本机没有运行、流水、订单、上架申请这些数据，这几处用 playwright `page.route` 塞了模拟数据，图名带 `-mock`。
- 批量发放的「确认发放」请求被拦截并返回模拟结果，没有真的发放积分。
- 为了看签发流程，签了一把测试 Key「rcd 复查测试」，又把它轮换了一次，两把都已立即吊销。
- 模型弹窗、别名映射、人工确认、取消订单都只打开到确认框，然后取消。没有动签名密钥，没有改代码，没有提交。

截图都在 `docs/design-demos/coze-v3/dir-2-chat-build/implementation/fidelity/dev-account-admin/recheck/`。

## 1. 逐条复核

| 编号 | 结论 | 说明 | 截图 |
|---|---|---|---|
| F-01 | 到位 | 列表显示尾号 `owa_••••yp-U`，明文框写明「列表里显示为 …」，轮换和吊销确认框都带尾号。加尾号之前签的旧 Key 显示 `ID xxx`，按取舍 4 退回显示 ID。 | F-01-dev-keys-issued, F-01-rotate-confirm, F-01-revoke-confirm, F-01-dev-keys-list |
| F-02 | 到位 | 旧 Key 名称后加了「（旧）」，标签是「轮换后旧 Key，24 小时后失效」。 | F-01-F-02-rotated |
| F-03 | 到位 | Key 表单用途备注为空、每分钟上限为 0、超过上限，都显示行内红字并聚焦到出错的框。账号安全页（5678）的「至少 8 位」「两次输入的密码不一致」也是行内红字，没有浏览器原生气泡。 | F-03-rpm-invalid-0, F-03-rpm-invalid-zero, F-03-account-security-inline-error |
| F-04 | 到位 | 普通账号的表单写明「1 到 60 次，不能高于平台默认」，填 100 时行内报错。 | F-04-dev-keys-rpm-over-max-user |
| F-05 | 到位 | 点「我已保存」后 toast「明文已隐藏，之后只显示末尾 4 位」。签名密钥卡保存成功会清掉输入报错（看的是代码 `webhook-secret-card.tsx:44`，按要求没有实际操作签名密钥）。 | F-05-saved-toast |
| F-07 | 到位 | 花费列显示「80.00 积分」或「冻结 12.50 积分」，不计费的运行只显示 tokens，不再有美元。 | F-07-F-09-F-10-dev-runs-mock |
| F-08 | 到位 | 接口调用和评测这两类运行不再给对话入口，改为一行说明加 events API；工作台运行仍有「在对话里查看完整过程」。 | F-08-dev-runs-drawer-invoke-mock, F-08-dev-runs-drawer-web-mock |
| F-09 | 到位 | 浏览器设成 en-US 时仍显示 `11-07 05:20`，跨年显示 `2025-11-01`。 | F-07-F-09-F-10-dev-runs-mock |
| F-10 | 到位（排队位置按取舍不修） | 刷新有「已刷新」toast；纯文字输入不再放进等宽代码块，JSON 输入仍用等宽字体。 | F-10-dev-runs-refresh |
| F-11 | 基本到位 | 流水、余额不再是 6 位小数，悬停能看到精确值（如 `-1.234567 积分`）。剩下的问题是固定显示两位小数（`12,480.00`），而且同一页上 `0.00` 和 `0` 混着用（见 N4），原型是整数。 | F-11-account-billing-ledger-mock, F-11-account-billing-ledger-tab-mock |
| F-12 | 到位 | 运行明细有「来源」「API Key（名称加尾号）」两列和条数。 | F-12-F-13-account-billing-runs-drill-mock |
| F-13 | 到位 | 下钻后选中的那一行整行高亮，整行都能点，上方出现「只看：…／看全部」筛选胶囊。 | 同上 |
| F-14 | 到位 | 积分包按积分数排序，价格写成「¥10 CNY」，推荐的包是带「推荐」标和深色按钮的主推卡。 | F-14-account-billing-packages-mock |
| F-15 | 到位 | 确认框不再列账号 ID，按钮是危险样式，写了「如果已经转账，请先联系管理员」。 | F-15-account-cancel-order-confirm-mock |
| F-16 | 到位 | 「本月花在哪」的条形按占比画；冻结中写「2 个运行进行中」；充值横幅里有「查看积分账户」。 | F-16-account-billing-overview-frozen-mock |
| F-17 | 到位 | 价格表有「标识」列，下面有算价举例。 | F-17-account-prices |
| F-18 | 到位 | 按天柱子悬停立即出提示；运行明细第一行默认展开。前提是第一行有模型用量，第一条是失败运行时不会展开，这一点可以接受。 | F-18-account-usage-hover-mock, F-18-account-usage-first-expanded-mock |
| F-19 | 按取舍不修 | 用户已确认：不写「其他设备会退出」这句。 | — |
| F-20 | 到位（原本就没问题） | 账号列表和详情抽屉仍然对得上。抽屉里的「相关记录」链接有新问题，见 N1。 | F-20-admin-accounts, F-20-admin-accounts-drawer |
| F-21 | 到位 | 加价填 1500 时，输入框标红并实时提示「加价比例不能超过 1000%」。 | F-21-admin-models-dialog-markup1500 |
| F-22 | 到位 | 加价填 5 时提示「加价 5% 不高于充值赠送比例（最高 8%）…」。 | F-22-admin-models-dialog-markup5 |
| F-23 | 到位 | 每个别名下写「N 个智能体在用」；点保存先弹确认框，列出各别名的映射和在用数量。 | F-23-admin-models-routes, F-23-admin-models-routes-confirm |
| F-24 | 按取舍不修 | 原条目已判定功能等价。 | — |
| F-25 | 到位 | 申请卡上有「申请类别」「已公开／未公开」两个标签和评测结果；还没上架时也能「预览详情页」。 | F-25-admin-market-requests-mock |
| F-26 | 到位 | 列表里有没发布的智能体，上架按钮置灰并写「先发布才能上架」。 | F-26-admin-market-list |
| F-27 | 到位 | 订单页签顶部有四张统计卡；管理员可以填原因取消别人的待处理订单；订单号缩成 `BE162900`。用户侧订单号的不一致见 N3。 | F-27-admin-packages-orders-mock, F-27-admin-packages-cancel-dialog-mock |
| F-28 | 到位 | 人工确认弹窗有「确认后立即给对方发放积分，无法撤回」的警告横幅。 | F-28-admin-packages-confirm-dialog-mock |
| F-29 | 到位 | 计费概览有四张统计卡，欠额那张有「看待核对」链接；默认按账号统计。 | F-29-admin-billing-overview |
| F-30 | 部分到位 | 账号信息和人工发放已经是两张卡片；地址里会记账号，刷新后保持；发放时行内报错。还差：从其他页面跳过来时，不会带上指定的账号（见 N1）。 | F-30-admin-billing-account-data, F-30-admin-billing-grant-inline-error |
| F-31 | 到位 | 三步弹窗：有步骤条、「已识别 N 个邮箱」、预览汇总、状态标签，结果页有「用原批次重试（1 个失败）」。 | F-31-admin-billing-batch-step1-filled, -step2-preview, -step3-result-mock |
| F-32 | 到位 | 对账表有合计行，「用量未知」等是标签。 | F-32-admin-billing-recon |
| F-33 | 到位 | 平台运行有「账号」列和「全部账号」筛选；抽屉里显示账号，并说明会话是私有的、需要请本人分享。 | F-33-admin-ops-runs-mock, F-33-admin-ops-run-drawer-mock |
| F-34 | 到位 | 平台审计有「全部操作者」筛选；用量页有「队列（实时）」卡，排队超过 10 个时整张卡变黄并提醒加 worker。 | F-34-admin-ops-audit, F-34-admin-ops-usage-queue14-mock |
| F-37 | 到位 | 375 宽下，账号、个人运行记录、平台运行都改成卡片列表，用量统计卡是 2×2。 | F-37-mobile-375-*（5 张） |

## 2. 新发现

- **N1（中，交互缺失）账号详情抽屉的「相关记录」链接不带账号，「积分账户」会打开到错误的账号。**
  - 原型：链接是 `admin-billing.html#acct=<email>`。
  - 产品：三个链接分别是 `/admin/billing?tab=accounts`、`/admin/ops?tab=runs`、`/admin/ops?tab=audit`，都没带账号。
  - 计费页现在会默认选中列表第一个账号，所以在 40409439@qq.com 的抽屉里点「积分账户」，打开的是 fixf-luojing… 的余额和发放卡。管理员可能对着错误的账号发积分。
  - 代码：`src/features/admin/accounts-view.tsx:711`、`:717`、`:723`
  - 建议：三个链接分别带上 `&account=<id>`、账号筛选、操作者筛选。平台运行和审计那边要能从地址里读出筛选条件。
  - 图：N1-admin-accounts-drawer-40409439, N1-admin-accounts-to-billing-wrong-account
- **N2（中，效果缺失）流水的「说明」列显示内部引用 `run:3cf2edae…:0`、`order:o1`。**
  - 原型：写成可读的句子，如「运行 run_8f2c1a 预冻结 · 报销审核助手（工作台）」「多冻结的 32.8 退还」。
  - 产品：只有人工发放带 `reason`，其余都退回显示 reference 原文。
  - 代码：`ledger-table.tsx:118`
  - 建议：按 kind 和 reference 拼一句话（运行加智能体名，订单加套餐名）。
- **N3（低）同一笔订单，用户看到的订单号是完整 UUID（`package-view.tsx` 的用户订单表），管理员看到的是 `BE162900`。** 用户联系管理员时对不上。建议两边用同一种短号。
- **N4（低）同一页上数字写法不统一。** 可用余额总是两位小数（`0.00`、`12,480.00`），冻结中和本月已用为 0 时写 `0`；取消订单确认框里「积分 10500」没有千分位。建议整数不带 `.00`，统一用千分位。
- **N5（低）管理端套餐目录没有按积分排序。** 顺序仍是 pkg-10、pkg-100、pkg-30、pkg-300，用户侧已经排好了。`packages-admin.tsx:136` 没有调 `sortByCredits`。
- **N6（低，文案）半角标点和空格残留。**
  - toast：「Key 已签发,请立即复制」「新 Key 已签发,旧 Key 24 小时后失效」
  - 页面说明：「全平台运行,包括…」「所有用户的运行,按 UTC 日期统计」
  - 模型弹窗说明和冻结说明里的半角逗号、分号、括号
  - 签名密钥报错「请输入密钥,或直接点…」
  - 管理员看到的提示「每分钟上限填 正整数」多了空格
  - 本地模式下页头写成「你 的积分账户」（邮箱为空）

## 3. 整体估计与优先修复

上一轮约 78%，这一轮估计约 **93%**。原清单里除取舍项外基本都到位，只有 F-30 还差跨页带账号。剩下的问题集中在跨页带参数、流水可读性和数字、文案格式。

最该先修的 5 条：
1. **N1**：账号抽屉的「积分账户」「平台运行」「操作记录」带上账号（同时补齐 F-30）。现在会打开到错误的账号，有发错积分的风险。
2. **N2**：流水「说明」列改成可读描述，不显示 `run:…:0`。
3. **N4 + F-11 剩余部分**：积分整数不带 `.00`，0 的写法和千分位统一。
4. **N3**：用户侧和管理员侧使用同一种订单短号。
5. **N6 + N5**：本区域的半角标点和多余空格统一，管理端套餐目录按积分排序。

浏览器会话 `rcd` 已关闭，没有改代码、没有提交。
