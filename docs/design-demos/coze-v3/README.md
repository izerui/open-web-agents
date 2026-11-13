# coze-v3 · 参考扣子的重设计（2026-11-11）

用 huashu-design 出了三个完整方向，选定 **dir-2「对话搭建」**，并按它补全了全部功能的原型、落地到产品。

## 三个方向

| 目录 | 方向 | 骨架 | 状态 |
| --- | --- | --- | --- |
| [`dir-1-orchestration/`](dir-1-orchestration/dir-1.html) | 「编排台」 · 扣子编排页三栏 | 全局窄导航 ＋ 三栏同屏构建器 ＋ 顶部阶段页签，冷靛蓝 | 未选 |
| [`dir-2-chat-build/`](dir-2-chat-build/dir-2.html) | 「对话搭建」 · 扣子 2026 官网暖纸风 ＋ 上线清单 | 对话优先 ＋ 右侧实时卡片 ＋ 发布清单，暖纸 | **选定，已落地** |
| [`dir-3-launch-track/`](dir-3-launch-track/dir-3.html) | 「上线轨道」 · Linear ＋ Swiss 白底 | 顶栏 ＋ 横向阶段轨道 ＋ 专注单页 ＋ ⌘K | 未选 |

每个方向目录里是该方向的完整版 `dir-N.html` 和截图 `dir-N-*.png`（对话、构建、市场、管理、手机端、新建 / 评测 / 发布 / 接入流程）。

## dir-2 目录里还有

- `prototype/`：按 dir-2 补全全部功能的整版原型，共 22 页，入口 `prototype/index.html`；共用样式和外壳在 `prototype/assets/`，各页截图在 `prototype/shots/`
- `gaps.md`：dir-2 设计与现有产品的差异清单（A1–A17，已决定全部补上）
- `_brief-common.md`：给分页出原型的子代理的共同说明
- `implementation/`：落地记录
  - `phase-1/` … `phase-8/`：各阶段实现截图与记录
  - `e2e/`：端到端测试截图
  - `fidelity/`：原型与产品的还原度排查、修复清单和复查报告

## 三个方向共用的输入

- `spec.md`：设计 spec（受众、业务约束、演示内容）
- `features.md`：从代码逐页盘点的完整功能清单
- `information-architecture.md`：信息架构（一级空间、构建页五阶段、旧路由 → 新位置）
- `product-facts.md` ＋ `refs/`：扣子官网与官方文档的参照事实和截图
- `directions.md` ＋ `thumbs.html` / `thumbs.png`：六个候选方向卡和缩略图，以及如何合并成三个完整版
- `direction-approved.md`：选型记录和用户原话
