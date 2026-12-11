# Open Web Agents 设计文档

## 1. 项目定位

Open Web Agents 是一个基于 `@anthropic-ai/claude-agent-sdk` 的多智能体平台。
用户可以配置专用智能体,然后通过两种入口使用同一个运行内核:

1. Web 工作台中的流式对话
2. 后端 API 的异步任务调用

项目目标不是只返回聊天文本,而是把 agent 能力收敛成可配置、可授权、可监控、可集成的业务智能体。

---

## 2. 当前功能

### 2.1 智能体管理

- 创建、更新智能体
- 配置 `systemPrompt`、`skills`、`mcpServers`、`tools`、`subagents`
- 配置模型别名、努力级别、最大轮次、权限模式、审批规则
- 可选配置 `inputSchema`、`outputSchema`、`verifyRules`、`webhookUrl`

### 2.2 Web 工作台

- 创建会话
- 通过 SSE 流式发起运行
- 断线后通过 `/events` 重新挂流
- 展示工具调用、思考过程、状态、文件产物、审批条
- 浏览工作空间文件树、预览和下载文件
- 对历史运行做分支和重跑

### 2.3 系统调用

- `POST /api/agents/{agentId}/invoke`
- `GET /api/agents/{taskId}/result`
- API Key 鉴权
- 每次 invoke 独立创建会话和工作目录
- 智能体定义 `outputSchema` 时返回结构化结果

### 2.4 多用户与权限

- 注册、登录、登出
- 首个注册用户自动成为 admin
- 把已上架的智能体分享给用户或用户组(只推给对方使用,不授予读写;全平台使用走上架)
- 用户组与成员管理
- API Key 签发与删除
- 会话、智能体、调用接口均做显式授权校验

### 2.5 运行安全与运维

- 每会话独立 `workspaceDir`
- agent 共享 `HOME=.agent-home`
- 路径围栏与可选 OS 沙箱
- 人工审批与超时自动拒绝
- MySQL 租约队列 + Redis 事件总线
- 健康检查、用量统计、工作空间 GC

---

## 3. 核心设计

### 3.1 同一个运行内核,两种消费方式

项目核心设计是 Web 对话与系统调用共用同一套运行编排。

两条入口分别是:

1. `POST /api/sessions/{id}/run`
   - Web 优先入口
   - 支持 `stream: true` 的 SSE
   - 也支持 `stream: false` 的阻塞 JSON

2. `POST /api/agents/{id}/invoke`
   - 系统调用入口
   - 创建新会话、新任务,异步返回 `taskId`
   - 通过 `result` 轮询终态

两者最终都汇聚到 `RunOrchestrator.execute()`。

### 3.2 智能体是否可集成,由 `outputSchema` 决定

系统里只有一种智能体实体 `agent`。
是否适合作为程序接口使用,由它是否定义 `outputSchema` 决定:

- 无 `outputSchema`:主要消费对话文本
- 有 `outputSchema`:运行结束后额外产出结构化结果

### 3.3 依赖隔离

当前代码对这些依赖做了明确隔离:

- Claude SDK
- MySQL
- Redis
- 文件存储
- 模型网关
- 权限与审批

最硬的一条边界是:
全工程只有 `src/lib/modules/agent-engine/adapters/claude-sdk/default-engine.ts` 直接 import Claude SDK。

---

## 4. 领域模型

### 4.1 用户与鉴权

1. `User`
   - 平台用户
   - 有 `role`
   - 可保存 `defaultBaseUrl` 与加密后的 `anthropicKeyEnc`

2. `ApiKey`
   - 系统调用凭证
   - 只存哈希,明文只在创建时返回一次
   - 归属用户,可选关联智能体

3. `Group`
   - 用户组
   - 用于把智能体一次分享给整个团队

4. `AccessGrant`
   - 分享记录:把已上架的智能体推给某个账号或用户组
   - 不授予读写权限;能不能用只看市场上架

