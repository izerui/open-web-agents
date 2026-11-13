===RECHECK===

# 对话页（chat）还原度复查

这次复查对照原型 `prototype/chat.html`（正常、`?demo=running`、375 宽）和产品 `/chat`（5679 本地模式，接口全部用 playwright `page.route` 模拟，没往库里写数据）。截图都在 `/Users/liuyuhua/github/open-web-agents/docs/design-demos/coze-v3/dir-2-chat-build/implementation/fidelity/chat/recheck/`。

## 1. 逐条复核

| 编号 | 结论 | 说明 | 截图 |
|---|---|---|---|
| F1 | 到位 | 相对路径链接渲染成按钮，没有「[blocked]」了。点「初审结果.md」或子目录里的「退回通知」会打开工作区文件，逐级展开所在目录并预览。375 宽下点了打开文件抽屉并预览。外链会弹一个英文确认框，见 N1。 | F1-link-open-file、F1-mobile-normal、F1-mobile-link-open |
| F2 | 到位 | 提问卡片在视口里时不弹通知，375 宽一律不弹。卡片滚出视口时弹一条 6 秒后消失的提醒。这条提醒现在在底部，盖住输入框，见 N2。 | F2-F4-ask-blocked、F2-mobile-ask、F2-ask-card-offscreen-toast |
| F3 | 到位 | 点停止先弹「停止这一轮？」，写明已生成的文件保留；有排队时写「排队中的 1 条消息不会发送」。停止成功的 toast「已停止」只核了代码。 | F3-stop-confirm |
| F4 | 到位 | 等确认时发消息进排队区，toast「智能体在等你确认，这条消息已排队，本轮结束后发送」。等回答时拦下，toast「智能体在等你回答上面的提问，先回答或选择不回答」，文字留在输入框。 | F4-approval-queued、F2-F4-ask-blocked |
| F5 | 到位 | 发送前拦下，toast「先填写必填变量 ERP_TOKEN」并打开填写变量弹窗，没有建会话（建会话接口 0 次调用）。运行失败时显示「发起运行失败：积分不足」，没有 `Error:` 前缀了。 | F5-F27-vars-blocked、F5-run-error-text |
| F6 | 到位 | 点目录名可以展开和收起。 | F6-dir-toggle |
| F7 | 到位 | 没打开的会话也标「等你回答」或「待确认」。`/api/sessions` 真的带回了 pendingApprovals 和 pendingQuestions。 | F9-F12-F7-F21-F24-normal、F4-approval-queued |
| F8 | 到位 | 375 宽下审批卡收成一行，高 54px，包括标题、倒计时、批准、展开。展开后授权条在卡片里，对话流仍然看得到。 | F8-mobile-approval-collapsed、F8-mobile-approval-expanded、F8-cmp-mobile-approval |
| F9 | 到位 | 第一次进来默认打开工作区文件，自动预览最新的 md。 | F9-F12-F7-F21-F24-normal、cmp-normal-proto-vs-product |
| F10 | 到位 | 批准、拒绝、拒绝并说明都有对应 toast，卡片立刻消失。「确认超时，已自动拒绝」只核了代码，没跑出来。 | F10-approved-toast、F10-deny-why-input、F10-deny-why-toast |
| F11 | 部分到位，其余按取舍不修 | 摘要现在取参数值（如「财务部」）。耗时只对本页实时收到的调用显示，历史轮次不显示，属于「不加时间戳」的取舍。 | F9-F12-F7-F21-F24-normal、F25-runtree-awaiting |
| F12 | 到位 | 清理时间显示成「11-12 08:49」这种固定格式。 | F9-F12-F7-F21-F24-normal |
| F13 | 到位 | 无智能体、智能体不存在两个状态下，整张卡只有空态，没有对话头和输入框；会回显链接里的 ID `expense-reviewr`。 | F13-noagent、F13-badagent |
| F14 | 到位 | 新会话还没发消息时，左栏「今天」里有「新会话，刚刚」这一行。 | F14-empty-new-row |
| F15 | 部分到位 | 「还在运行」的提示现在看所有会话，不只看当前打开的。分享来的写「X 分享」以及只读或可编辑。还差市场单价：说明文字要读 `avgCredits`，但 `/api/agents` 不返回这个字段，所以市场智能体永远不会显示单价（`chat-view.logic.ts:148`）。 | F15-new-dialog |
| F16 | 到位 | 斜杠菜单按 Esc 只关菜单，输入框里的「/st」保留。空闲时输入 /stop 回车会提示「当前没有在运行的任务」。 | F17-attach-menu（底部 toast） |
| F17 | 到位 | 点「添加图片或文件」先弹小菜单，写着「单个文件不超过 10MB」。 | F17-attach-menu |
| F18 | 到位 | 拖到左栏或右侧面板都会出现覆盖层。 | F18-drop-left-column |
| F19 | 按取舍不修 | 仍写「思考过程」（用户已决定不显示「思考了 N 秒」）。 | — |
| F20 | 到位 | 追加消息有「已提交，等待智能体接收」状态，带转圈。 | F20-steer-pending |
| F21 | 到位 | 分叉标记写「从会话开头分叉重跑」或「从第 N 轮之后分叉重跑」。 | F9-F12-F7-F21-F24-normal |
| F22 | 到位 | 重跑弹层写「重跑会重新调用模型并计费，预计约 X 积分」。 | F22-rerun |
| F23 | 部分到位 | 已回答的卡片照样列出选项并标出选中的；提交回答后 toast「回答已交给智能体」；「作为新消息发送」先放进输入框并提示。还差：①放进输入框的只有选项文字「开票日」，原型是「关于「问题」：按 X。」，见 N3；②「已回答」后面的时间只在本页作答时有，刷新就没了，属于时间戳取舍。 | F23-submit-toast、F23-send-as-new-to-input、F9-F12-F7-F21-F24-normal |
| F24 | 到位 | 新文件有「新」标记，目录显示「2 个」。预览里的表格没有工具条，单元格不折行，整表横向滚动。 | F9-F12-F7-F21-F24-normal、F1-link-open-file |
| F25 | 到位 | 执行详情里等确认的那一项标「等你确认」，并自动选中展开。 | F25-runtree-awaiting |
| F26 | 基本到位 | 你看到的文案都换成了全角标点，例如「批准，本会话内 erp-finance.submit 不再询问」「上下文 4.7%，累计 22k token」。剩两处半角：`approval-bar.tsx:467` 的悬浮说明里有「;」；`conversation.tsx` 多题提问「作为新消息发送」拼的文字用了半角「:」。 | — |
| F27 | 部分到位，其余按取舍不修 | 已保存的密钥框占位文字是「已保存，留空不修改」。「只用于这个会话」按用户决定不做。 | F27-secret-placeholder、F5-F27-vars-blocked |

