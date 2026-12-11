# UI 设计文档

本目录是项目界面设计的**唯一源头**。项目根目录的 [`DESIGN.md`](../../DESIGN.md) 是从原型整理出来的规范说明（颜色、字体、圆角、间距、阴影、组件样式、响应式），写代码时按它执行。
优先级：原型 > `DESIGN.md` > 现有代码；两者对不上时以原型为准，并修正 `DESIGN.md`。

## 工作流

```
需求变更 → 改原型 (prototype/) → 确认 → 同步 DESIGN.md → 改代码 (src/)
```

1. **改需求**：明确需要修改的页面、功能和交互；涉及页面归属时更新 `spec/information-architecture.md`。`gaps.md` 仅供历史标注查询，不作为新增需求清单。
2. **改原型**：在 `prototype/` 里修改对应页面，样式取值参照 `DESIGN.md`
3. **确认**：浏览器打开原型页面，确认效果；涉及颜色、字号、组件样式等规范时，同步更新 `DESIGN.md` 和 `src/app/globals.css`
4. **改代码**：按原型实现到 `src/`，颜色、字号等用 `globals.css` 的 token
5. **检查**：`pnpm design:check`（原型、预览页、代码颜色变量是否都与 `DESIGN.md` 一致；加 `-- --write` 先重新生成预览页参数）和 `pnpm design:lint`（官方格式检查）；改了原型交互时再跑 `pnpm design:interaction`（逐页检查能点的东西有没有手型光标和悬停样式，需要 Playwright）

## 目录结构

| 目录 | 内容 | 什么时候看 |
| --- | --- | --- |
| `prototype/` | 22 页完整 HTML 原型，入口 `index.html` | 改界面之前先来这里 |
| `prototype/design-preview.html` | `DESIGN.md` 的可视化目录：色板、字号、圆角、组件样例 | 改了规范或想看全局效果时 |
| `gaps.md` | 改版时的历史差异及原型 A1–A17 标注说明 | 查询原型标注的由来，不代表当前待办 |
| `spec/` | 信息架构及旧路由迁移说明（含历史背景）；`spec/motion.md` 是交互状态与动效的时机和规则 | 查页面归属；加动效前先看 motion.md |
| `frontend-effects/` | 前端效果词典（46 个动效，MIT，作者 xianxie6），动效参考 | 挑效果、对参数 |

## 原型入口

用浏览器打开 `prototype/index.html`，可以导航到所有 22 个页面。

共用样式和外壳在 `prototype/assets/`。

## 设计背景

2026-11-11 出了三个方向，用户选定了「对话搭建」方向（暖纸风 + 上线清单）。
之后按这个方向补全了所有功能的原型，并落地到代码中。
落选方向和选型记录已从仓库移除，需要时到 git 历史的 `docs/design/archive/` 下查看。