### 4.2 智能体与知识

1. `Agent`
   - 平台一等公民
   - `config` 是完整的智能体定义
   - `inputSchema` 与 `outputSchema` 决定接口契约

2. `KnowledgeDoc`
   - 智能体级知识文档
   - 运行时按输入检索片段并注入提示词

### 4.3 会话、运行与产物

1. `Session`
   - 多轮上下文容器
   - 对应一个独立 `workspaceDir`
   - 保存会话级凭证覆盖和最新 `sdkSessionId`

2. `Run`
   - 一次具体执行
   - 进入队列,被 worker 认领
   - 记录 `resumeAnchor` 和本轮产出的 `sdkSessionId`
   - 支持分支来源 `parentRunId`

3. `Artifact`
   - 工作空间内生成的文件产物

---

## 5. 数据模型

当前核心表如下:

| 表 | 作用 | 关键字段 |
| --- | --- | --- |
| `users` | 平台用户 | `email`, `role`, `default_base_url`, `anthropic_key_enc`, `webhook_secret_enc` |
| `agents` | 智能体定义 | `config`, `input_schema`, `output_schema`, `verify_rules`, `webhook_url` |
| `sessions` | 会话与工作目录 | `agent_id`, `workspace_dir`, `owner_id`, `billing_user_id`, `sdk_session_id`, `base_url`, `key_enc`, `model` |
| `runs` | 运行队列与终态 | `status`, `prompt`, `agent_config`(入队快照), `override_enc`, `idempotency_key`, `final_text`, `resume_anchor`, `sdk_session_id`, `lease_until`, `lease_owner`, `webhook_state` |
| `artifacts` | 产物文件元数据 | `session_id`, `path`, `mime`, `size`, `storage_url` |
| `api_keys` | 系统调用鉴权 | `owner_id`, `agent_id`, `hashed_key`, `quota` |
| `access_grants` | 通用授权 | `resource_type`, `resource_id`, `principal_type`, `principal_id`, `permission` |
| `knowledge_docs` | 智能体级知识库 | `agent_id`, `title`, `content` |
| `groups` | 用户组 | `name`, `owner_id` |
| `group_members` | 用户组成员 | `group_id`, `user_id` |
| `user_valves` | 每用户工具配置 | `user_id`, `tool_id`, `config` |

### 5.1 关键约束

1. `sessions` 保存会话最新锚点,用于普通多轮续跑
2. `runs` 逐轮保存 `prompt`、`finalText`、`resumeAnchor` 与 `sdkSessionId`,用于结果查询、分支重跑和审计
3. 完整 Assistant 过程以 Claude SDK JSONL transcript 为准,不在 MySQL 重复保存消息
4. `workspaceDir` 是 session 级字段,同一会话多轮共享一个工作目录
5. 同一 session 的 run 串行认领,不同 session 可由多个 worker 并行执行
6. `knowledge_docs` 当前存原文,检索时再做切块与匹配

---

## 6. 模块划分

核心模块位于 `src/lib/modules/`:

| 模块 | 职责 |
| --- | --- |
| `access` | 资源授权、会话访问和 invoke 权限判定 |
| `agent-engine` | Claude SDK 适配、消息归一、沙箱和工具守卫 |
| `approval` | 人工审批请求、裁决与超时 |
| `artifacts` | 工作空间文件树、读取、预览、GC |
| `agent` | 智能体配置、构建 spec、输入输出校验 |
| `events` | Redis Streams 事件流、SSE 游标和短期回放 |
| `identity` | 用户、登录、API Key、密钥加解密 |
| `integration` | webhook 等外部集成 |
| `knowledge` | 智能体级知识文档和检索 |
| `model-gateway` | 模型别名槽到真实 modelId 的映射 |
| `run` | 运行编排、队列、worker、分支锚点 |
| `session` | 会话实体、工作目录路径规则 |
| `usage` | 用量聚合与成本视图 |

