---
name: ui-design-system-pipeline
description: 前端改版与设计规范建立的整套流程：摸底功能 → 出三个设计方向让用户选 → 补全 HTML 原型 → 分阶段落地到代码 → 整理成 Google 格式的 DESIGN.md → 用脚本自动检查原型、规范、代码三方一致 → 写进项目约定。用户要重构/改版前端、重做界面风格、「做成 XX 那种感觉」、建立或整理设计规范（design system、design tokens、DESIGN.md）、让代码和设计稿对齐、给项目加设计检查、统一交互状态和动效（悬停、按下、加载占位、进场动效、卡顿），或者想给一个项目从零建立「原型 → 规范 → 代码」的设计流程时，都用这个技能；即使用户只说「界面太乱了想统一一下」或「照这个原型把前端改了」也应触发。只改一个按钮颜色这类单点小改动不需要。
---

# 前端改版与设计规范流程

把一次前端改版做成可重复的流程：先让用户在几个真实方向里挑，再把选中的方向做成完整原型，照原型改代码，最后把原型里的取值整理成规范，并用脚本守住它。

适用于任何有前端界面的项目，技术栈不限（React、Vue、Svelte、纯 HTML 都行；Tailwind 相关的检查可以关掉）。阶段细则见 `references/phases.md`。

## 核心原则（理解了这几条，细节都能推出来）

1. **原型是唯一源头**：原型 > DESIGN.md > 现有代码。设计在原型里定，规范是从原型「抄」出来的说明书，代码照规范写。三者冲突时按这个顺序判断谁对，否则每次争论都要从头来。
2. **先给选择，再做执行**：用户看到实物才知道自己要什么。出三个彼此真正不同的方向，摆出来就停下等用户选，不替用户选、不擅自混搭。
3. **确认之前不改产品代码**：方向和原型都要用户点头。原型改起来便宜，代码改起来贵。
4. **每个决定都留文字记录**：用户原话、选了什么、放弃了什么，写进文件。几周后没人记得为什么是这个颜色。
5. **能被脚本拦的就别靠自觉**：颜色、字号、圆角、文案这些能写成规则的，进检查脚本；发现一类新的走样，先加规则让它报出来，再改代码。
6. **每一步都要有证据**：截图（桌面 1440 + 手机 375）、端到端测试、检查脚本输出。说「做完了」之前，拿出这三样里相关的那几样。

## 先判断用户在哪一步

不是每次都要从头走。先看项目里已有什么，从缺的那一步开始：

| 项目现状 | 从哪开始 |
| --- | --- |
| 没有原型，要改版 | 阶段 0 |
| 已有选定方向，没有完整原型 | 阶段 2 |
| 已有确认的原型，代码还是旧的 | 阶段 3 |
| 代码已按原型改完，没有成文规范 | 阶段 4 |
| 有 DESIGN.md 但没有检查 | 阶段 4 的第 3–6 步 |
| 规范和检查都齐了，只是要改一个界面 | 只走「日常变更流程」 |

拿不准就问用户一句，并说明你看到了什么。

## 六个阶段

| 阶段 | 做什么 | 产出 | 关卡（不过不往下走） |
| --- | --- | --- | --- |
| 0 摸底 | 盘点现有功能和页面，收集用户点名的参照（真实截图） | `docs/design/spec/features.md`、`information-architecture.md`、`refs/` | 用户确认功能清单和参照 |
| 1 定方向 | 六张方向卡 → 三个完整 HTML 方向 + 截图 → 用户选 | `archive/directions.md`、`archive/dir-N-*/`、`archive/direction-approved.md`（含用户原话） | 用户明确选定 |
| 2 补全原型 | 选中方向扩成全部页面；列出原型有、产品没有的差异；最后过一遍交互状态和动效 | `docs/design/prototype/`（含 `index.html`、`assets/`）、`gaps.md`、动效说明、截图 | 用户确认原型，gaps 每条有结论，交互巡检 0 处 |
| 3 落地 | 先打地基（token、基础组件、外壳导航），再按区域分阶段替换页面 | 代码 + 每阶段的测试和截图 + 还原度排查清单 | 测试全过、还原度清单清空 |
| 4 规范化 | 写 DESIGN.md（含动效时机表）、收敛原型、生成预览页、装检查脚本、代码向规范看齐 | `DESIGN.md`、`design-preview.html`、`design-check.config.json`、`scripts/check-design-tokens.mjs`、`scripts/check-interaction-states.mjs`、npm 命令 | `design:check` 通过，`design:lint` 0 错误 |
| 5 固化 | 规则写进项目约定文件，写设计目录说明，清理过程文件 | `AGENTS.md`/`CLAUDE.md` 段落、`docs/design/README.md` | — |

每个阶段的具体步骤、注意事项和做完的标志，在 `references/phases.md` 里对应章节。开始一个阶段前先读那一节。

## 工具怎么选

