# CLAUDE.md

项目约定只维护一份，在 `agents.md`（所有编码 agent 共用）。这里直接引用，不重复写；要改约定请改 `agents.md`。

@agents.md

## 界面任务

- 动界面（页面、组件、样式、文案）之前，先读根目录的 `DESIGN.md`（设计规范：颜色、字号、圆角、间距、组件、文案）和 `docs/design/README.md`（原型与工作流）。`DESIGN.md` 较长，不在这里整份引用，做界面任务时再读。
- 优先级：原型（`docs/design/prototype/`）> `DESIGN.md` > 现有代码。先改原型并确认，再同步 `DESIGN.md`，最后改代码。
- 代码里颜色、圆角用 `src/app/globals.css` 的名字（如 `bg-surface-panel`、`rounded-md`），不写 `bg-[#…]`、`rounded-[Npx]`。
- 说完成之前跑 `pnpm design:check` 和 `pnpm design:lint`；前者必须通过，后者 0 个错误（11 条提示是预期内的，见 `DESIGN.md`「Known Gaps」）。