### 6.1 前端设计规则

**原型是界面设计的唯一源头**,根目录 `DESIGN.md` 是从原型整理出来的规范说明(颜色、字体、圆角、间距、阴影、组件样式、响应式),写界面代码时按它执行。
优先级:原型 > `DESIGN.md` > 现有代码。所有界面改动必须遵守以下流程:

1. 功能新增或修改,先在 `docs/design/prototype/` 里改原型(样式取值参照 `DESIGN.md`)
2. 确认原型效果后,改动若涉及颜色、字号、组件样式等规范,同步更新 `DESIGN.md` 和 `src/app/globals.css`;涉及动效时机(加载占位、刷新、进场、浮层)的,同步更新 `docs/design/spec/motion.md` 的时机表和 `DESIGN.md` 的 Motion 章节
3. 再改 `src/` 里的代码,按 `DESIGN.md` 实现;颜色、字号等用 `globals.css` 的 token,不写裸色值
4. `DESIGN.md` 与原型对不上时以原型为准并修正 `DESIGN.md`;代码与 `DESIGN.md` 对不上时改代码
5. 改过原型或 `DESIGN.md` 后跑 `pnpm design:check`(原型里每个颜色、字号都要在 `DESIGN.md` 里,代码颜色变量与规范一致,`--write` 同步预览页)和 `pnpm design:lint`(Google 官方格式与对比度检查;边框色未被组件引用、`motion` 未识别这 11 条提示是预期内的)

原型目录结构、工作流和设计背景见 `docs/design/README.md`。

### 6.2 前端特性层

界面按 coze-v3「对话搭建」信息架构组织(设计依据见 `docs/design/`)。
全站外壳在 `src/components/shell/`(顶栏空间导航、⌘K、头像菜单、开发者/账户/管理侧栏),
导航与路由(含旧地址重定向)的唯一来源是 `src/lib/nav/routes.ts`。

| 一级空间 | 地址 | 特性目录 |
| --- | --- | --- |
| 探索 | `/`、`/market/[id]` | `explore`(首页、一句话推荐、正在工作)、`market`(详情、立即使用/克隆/接入) |
| 对话 | `/chat` | `workbench`(会话列表含归档、对话流、提问卡片、审批条、工作区文件、执行详情)、`chat`(SSE 拆帧) |
| 工作室 | `/agents`、`/agents/new` | `studio`(我的智能体、新建弹层:设计器/空白/克隆/模板) |
| 构建页 | `/agents/[id]?stage=` | `build`(智能体设计器、档案九节与自动保存、试聊、评测、上线清单与发布分享、接入与在线试调、运行);`builder` 下是它复用的知识库、MCP 测试、模型选择与评测表单 |
| 开发者 | `/developer/keys`、`/developer/runs` | `integration`(API Key、签名密钥、调用代码、Webhook 投递)、`runs` |
| 账户 | `/account/*` | `billing`、`usage`、`audit`、`settings` |
| 平台管理 | `/admin/*`(仅管理员) | `admin`(账号与用户组、模型与提供者、市场上架与上架申请、套餐、计费、平台运行与用量)、`models` |
| 登录 | `/login` | `auth` |

---

## 7. 运行时设计

当前运行时由四部分组成:

1. Next.js Web 进程
   - 提供页面和 API route
   - 可内嵌 worker

2. Worker
   - 认领 run
   - 调用 orchestrator 执行
   - 可独立水平扩容

3. MySQL
   - 业务数据存储
   - 同时承担任务队列状态存储

4. Redis
   - 事件发布订阅
   - 审批状态协调

### 7.1 工作目录与 Claude 配置目录

当前路径规则:

- `workspaceDir = dataDir/workspaces/<sessionId>`
- agent 子进程 `HOME = dataDir/.agent-home`
- `CLAUDE_CONFIG_DIR = dataDir/.agent-home/.claude`