- **出方向和原型**：本机装了 `huashu-design` 技能就调用它（它自带「六卡选三、摆出来就停」的流程和打磨环）；没装就按 `references/phases.md` 阶段 1 自己做。原型都是纯 HTML + CSS，不用框架，浏览器直接打开。
- **交互状态和动效**（阶段 2 末尾）：先读 `references/motion-and-interaction.md`。效果从技能自带的前端效果词典 `assets/frontend-effects/index.html` 里挑（46 个效果，浏览器直接打开试，每个附参数和要点），工作台类页面只用反馈类效果。项目里已有动效参考的，以项目的为准。
- **截参照、截原型、看效果**：agent-browser 技能或 Playwright。参照必须截真实页面，不凭记忆描述别人的界面。
- **基础组件**（阶段 3）：React + Tailwind 项目优先 shadcn/ui（底层 Radix UI），图标 lucide-react，命令面板 cmdk，提示 sonner。别的技术栈选对应的无样式组件库，样式全部按原型改。
- **规范格式**（阶段 4）：Google 的 DESIGN.md 格式，用 `npx -y -p @google/design.md designmd lint DESIGN.md` 检查格式和对比度。
- **三方一致检查**（阶段 4）：本技能的 `scripts/check-design-tokens.mjs`，不依赖任何 npm 包，所有路径和规则写在配置文件里。

## 技能自带的文件

| 文件 | 用途 |
| --- | --- |
| `references/phases.md` | 六个阶段的详细步骤和做完的标志，外加日常变更流程 |
| `references/motion-and-interaction.md` | 交互状态基线、动效时机、46 个效果怎么选、性能自查、深色主题和「待后端对接」标记 |
| `references/project-rules-template.md` | 阶段 5 写进 `AGENTS.md`/`CLAUDE.md` 和 `docs/design/README.md` 的模板 |
| `assets/DESIGN.template.md` | DESIGN.md 骨架（Google 格式的参数块 + 各章节） |
| `assets/design-check.config.example.json` | 检查脚本的通用配置模板 |
| `assets/design-preview.template.html` | 规范预览页模板，由脚本 `--init-preview` 生成 |
| `assets/frontend-effects/` | 前端效果词典（46 个动效，单个 HTML，MIT 协议，作者 xianxie6） |
| `scripts/check-design-tokens.mjs` | 三方一致检查脚本 |
| `scripts/check-interaction-states.mjs` | 交互巡检：能点的有没有手型光标和悬停样式（需要 Playwright） |

### 检查脚本用法

```bash
# 在目标项目根目录
cp <技能目录>/scripts/check-design-tokens.mjs scripts/
cp <技能目录>/assets/design-check.config.example.json design-check.config.json
# 编辑配置：路径、代码变量到规范颜色名的对照、文案规则

node scripts/check-design-tokens.mjs --init-preview   # 第一次：生成预览页
node scripts/check-design-tokens.mjs --write          # 规范改了以后：重写预览页参数块再检查
node scripts/check-design-tokens.mjs                  # 只检查，有问题退出码 1

cp <技能目录>/scripts/check-interaction-states.mjs scripts/
node scripts/check-interaction-states.mjs             # 交互巡检，有问题退出码 1
```

配置项说明：

| 配置项 | 含义 |
| --- | --- |
| `designFile` / `prototypeDir` / `previewFile` | 规范文件、原型目录、预览页的路径；不需要的设为 null |
| `codeDirs` / `codeExts` | 要检查的产品代码目录和文件类型 |
| `ignoreDirs` / `ignoreFilePatterns` | 跳过的目录名、文件路径正则（测试、构建产物、截图） |
| `tokenCssFile` / `tokenCssSelector` | 代码里定义颜色变量的文件和选择器（如 `globals.css` 的 `:root`）；没有设为 null |
| `tokenCssMap` | 代码变量名 → 规范颜色名，名字不一样的才需要写 |
| `tokenCssAutoMatchSameName` | 和规范颜色同名的变量自动对照 |
| `tailwind` | 是否检查 Tailwind 类名（`bg-[#…]`、`rounded-*`、`text-[Npx]`） |
| `extraFontSizes` / `extraRadiusValues` / `extraRoundedArbitrary` | 规范外但允许的例外（原型工具专用字号、胶囊圆角、特殊形状），每条都应在 DESIGN.md 里有说明 |
| `prototypeIgnoreLinePatterns` | 原型里不属于产品的行（如展示用的手机外框），整行跳过 |
| `copyRules` | 文案规则：`pattern` 是正则，`message` 是提示语；来源是 DESIGN.md 的文案章节 |
| `interaction` | 交互巡检用：跳过的页面和元素、点开抽屉弹窗的按钮、页面就绪判断、等待时长 |

脚本要复制进项目，不要让项目依赖技能目录：技能会更新，项目的检查不能跟着悄悄变。

它检查：原型的颜色、字号、圆角都在规范里；代码 token 文件的颜色变量和规范同值；产品代码不写死色值、字号和圆角都在档位里（Tailwind 项目）；配置的文案规则；预览页参数块和规范同步。项目没有某一项（比如不用 Tailwind、没有 token 文件），在配置里关掉或设为 null。

## 日常变更流程（规范建好之后）

```
明确需求 → 改原型 → 浏览器确认 → 同步 DESIGN.md、代码 token、预览页(--write) → 改代码 → design:check + design:lint
```

新颜色、新字号是最后手段，先在现有层次里找。

用户指出「某处没有悬停、动效只做了一半、有点卡」时，不要只修他点到的那一处：先全站排查（交互巡检脚本、对照效果词典的参数、性能自查），列出清单，再一起修。

## 向用户汇报

每个关卡都要停下来让用户看，汇报时说清：做了什么、产出在哪（文件路径和截图）、需要用户决定什么。没验证的（比如管理员页面没登录看过、Windows 没试过）照实说，并写进 DESIGN.md 的 Known Gaps。
