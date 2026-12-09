# 写进项目约定文件的模板

阶段 5 用。把下面两段改成项目的实际路径后，分别放进项目的编码助手约定文件（`AGENTS.md`、`CLAUDE.md`、`.cursorrules` 之类，项目有哪个用哪个，只维护一份，其他文件引用它）和 `docs/design/README.md`。

---

## 片段一：约定文件里的「前端设计规则」

```markdown
### 前端设计规则

**原型是界面设计的唯一源头**，根目录 `DESIGN.md` 是从原型整理出来的规范（颜色、字体、圆角、间距、阴影、组件样式、响应式），写界面代码时按它执行。
优先级：原型 > `DESIGN.md` > 现有代码。所有界面改动都按这个流程：

1. 功能新增或修改，先在 `docs/design/prototype/` 里改原型（样式取值参照 `DESIGN.md`）
2. 确认原型效果后，改动若涉及颜色、字号、组件样式等规范，同步更新 `DESIGN.md` 和 `<代码 token 文件>`
3. 再改 `src/` 里的代码，按 `DESIGN.md` 实现；颜色、圆角用 token 名（如 `bg-surface`、`rounded-md`），不写 `bg-[#…]`、`rounded-[Npx]`
4. `DESIGN.md` 与原型对不上时以原型为准并修正 `DESIGN.md`；代码与 `DESIGN.md` 对不上时改代码
5. 说完成之前跑 `npm run design:check`（必须通过）和 `npm run design:lint`（0 个错误；预期内的提示见 `DESIGN.md`「Known Gaps」）

原型目录结构、工作流和设计背景见 `docs/design/README.md`。
```

## 片段二：`docs/design/README.md`

```markdown
# UI 设计文档

本目录是项目界面设计的**唯一源头**。根目录的 `DESIGN.md` 是从原型整理出来的规范说明，写代码时按它执行。
优先级：原型 > `DESIGN.md` > 现有代码。

## 工作流

需求变更 → 改原型 (prototype/) → 确认 → 同步 DESIGN.md → 改代码 (src/)

1. **改需求**：明确要改的页面、功能和交互；涉及页面归属时更新 `spec/information-architecture.md`
2. **改原型**：在 `prototype/` 里改对应页面，样式取值参照 `DESIGN.md`
3. **确认**：浏览器打开原型确认；涉及规范时同步 `DESIGN.md` 和代码 token 文件
4. **改代码**：按原型实现，用 token
5. **检查**：`npm run design:check`（加 `-- --write` 先重新生成预览页参数）和 `npm run design:lint`

## 目录结构

| 目录 | 内容 | 什么时候看 |
| --- | --- | --- |
| `prototype/` | 全部页面的 HTML 原型，入口 `index.html` | 改界面之前 |
| `prototype/design-preview.html` | `DESIGN.md` 的可视化：色板、字号、圆角、组件样例 | 改了规范、想看全局效果时 |
| `gaps.md` | 改版时的历史差异与原型标注说明 | 查标注由来，不当待办 |
| `spec/` | 功能清单与信息架构 | 查页面归属 |

## 设计背景

<日期> 出了三个方向，用户选定了「<方向名>」（<一句话特征>）。之后按这个方向补全全部原型并落地到代码。
落选方向和选型记录已从仓库移除，需要时到 git 历史的 `docs/design/archive/` 下查看。
```

## 片段三（可选）：Claude Code 专用补充

如果项目用 `CLAUDE.md`，可以再加一段界面任务的提醒：

```markdown
## 界面任务

- 动界面之前先读根目录的 `DESIGN.md` 和 `docs/design/README.md`。`DESIGN.md` 较长，不整份引用，做界面任务时再读。
- 代码里颜色、圆角用 `<代码 token 文件>` 的名字，不写裸色值。
- 说完成之前跑 `npm run design:check` 和 `npm run design:lint`。
```