这样做的结果是:

1. 工作产物落在 session 工作目录
2. Claude transcript 与缓存落在共享 `.agent-home`
3. transcript 读写必须使用同一套路径推导规则

---

## 8. 关键运行链路

### 8.1 Web 对话: `/api/sessions/{id}/run`

当前 `/run` 路由支持两种模式:

1. `stream: true`
   - 默认模式
   - 返回 `text/event-stream`
   - 先订阅事件总线,后入队

2. `stream: false`
   - 等运行完成后聚合成单个 JSON 返回
   - 适合程序调用或调试

实际执行发生在 worker 中,HTTP 请求只负责提交任务和接收事件。

### 8.2 Orchestrator 执行顺序

`RunOrchestrator.execute()` 当前负责:

1. 读取 session;智能体配置优先用入队时的快照,没有才读当前配置
2. 按会话的计费账号复核额度,并解析用户级、会话级、请求级凭证覆盖
3. 解析模型别名
4. 解析本轮起跑的 `resumeAnchor`
5. 检索知识库上下文
6. `buildSpec()` 组装 `AgentSpec`
7. 发布 `status` 事件(相邻的文本增量合并后再发布)
8. 调 `engine.run()` 执行 Claude SDK 会话
9. 记录新的 `sdkSessionId`
10. 若定义 `outputSchema`,对结构化结果做最终校验
11. 返回结果

`result` 事件与 webhook **不在编排层**:worker 把终态写进数据库之后才发布 `result`;
webhook 在终态的同一条 UPDATE 里登记到发件箱,由投递器异步发送(见 `architecture-deviations.md` F2)。

### 8.3 Claude SDK 执行层

`ClaudeSdkEngine.run()` 当前负责:

1. 调用 `queryFn`
2. 接收 SDK 流式消息
3. 从 `system:init` 提取 `session_id`
4. 识别 `stream_event`
5. 将 SDK 消息翻译为域内 `AgentEvent`
6. 避免“增量文本”和“完整 assistant 文本”重复发到前端
7. 尽量保住已拿到的终态结果

### 8.4 分支与重跑

`runs` 表里的 `parentRunId`、`resumeAnchor`、`sdkSessionId` 共同支持:

- 从某轮继续
- 从某轮重新分支
- 审计本轮实际从哪儿起跑

---

## 9. 事件模型

当前统一事件类型 `AgentEvent` 包括:

- `text`
- `thinking`
- `tool_use`
- `tool_result`
- `question`
- `status`
- `artifact`
- `usage`
- `result`

### 9.1 关键事件设计

1. `question`
   - 对应 SDK 的 `AskUserQuestion`
   - 前端渲染成可选按钮
   - 用户回答作为下一轮消息发出

2. `result.runId`
   - 区分同会话并发运行的终态归属

3. `usage`
   - 可能重复上报
   - 前端按 `messageId` 去重后累计

4. state 类事件
   - 当前包括 `status`、`artifact`、`usage`、`result`、`question`
   - 用于断线重连时回放

### 9.2 前端渲染策略

1. 连续 `text` 合并成一段
2. 连续 `thinking` 合并成一段
3. `tool_use` 与 `tool_result` 按 `toolUseId` 配对
4. `usage` 在汇总区显示,不打断正文

---

## 10. 队列、事件与重连

### 10.1 MySQL 队列

`runs` 表承担任务状态机:

- `pending`
- `running`
- `success`
- `failed`
- `cancelled`

通过这些字段实现可靠认领:

- `leaseUntil`
- `leaseOwner`
- `attempts`

`leaseOwner` 的作用是防止失去租约的旧 worker 写入结果。

运行是**至多一次**的:只认领 `pending`;租约过期的 `running` 由孤儿回收判为 `failed`
(`worker_lost`),不会被别的 worker 重跑。单个 worker 进程按 `OWA_WORKER_CONCURRENCY`
并发执行不同会话的运行,同一会话仍然串行。

