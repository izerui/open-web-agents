---
version: alpha
name: <产品名>
description: <一段话说清整体气质：底色、卡片、强调方式、彩色用在哪、标题和正文字体、品牌识别物。>

colors:
  # 动作
  primary: "#000000"
  primary-hover: "#000000"
  on-primary: "#FFFFFF"
  # 画布与表面（从浅到深）
  canvas: "#FFFFFF"
  surface: "#FFFFFF"
  surface-hover: "#000000"
  # 线
  line: "#000000"
  ring: "#000000"
  # 文字
  ink: "#000000"
  muted: "#000000"
  # 状态（只表达状态，不做装饰）
  success: "#000000"
  success-soft: "#000000"
  warning: "#000000"
  warning-soft: "#000000"
  error: "#000000"
  error-soft: "#000000"

typography:
  headline-lg:
    fontFamily: "<标题字体>, serif"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.3
  title-md:
    fontFamily: "<正文字体>, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
  body-md:
    fontFamily: "<正文字体>, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.55
  label-sm:
    fontFamily: "<正文字体>, sans-serif"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4

rounded:
  sm: 8px
  md: 10px
  lg: 12px
  full: 9999px

spacing:
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  page-x: 32px

components:
  page:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 40px
    padding: 0 18px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: 20px
---

<!--
  写法说明（写完删掉这段注释）：
  - 开头 --- 之间是机器可读参数，格式遵循 Google 的 DESIGN.md 规范，用
    `npx -y -p @google/design.md designmd lint DESIGN.md` 检查格式与对比度。
  - 参数的唯一来源是已确认的原型：从原型的 CSS 里把用到的颜色、字号、圆角、间距全部收进来，
    相近值先合并再写；不要凭空发明原型里没有的值。
  - 组件的变体（-hover、-active、-sm）各写一项。边框色目前不能写进组件参数，只在正文说明。
  - 下面各章用人话解释「为什么这样用」，并用 @<预览页>#<id> 指到预览页里的样例。
-->

## Overview

<两三句话：这个产品给谁用、气质、和同类产品最不一样的地方。>

## Colors

### 动作与画布
### 表面层次（从浅到深）
### 线
### 文字
### 状态色（只表达状态）

## Typography

### 字体
### 层级
### 原则

## Layout

### 骨架
### 间距
### 留白与限宽

## Elevation & Depth

## Shapes

## Motion & Micro-interaction

<一句话原则，如「快而克制：反馈立刻出现，没有装饰性的循环动画」。>

| 时机 | 发生什么 | 时长 / 曲线 |
| --- | --- | --- |
| 首次打开页面 | 加载占位 → 内容块错峰浮现、表格逐行淡入、数字滚动 | <0.3s 占位；0.24s，错峰 40ms> |
| 列表重新加载 | 只显示加载占位，结果直接出现 | — |
| 切换页签 | 选中线滑动，新区域整块淡入一次 | <0.16s> |
| 打开浮层 | <菜单、弹窗、抽屉各自的进场> | <…> |
| 状态变化 | 悬停、按下、选中只有颜色、边框、阴影过渡 | <150–200ms> |

减少动态效果打开时全部关闭，加载占位照常显示。

## Voice & Content Strategy

<文案规则：空状态怎么说、按钮怎么写、禁用词。能写成正则的，同步写进 design-check.config.json 的 copyRules。>

## Components

### 按钮 → `@docs/design/prototype/design-preview.html#button-primary`
### 输入
### 卡片与面板
### 列表、导航与表格
### 状态反馈
### 浮层

## Do's and Don'ts

**Do**
- 颜色、字号、圆角从开头参数里取；代码用 token，不写色值。

**Don't**
- 不新增规范外的颜色和字号；要「再深一点」先在现有层次里找。

## Responsive Behavior

## Iteration Guide

**改设计的流程**
1. 先改原型，浏览器打开确认。
2. 同步本文件的开头参数和对应章节。
3. 同步代码 token 文件和预览页（`--write`）。
4. 跑检查，再改产品代码。

**检查命令**
- 格式与对比度：`npm run design:lint`
- 三方一致：`npm run design:check`

## Known Gaps

<诚实列出：哪些没设计（如深色模式）、哪些规则没有工具检查、哪些页面没在真实产品里核对过、lint 的哪些提示是预期内的及原因。>