## 2. 新发现

**N1 对话里点外链会弹一个英文确认框**
- 页面与状态：正常，回复里的外链「官网」（https 链接）。
- 原型：外链直接打开。
- 产品：弹出 Streamdown 自带的「Open external link? / You're about to visit an external website. / Copy link / Open link」，全是英文。弹框还画在对话流里面，周围内容被模糊。修 F1 之前链接被拦成「[blocked]」，所以以前看不到这个问题。
- 截图：`N1-external-link-english-dialog.png`
- 类别：文案 / 交互不同；严重度：中
- 代码：`src/components/ai-elements/message.tsx` 的 MessageResponse
- 建议：http(s) 链接直接新开页（关掉 Streamdown 的外链确认），或者把这个确认框改成中文。

**N2 等确认的常驻通知和其他 toast 都盖在输入框上**
- 页面与状态：运行中、等你确认（桌面）。提问卡片滚出视口时的提醒、排队提示也一样。
- 原型：等确认的通知是右上角的白色卡片（批准 / 拒绝 / 稍后），不挡输入框。
- 产品：全站 toast 改到底部居中（取舍 6）之后，这条「智能体在等你确认」一直停在输入框上，挡住上下文用量和「回车发送」提示，正好贴着停止和发送按钮。多条 toast 还会叠在一起，比如作答后「先回答…」和「回答已交给智能体」叠着。
- 截图：`N2-cmp-running-approval-toast.png`（左原型、右产品）、`F2-F10-approval-desktop.png`、`F23-submit-toast.png`
- 类别：布局；严重度：中
- 代码：`approval-bar.tsx`（toast.warning 设了 `duration: Infinity`），`src/components/ui/sonner.tsx` 统一了位置
- 建议：在对话页给这类常驻通知单独指定右上角（或者桌面不弹，因为审批卡已经在输入框上方）；底部的 toast 在对话页要避开输入框，往上偏移。

**N3 提问卡片「作为新消息发送」丢了问题上下文**
- 原型：放进输入框的是「关于「外币发票按哪天的汇率换算？」：按开票日。」
- 产品：只放「开票日」。智能体收到一个孤零零的词，不知道在答哪个问题。多题时拼成「问题:答案」，用的是半角冒号。
- 截图：`F23-send-as-new-to-input.png`
- 类别：文案 / 交互不同；严重度：低到中
- 代码：`src/features/workbench/conversation.tsx` 里 `submit` 的 `onAnswer?.(...)`
- 建议：单题也带上问题，格式照原型「关于「Q」：按 A。」。

**N4 几个原型里有的反馈 toast 产品没有**
- 原型有、产品没有的：「已取消排队：…」「已回到第 N 轮之前的状态，正在重跑」「「X」还在后台运行」（离开运行中的会话时）、「已刷新工作区」「开始下载 X」。
- 这条只核了代码：workbench 里搜不到这些文案。
- 类别：效果缺失；严重度：低
- 建议：取消排队、重跑、离开运行中的会话这三处先补上。

## 3. 整体还原度与最该先修的 5 条

整体还原度约 93%（上次 82%）。F1–F27 里 21 条到位或基本到位，4 条部分到位，2 条按取舍不修（F11、F27 是部分到位，剩下部分按取舍不修）。运行中的交互细节和反馈已经基本补齐，剩下的差距集中在 toast 的位置和几处文案上。

最该先修的 5 条：
1. **N2**：等确认的常驻通知和底部 toast 盖住输入框。
2. **N1**：外链弹英文确认框，而且画在对话流里。
3. **F15**：`/api/agents` 不返回 avgCredits，新会话弹层里的市场单价永远显示不出来。
4. **N3**：「作为新消息发送」只发了选项，没带问题；顺手改掉 F26 剩下的半角冒号和分号。
5. **N4**：补上取消排队、重跑、离开运行中会话这三处 toast。

## 其他说明

- 没有改任何产品代码，也没有提交。浏览器会话 `rca` 已经关掉。
- 核对用的脚本写在仓库外的 `/tmp/rca-chat/`，从仓库目录跑。跑完发现仓库里已提交的 `test-results/` 有几张截图被删了，不确定是不是这次跑测试删的，已经用 `git checkout -- test-results` 恢复，现在已提交的文件没有改动。