### 10.2 Redis 事件流

Redis 当前用于:

1. 通过 Redis Streams 保存每个 run 的短期过程事件
2. 以 Stream ID 作为 SSE 游标,支持跨 Web 实例断线续读
3. 审批协调

每个 run 使用独立 Stream,设置长度上限与 TTL。完整历史仍由 `runs` 与 SDK JSONL transcript 提供。

### 10.3 joinStream

`GET /api/sessions/{id}/events` 的职责是把正在跑的运行重新接上:

1. 根据 `runId` 定位对应 Stream
2. 从 `Last-Event-ID` 或 `cursor` 之后读取
3. 先补发保留窗口内的历史事件
4. 再阻塞等待后续事件
5. 收到该 run 的终态后关闭 SSE

---

## 11. API 设计

### 11.1 Web 入口

| 路径 | 说明 |
| --- | --- |
| `POST /api/auth` | 登录 / 注册 / 登出 |
| `GET /api/auth` | 当前登录态 |
| `GET/POST /api/sessions` | 列表 / 创建会话 |
| `POST /api/sessions/{id}/run` | 发起一轮运行 |
| `GET /api/sessions/{id}/events` | joinStream 重连 |
| `GET /api/sessions/{id}/files` | 文件树 / 预览 / 下载 |
| `GET/POST /api/sessions/{id}/approvals` | 待审批 / 批准拒绝 |
| `GET/POST /api/sessions/{id}/branch` | 分支与重跑 |
| `POST /api/sessions/{id}/cancel` | 取消运行 |

### 11.2 智能体与管理入口

| 路径 | 说明 |
| --- | --- |
| `GET/POST /api/agents` | 智能体列表 / 创建更新 |
| `GET/POST/DELETE /api/agents/{id}/share` | 分享管理 |
| `GET/POST/DELETE /api/agents/{id}/knowledge` | 智能体知识库 |
| `GET/POST /api/groups` | 用户组 |
| `POST /api/groups/{id}/members` | 组成员管理 |
| `GET/POST/DELETE /api/keys` | API Key 管理 |
| `PUT /api/me/credentials` | 用户自带凭证 |
| `GET /api/usage` | 用量视图 |

### 11.3 系统集成入口

| 路径 | 说明 |
| --- | --- |
| `POST /api/agents/{id}/invoke` | 对外触发智能体运行 |
| `GET /api/agents/{id}/result` | 查询任务结果 |

### 11.4 健康检查

| 路径 | 说明 |
| --- | --- |
| `GET /api/health?probe=live` | 存活探针 |
| `GET /api/health` | 就绪探针 |

---

## 12. 权限与凭证链

### 12.1 两类鉴权

1. Web 登录态
   - cookie 鉴权
   - 供 Web 工作台使用

2. API Key
   - 第三方系统调用
   - 不等价于 Web 登录态

### 12.2 凭证优先级

agent 实际使用的凭证解析顺序为:

`request > session > user > platform`

其中:

- `baseUrl` 独立解析
- `key` 独立解析
- `model` 独立解析

---

## 13. 安全设计

### 13.1 当前防护

1. 路径围栏
   - 限制 agent 文件写入路径

2. 共享 HOME 分离
   - agent 的 `HOME` 定向到 `.agent-home`

3. 密钥加密与脱敏
   - 用户 key 加密入库
   - 事件流和日志边界做脱敏

4. 审批
   - 可对工具名、命令模式或全部工具启用人工审批

5. 授权显式校验
   - 路由层不信任前端传参

### 13.2 共享 HOME 与隔离粒度

`dataDir/.agent-home` 是平台专门给 Claude Agent SDK / CLI 设的【共享 HOME】——
CLI 原本要写用户 HOME 的内容全部落在这里。

```text
dataDir/
├── .agent-home/              所有任务共用,不属于任何单个会话
│   ├── .claude/              SDK 自己的运行时状态
│   │   ├── projects/         各工作区的会话 JSONL
│   │   ├── sessions/         会话状态 —— 续跑靠它
│   │   └── shell-snapshots/  Shell 快照 —— Bash 靠它
│   ├── .npm/  .cache/        工具缓存,跨任务复用
│   └── ...
└── workspaces/<sessionId>/   单会话工作区,GC 只清这里
```

【`.agent-home/.claude` 必须对 agent 可写】它不只是日志:sessions、shell-snapshots
都在这棵树下。把它禁掉或拆出去,会连带弄坏续跑、子代理与 Bash ——
曾经考虑过“把 transcript 移出共享区”,正是因为这个原因放弃。

【会话隔离靠 SDK 自己的机制】共享 HOME 不会把会话串起来 —— Claude CLI 本来就是
共用一个 `~/.claude`。每个任务的 cwd 不同(`workspaces/<sessionId>`),SDK 把 cwd 编码成
不同的 projectKey,再用唯一 sessionId 区分会话:

```text
projects/<cwd-A 编码>/session-A.jsonl
                     /session-A/subagents/*.jsonl
projects/<cwd-B 编码>/session-B.jsonl
```

并发任务不会互相追写 JSONL,resume 按 sessionId 精确恢复,UI 回放先算 projectKey
再找该目录下的 JSONL —— `transcriptPathFor()` 就是这套推导的镜像。

【真正要分清的两件事】

| 关注点 | 是什么 | 状态 |
| --- | --- | --- |
| 会话路由隔离 | A 的对话会不会串进 B | SDK 机制保证,没问题 |
| 文件读取边界 | agent 能不能读到别的目录 | 共享 HOME 的固有属性 |

后者是用缓存复用换来的代价:同一容器内,A 任务的 Bash 能读到 `projects/` 下
其它任务的 JSONL(SDK 写的未脱敏原文)。单租户 / 内部使用可接受;
对外多租户时官方给的路子是【按租户拆 `CLAUDE_CONFIG_DIR`】(见 sdk-docs/hosting.md 多租户一节),
而不是拆 HOME —— 那样每个租户有自己完整的 `.claude/`,SDK 该有的状态不缺。

### 13.3 当前边界

1. `OWA_SANDBOX=0` 时不具备 OS 沙箱;macOS 本地必须关(SDK 在 26.3.1 上会让 Bash 静默失效)
2. 开启 `OWA_ALLOW_STDIO_MCP=1` 后,智能体可在宿主机启动进程
3. 共享 `.agent-home` 带来缓存复用;会话路由由 SDK 的 projectKey/sessionId 机制隔离,
   代价是同容器内文件读取不隔离(见 13.2)
4. Redis Streams 只保留近期运行事件,永久历史依赖共享磁盘上的 SDK JSONL transcript
5. 多 Worker 部署要求所有实例看到一致的 `workspaceDir` 与 `.agent-home` 绝对路径
6. 容器里跑沙箱需 worker 放开 seccomp(bubblewrap 要 user namespaces),
   否则所有任务硬失败 —— 部署后看 `/api/health` 的 `checks.sandbox` 确认

---

## 14. 前端交互约束

1. 前端用 `fetch + getReader()` 读取 SSE
2. 对话区除最终文本外,还要展示 thinking、tool、status、approval、artifact
3. 打字机效果依赖后端 `stream_event` 与前端连续增量合并
4. `question` 事件必须渲染成可回答的交互元素

---

## 15. 运维约束

1. worker 可独立进程运行,也可嵌在 web 进程里
2. 部署时必须验证任务真实跑通,不能只看进程存活
3. 滚动更新时要给 worker 足够的优雅退出时间
4. 工作空间和 transcript 会持续占用磁盘,需要 GC
5. 生产环境缺少 `OWA_SESSION_SECRET` 或 `OWA_SECRET_KEY` 会拒绝启动
