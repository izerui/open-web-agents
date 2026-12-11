---
version: alpha
name: Open Web Agents
description: 暖纸底色的智能体平台界面。米黄纸色画布上放白色卡片，靠细线和留白分层；近黑胶囊按钮是唯一的强调，彩色只用来表达成功、警示、错误三种状态。标题、智能体名、统计数字用思源宋体，正文用 Inter Tight + 苹方。每个智能体有一个带眼睛的圆形色块头像，处处一致。

colors:
  # 动作
  primary: "#1C1C1C"
  primary-hover: "#000000"
  on-primary: "#FFFFFF"
  # 画布与表面
  canvas: "#F7F6F2"
  band: "#EFEEE8"
  surface: "#FFFFFF"
  surface-panel: "#F2F1EC"
  surface-subtle: "#FBFAF7"
  surface-muted: "#F6F5F1"
  surface-row-hover: "#FAF9F6"
  surface-selected: "#F4F2EC"
  surface-hover: "#EFEDE7"
  surface-hover-strong: "#F2F0EA"
  surface-well: "#F1EFEA"
  control-groove: "#ECEAE3"
  nav-active: "#E9E7E0"
  disabled: "#E3E0D8"
  focus-halo: "#ECE9E1"
  face: "#D9D1C1"
  # 线
  line: "#E6E3DB"
  line-soft: "#EFECE5"
  line-strong: "#D9D5CB"
  line-hover: "#BDB8AC"
  line-dashed: "#C9C4B8"
  control-border: "#B5B0A4"
  ring: "#9C978B"
  # 文字
  ink: "#1B1B1A"
  ink-secondary: "#3C3A35"
  ink-tag: "#4D4A43"
  muted: "#6B6860"
  disabled-text: "#57544D"
  faint: "#8A867C"
  # 状态：成功
  success: "#3F7A57"
  success-soft: "#E8EFE9"
  success-text: "#2F6345"
  success-surface: "#F3F7F3"
  success-line: "#CFE0D3"
  diff-add: "#EDF4EE"
  diff-add-text: "#245437"
  # 状态：警示
  warning: "#B7791F"
  warning-soft: "#FBF1DE"
  warning-text: "#85570F"
  warning-surface: "#FFF9EC"
  warning-line: "#E7C78C"
  # 状态：错误
  error: "#B4442F"
  error-soft: "#F8E7E2"
  error-surface: "#FCF3F0"
  error-line: "#EBC5BB"
  error-button-line: "#E7C9C0"
  diff-del: "#FAEDEA"
  diff-del-text: "#8F3423"
  # AI 刚更新
  fresh: "#FFF6E3"
  fresh-flash: "#FCE9B8"
  fresh-tag: "#FBE7BD"
  fresh-text: "#7A4F0C"
  # 对话
  user-bubble: "#E2E9E3"
  # 深色表面（代码块、Key、设计器头部）
  surface-dark: "#1F1E1C"
  surface-dark-hover: "#34322D"
  line-dark: "#4A4842"
  on-dark: "#EAE6DC"
  on-dark-strong: "#F2EFE7"
  code-keyword: "#E3B778"
  code-string: "#A9CFA4"
  code-comment: "#A29D90"
  # 原型新风格（与 maas-api 原型同一套暖色体系，2026-12-11）：原型已改用这两组；确认后替换上面的同名值并同步 src/app/globals.css
  theme-light:
    primary-disabled: "#AE785A"
    primary: "#A74F0C"
    primary-hover: "#923F00"
    on-primary: "#FFFFFF"
    canvas: "#F1EFEC"
    band: "#ECE6E0"
    surface: "#FEFDFD"
    surface-panel: "#F6F3F0"
    surface-subtle: "#F8F6F4"
    surface-muted: "#EFEBE6"
    surface-row-hover: "#EFEBE6"
    surface-selected: "#FBEBE1"
    surface-hover: "#ECE6E0"
    surface-hover-strong: "#E3DDD7"
    surface-well: "#EFEBE6"
    control-groove: "#ECE6E0"
    nav-active: "#FEFDFD"
    disabled: "#E3DDD7"
    focus-halo: "#FBEBE1"
    face: "#FBEBE1"
    line: "#D5D0CC"
    line-soft: "#E1DDD9"
    line-strong: "#C2BCB7"
    line-hover: "#C2BCB7"
    line-dashed: "#BDB6B0"
    control-border: "#D2CDC8"
    ring: "#C66A28"
    ink: "#1D1A18"
    ink-secondary: "#413C38"
    ink-tag: "#413C38"
    muted: "#675E58"
    disabled-text: "#675E58"
    faint: "#8C8079"
    success: "#21763C"
    success-soft: "#DFF6E2"
    success-text: "#21763C"
    success-surface: "#EFFAF1"
    success-line: "#9ECBA6"
    diff-add: "#DFF6E2"
    diff-add-text: "#21763C"
    warning: "#9B4805"
    warning-soft: "#FBEBE1"
    warning-text: "#9B4805"
    warning-surface: "#FCF3EE"
    warning-line: "#E6C2AD"
    error: "#BE2323"
    error-soft: "#FFE9E5"
    error-surface: "#FFF4F2"
    error-line: "#F6C3BC"
    error-button-line: "#F6C3BC"
    diff-del: "#FFE9E5"
    diff-del-text: "#BE2323"
    fresh: "#FCF3EE"
    fresh-flash: "#F9DCC8"
    fresh-tag: "#FBEBE1"
    fresh-text: "#A74F0C"
    user-bubble: "#FBEBE1"
    surface-dark: "#1B1816"
    surface-dark-hover: "#272320"
    line-dark: "#3B3734"
    on-dark: "#EAE7E4"
    on-dark-strong: "#FEFDFD"
    code-keyword: "#EEAE7B"
    code-string: "#A9CFA4"
    code-comment: "#B1A9A3"
    brand: "#C66A28"
    accent: "#FBEBE1"
    accent-soft: "#FCF3EE"
    accent-line: "#E5BAA1"
    on-dark-muted: "#B1A9A3"
    success-on-dark: "#76CF8A"
  theme-dark:
    primary-disabled: "#6E4E38"
    primary: "#E0955A"
    primary-hover: "#EDAA72"
    on-primary: "#16110E"
    canvas: "#16110E"
    band: "#1B1511"
    surface: "#1F1814"
    surface-panel: "#1B1511"
    surface-subtle: "#241C18"
    surface-muted: "#241C18"
    surface-row-hover: "#241C18"
    surface-selected: "#33241A"
    surface-hover: "#2A211C"
    surface-hover-strong: "#352A23"
    surface-well: "#241C18"
    control-groove: "#2A211C"
    nav-active: "#2A211C"
    disabled: "#352A23"
    focus-halo: "#33241A"
    face: "#33241A"
    line: "#3A2F28"
    line-soft: "#2E2520"
    line-strong: "#43372F"
    line-hover: "#54463C"
    line-dashed: "#5E4F44"
    control-border: "#43372F"
    ring: "#D98A4E"
    ink: "#EFE6DC"
    ink-secondary: "#D6CABE"
    ink-tag: "#D6CABE"
    muted: "#A8978A"
    disabled-text: "#A8978A"
    faint: "#86766A"
    success: "#7BCB8E"
    success-soft: "#1C2A1F"
    success-text: "#7BCB8E"
    success-surface: "#18231B"
    success-line: "#2F5A3A"
    diff-add: "#1C2A1F"
    diff-add-text: "#7BCB8E"
    warning: "#E8A45C"
    warning-soft: "#33241A"
    warning-text: "#E8A45C"
    warning-surface: "#2A1F18"
    warning-line: "#5A3D2A"
    error: "#F08070"
    error-soft: "#331C19"
    error-surface: "#2A1815"
    error-line: "#5C2D27"
    error-button-line: "#5C2D27"
    diff-del: "#331C19"
    diff-del-text: "#F08070"
    fresh: "#2A1F18"
    fresh-flash: "#4A2F1C"
    fresh-tag: "#33241A"
    fresh-text: "#EDAA72"
    user-bubble: "#33241A"
    surface-dark: "#110D0A"
    surface-dark-hover: "#1B1511"
    line-dark: "#3A2F28"
    on-dark: "#EFE6DC"
    on-dark-strong: "#EFE6DC"
    code-keyword: "#EEAE7B"
    code-string: "#A9CFA4"
    code-comment: "#A8978A"
    brand: "#D98A4E"
    accent: "#33241A"
    accent-soft: "#2A1F18"
    accent-line: "#6E4A31"
    on-dark-muted: "#A8978A"
    success-on-dark: "#7BCB8E"
  # 智能体头像色块（身份色，不表达状态）
  avatar:
    coral: "#F2B49B"
    lavender: "#C8C2E8"
    wheat: "#E7D2AA"
    sage: "#CADBCF"
    mist: "#B9D0E8"
    pink: "#F4B3C3"
    camel: "#E3C59D"
    sprout: "#C9DDBD"
    oat: "#DAD3C4"
    mint: "#B8DCD6"
    mustard: "#F0D58C"
    default: "#E6E1D6"

typography:
  display-hero:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 52px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: 0.01em
  display-xl:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.01em
  display-login:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 38px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0.01em
  display-lg:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.01em
  headline-lg:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.01em
  headline-md:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: 0.01em
  headline-sm:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.01em
  title-xl:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: 0.01em
  title-lg:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0.01em
  title-md:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0.01em
  title-sm:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 19px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.01em
  title-card:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0.01em
  body-lead:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.6
  label-lg:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.5
  body-lg:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
  label-brand:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.4
  body-chat:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 14.5px
    fontWeight: 400
    lineHeight: 1.7
  body-md:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.55
  button:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1
  label-md:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.45
  label-table:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 12.5px
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.45
  code-md:
    fontFamily: "JetBrains Mono, SF Mono, ui-monospace, Menlo, monospace"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.65
  code-sm:
    fontFamily: "JetBrains Mono, SF Mono, ui-monospace, Menlo, monospace"
    fontSize: 12.5px
    fontWeight: 400
    lineHeight: 1.55
  kbd:
    fontFamily: "JetBrains Mono, SF Mono, ui-monospace, Menlo, monospace"
    fontSize: 11px
    fontWeight: 400
    lineHeight: 1.4
  mobile-body-md:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  mobile-title-header:
    fontFamily: "Inter Tight, PingFang SC, system-ui, sans-serif"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.3

rounded:
  hair: 2px
  xxs: 3px
  xs: 5px
  chip: 6px
  sm: 8px
  well: 9px
  md: 10px
  lg: 12px
  xl: 14px
  2xl: 16px
  3xl: 18px
  4xl: 22px
  full: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 20px
  xl: 24px
  xxl: 28px
  section: 48px
  section-x: 80px
  page-x: 34px
  page-y: 28px
  topnav-height: 60px
  builder-head-height: 64px
  sidebar-width: 220px
  agent-list-width: 232px
  session-list-width: 268px
  workspace-width: 372px
  builder-chat-width: 428px
  desktop-min-width: 1280px
  mobile:
    page-x: 18px
    tabbar-height: 78px
    touch-target: 44px

motion:
  state-change:
    duration: 200ms
    delay: 0ms
    timingFunction: ease
  load-progress:
    duration: 1400ms
    delay: 0ms
    timingFunction: cubic-bezier(0.1, 0.6, 0.2, 1)
  menu-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  drawer-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: ease-out
  message-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  check-pop:
    duration: 350ms
    delay: 0ms
    timingFunction: ease-out
  fresh-flash:
    duration: 1200ms
    delay: 0ms
    timingFunction: ease-out
  spinner:
    duration: 800ms
    delay: 0ms
    timingFunction: linear
  run-sweep:
    duration: 1800ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)

components:
  page:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
  band-section:
    backgroundColor: "{colors.band}"
    padding: 48px 80px
  top-nav:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.muted}"
    height: 60px
    padding: 0 28px
  nav-brand:
    textColor: "{colors.ink}"
    typography: "{typography.label-brand}"
  nav-item:
    textColor: "{colors.muted}"
    typography: "{typography.body-md}"
    rounded: "{rounded.full}"
    height: 36px
    padding: 0 14px
  nav-item-hover:
    backgroundColor: "{colors.surface-hover}"
    textColor: "{colors.ink}"
  nav-item-active:
    backgroundColor: "{colors.nav-active}"
    textColor: "{colors.ink}"
  credit-pill:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    height: 34px
  user-face:
    backgroundColor: "{colors.face}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.full}"
    size: 34px
  side-nav:
    width: 220px
    padding: 18px 12px
  side-item:
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.lg}"
    height: 40px
    padding: 0 12px
  side-item-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
  list-item-hover:
    backgroundColor: "{colors.surface-hover}"
  list-item-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.full}"
    height: 40px
    padding: 0 18px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-primary-sm:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    height: 32px
    padding: 0 14px
  button-ghost:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.full}"
    height: 40px
    padding: 0 18px
  button-ghost-hover:
    backgroundColor: "{colors.surface-hover-strong}"
    textColor: "{colors.ink}"
  button-success:
    backgroundColor: "{colors.success}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.full}"
    height: 40px
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.error}"
    typography: "{typography.button}"
    rounded: "{rounded.full}"
    height: 40px
  button-disabled:
    backgroundColor: "{colors.disabled}"
    textColor: "{colors.disabled-text}"
    rounded: "{rounded.full}"
  button-icon:
    textColor: "{colors.ink-tag}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    height: 30px
    padding: 0 10px
  button-icon-hover:
    backgroundColor: "{colors.surface-hover}"
  button-close:
    rounded: "{rounded.full}"
    size: 36px
  button-close-hover:
    backgroundColor: "{colors.surface-hover-strong}"
  button-send:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    size: 40px
  text-link:
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
  text-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    height: 38px
    padding: 0 12px
  text-input-focused:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
  form-label:
    textColor: "{colors.muted}"
    typography: "{typography.label-md}"
  ask-box:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body-lead}"
    rounded: "{rounded.4xl}"
    width: 780px
  composer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
  radio-dot:
    backgroundColor: "{colors.surface}"
    size: 16px
    rounded: "{rounded.full}"
  radio-dot-selected:
    backgroundColor: "{colors.ink}"
  tag:
    backgroundColor: "{colors.surface-hover}"
    textColor: "{colors.ink-tag}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    height: 22px
    padding: 0 8px
  tag-ok:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success-text}"
  tag-warn:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning-text}"
  tag-bad:
    backgroundColor: "{colors.error-soft}"
    textColor: "{colors.error}"
  tag-dark:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  stage-badge:
    backgroundColor: "{colors.disabled}"
    textColor: "{colors.ink-tag}"
    typography: "{typography.caption}"
    rounded: "{rounded.md}"
  segmented:
    backgroundColor: "{colors.control-groove}"
    rounded: "{rounded.full}"
    padding: 3px
  segmented-item:
    textColor: "{colors.muted}"
    typography: "{typography.label-md}"
    height: 30px
  segmented-item-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
  stage-bar-item:
    textColor: "{colors.muted}"
    typography: "{typography.body-md}"
    rounded: "{rounded.full}"
    height: 40px
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.3xl}"
  panel-muted:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.3xl}"
  market-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.3xl}"
    padding: 20px
  market-card-title:
    textColor: "{colors.ink}"
    typography: "{typography.title-card}"
  market-card-desc:
    textColor: "{colors.ink-tag}"
    typography: "{typography.body-md}"
  stat-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.headline-sm}"
    rounded: "{rounded.2xl}"
    padding: 16px 18px
  icon-well:
    backgroundColor: "{colors.surface-well}"
    textColor: "{colors.ink-tag}"
    rounded: "{rounded.well}"
    size: 30px
  option-chip:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 34px
  tool-summary:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.muted}"
    typography: "{typography.label-md}"
    rounded: "{rounded.lg}"
  snapshot:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.ink}"
    typography: "{typography.code-md}"
    rounded: "{rounded.md}"
  table-head:
    textColor: "{colors.muted}"
    typography: "{typography.label-table}"
    padding: 9px 12px
  table-cell:
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    padding: 11px 12px
  table-row-hover:
    backgroundColor: "{colors.surface-row-hover}"
  table-row-selected:
    backgroundColor: "{colors.surface-selected}"
  banner-ok:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success-text}"
    rounded: "{rounded.xl}"
    padding: 12px 16px
  banner-warn:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning-text}"
    rounded: "{rounded.xl}"
    padding: 12px 16px
  banner-info:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.xl}"
    padding: 12px 16px
  approval-bar:
    backgroundColor: "{colors.warning-surface}"
    textColor: "{colors.warning-text}"
    rounded: "{rounded.xl}"
  deliver-card:
    backgroundColor: "{colors.success-surface}"
    textColor: "{colors.success-text}"
    rounded: "{rounded.xl}"
  fail-card:
    backgroundColor: "{colors.error-surface}"
    textColor: "{colors.error}"
    rounded: "{rounded.2xl}"
  diff-add-line:
    backgroundColor: "{colors.diff-add}"
    textColor: "{colors.diff-add-text}"
    typography: "{typography.code-sm}"
  diff-del-line:
    backgroundColor: "{colors.diff-del}"
    textColor: "{colors.diff-del-text}"
    typography: "{typography.code-sm}"
  fresh-section:
    backgroundColor: "{colors.fresh}"
    textColor: "{colors.ink}"
  fresh-section-flash:
    backgroundColor: "{colors.fresh-flash}"
  fresh-tag:
    backgroundColor: "{colors.fresh-tag}"
    textColor: "{colors.fresh-text}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
  user-bubble:
    backgroundColor: "{colors.user-bubble}"
    textColor: "{colors.ink}"
    typography: "{typography.body-chat}"
    rounded: "{rounded.xl}"
  check-done:
    backgroundColor: "{colors.success}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    size: 18px
  check-warn:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning-text}"
    rounded: "{rounded.full}"
    size: 18px
  progress-track:
    backgroundColor: "{colors.control-groove}"
    rounded: "{rounded.xxs}"
    height: 6px
  progress-fill:
    backgroundColor: "{colors.success}"
  spinner:
    backgroundColor: "{colors.line-strong}"
    size: 16px
  chart-bar:
    backgroundColor: "{colors.muted}"
  chart-bar-secondary:
    backgroundColor: "{colors.faint}"
  icon-warning:
    textColor: "{colors.warning}"
  divider:
    backgroundColor: "{colors.line}"
    height: 1px
  divider-soft:
    backgroundColor: "{colors.line-soft}"
    height: 1px
  menu-item-disabled:
    textColor: "{colors.faint}"
  code-block:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.on-dark}"
    typography: "{typography.code-md}"
    rounded: "{rounded.lg}"
    padding: 14px 16px
  code-keyword:
    textColor: "{colors.code-keyword}"
  code-string:
    textColor: "{colors.code-string}"
  code-comment:
    textColor: "{colors.code-comment}"
  key-box:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.on-dark-strong}"
    typography: "{typography.code-md}"
    rounded: "{rounded.lg}"
  designer-head:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.on-dark-strong}"
  designer-head-hover:
    backgroundColor: "{colors.surface-dark-hover}"
    textColor: "{colors.on-primary}"
  toast:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.body-md}"
    rounded: "{rounded.full}"
  modal:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.3xl}"
    width: 520px
    padding: 26px 28px
  modal-title:
    textColor: "{colors.ink}"
    typography: "{typography.title-lg}"
  menu:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: 6px
  menu-item-hover:
    backgroundColor: "{colors.surface-selected}"
  drawer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    width: 440px
  command-palette:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.3xl}"
    width: 640px
  kbd:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    typography: "{typography.kbd}"
    rounded: "{rounded.xs}"
  empty-state-title:
    textColor: "{colors.ink}"
    typography: "{typography.title-md}"
  page-title:
    textColor: "{colors.ink}"
    typography: "{typography.headline-lg}"
  hero-title:
    textColor: "{colors.ink}"
    typography: "{typography.display-hero}"
  avatar-coral:
    backgroundColor: "{colors.avatar.coral}"
    rounded: "{rounded.full}"
    size: 32px
  avatar-lavender:
    backgroundColor: "{colors.avatar.lavender}"
  avatar-wheat:
    backgroundColor: "{colors.avatar.wheat}"
  avatar-sage:
    backgroundColor: "{colors.avatar.sage}"
  avatar-mist:
    backgroundColor: "{colors.avatar.mist}"
  avatar-pink:
    backgroundColor: "{colors.avatar.pink}"
  avatar-camel:
    backgroundColor: "{colors.avatar.camel}"
  avatar-sprout:
    backgroundColor: "{colors.avatar.sprout}"
  avatar-oat:
    backgroundColor: "{colors.avatar.oat}"
  avatar-mint:
    backgroundColor: "{colors.avatar.mint}"
  avatar-mustard:
    backgroundColor: "{colors.avatar.mustard}"
  avatar-default:
    backgroundColor: "{colors.avatar.default}"
  avatar-designer:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.on-primary}"
---

# Open Web Agents 设计规范

> **怎么用这份文件**：写界面代码、让 AI 生成页面时按它执行。开头 `---` 之间的参数是**正式取值**，正文解释什么时候用、为什么这样用；两者矛盾时以参数为准。
>
> **优先级**：原型（`docs/design/prototype/`）> 本文件 > 现有代码。原型是界面设计的源头，本文件从原型整理而来、随原型更新：改设计先改原型并确认，再同步本文件，最后改代码。本文件与原型对不上时以原型为准并修正本文件；代码与本文件对不上时改代码。
>
> **格式**：遵循 Google Stitch 的 [DESIGN.md 规范](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md)（alpha 版），写法参考 [awesome-design-md](https://github.com/VoltAgent/awesome-design-md)。章节标题保留规范要求的英文名，方便工具识别。
>
> **可视化预览**：`@docs/design/prototype/design-preview.html` 把色板、字号、圆角、阴影和全部组件排在一页上，改完规范打开看一眼。
>
> **代码对应**：`src/app/globals.css` 的 Tailwind 主题变量（如 `bg-background`、`text-muted-foreground`、`bg-user-bubble`），取值必须与本文件一致。

## Overview

**关键词：暖纸、安静、像一位可靠的同事在交付成果。**

这是一个让企业用户搭建、试用、发布、调用 AI 智能体的平台。用户既有业务人员（在市场里找智能体、和它对话），也有开发者（签 Key、接 API）。界面要让人觉得**专业、可信、不吵**：智能体在后台干活，界面负责把进度和成果清楚地交代出来。

- **暖纸画布**：整页是略带米黄的纸色（`{colors.canvas}` #F7F6F2），不是纯白也不是冷灰。内容放在白色卡片上，卡片之间靠细线和留白分隔，像在纸上放了几张白卡。
- **黑白为主，颜色只表达状态**：主按钮和品牌都是近黑（`{colors.primary}` #1C1C1C）。成体系的彩色只有成功绿、警示琥珀、错误红三种状态色。没有品牌蓝、没有信息蓝、没有渐变。
- **衬线标题 + 无衬线正文**：页面标题、智能体名字、统计数字用思源宋体，带一点书卷和编辑感；正文、按钮、表格用 Inter Tight + 苹方。
- **胶囊与大圆角**：按钮、标签、导航项、分段控件都是全圆角胶囊；卡片 16–18px 圆角。没有直角硬边。
- **克制的阴影**：平铺的东西不加阴影，只有浮起来的东西（悬停卡片、菜单、弹窗、抽屉）才有暖棕色的弥散阴影。
- **智能体有脸**：每个智能体一个圆形色块头像，带两只眼睛，在市场、对话、工作室处处一致，是产品最有辨识度的元素。
- **一个流程一页讲清**：构建页用「上线清单」逐项变绿表示进度；智能体设计器对草稿的改动以「刚更新」的暖黄高亮出现，用户逐节确认。

密度中等偏松：桌面以 1280px 为基准，正文 14px，组件内间距 8–14px，大分区之间 48px。

## Colors

颜色分六组：画布与表面、线、文字、三种状态、AI 刚更新、深色表面。另有一组智能体头像色。**写代码时用 token，不写色值。**

### 动作与画布

- **近黑 / Primary**（`{colors.primary}` #1C1C1C）：主按钮、toast、深色标签、发送按钮。一屏只有一个近黑主按钮。悬停变纯黑（`{colors.primary-hover}`）。
- **纸底 / Canvas**（`{colors.canvas}` #F7F6F2）：整页背景、顶栏背景、侧栏背景。
- **色带 / Band**（`{colors.band}` #EFEEE8）：首页整段色带分区。
- **卡片白 / Surface**（`{colors.surface}` #FFFFFF）：卡片、输入框、弹层、侧栏和列表的选中项。

### 表面层次（从浅到深）

| token | 色值 | 用在哪 |
| --- | --- | --- |
| `surface-subtle` | #FBFAF7 | 工具摘要、提问选项底、diff 头、存为用例的表单底 |
| `surface-row-hover` | #FAF9F6 | 表格行悬停、排队中消息的底 |
| `surface-muted` | #F6F5F1 | 快照、已完成的提问卡、移动端已处理审批 |
| `surface-selected` | #F4F2EC | 表格选中行、菜单项悬停、设计器入口卡底 |
| `surface-panel` | #F2F1EC | 构建页设计器栏、首页「正在工作」区、中性横幅、对话页提示条 |
| `surface-hover-strong` | #F2F0EA | 幽灵按钮悬停、关闭按钮悬停 |
| `surface-well` | #F1EFEA | 档案节图标底、用量轨道、等宽文本底、匿名头像底 |
| `surface-hover` | #EFEDE7 | 导航项、列表项、图标按钮悬停；普通标签底 |
| `control-groove` | #ECEAE3 | 分段控件、阶段条、进度条的底槽；文件预览底 |
| `nav-active` | #E9E7E0 | 顶栏空间导航选中 |
| `disabled` | #E3E0D8 | 禁用按钮底、阶段状态徽标底 |
| `face` | #D9D1C1 | 用户头像（字母头像）底，字用 `ink-secondary` |
| `focus-halo` | #ECE9E1 | 输入框聚焦时外圈 3px 光晕 |

### 线

| token | 色值 | 用在哪 |
| --- | --- | --- |
| `line` | #E6E3DB | 卡片边框、分栏线、输入框边框 |
| `line-soft` | #EFECE5 | 卡片内部分隔、列表行线 |
| `line-strong` | #D9D5CB | 开关关闭态轨道、思考块左线、加载圈底圈、设计器卡边 |
| `line-dashed` | #C9C4B8 | 虚线占位、等待中的勾选圈、链接下划线、柱状图次要柱 |
| `line-hover` | #BDB8AC | 卡片、选项、chip 悬停时加深的边框 |
| `control-border` | #B5B0A4 | 单选圆点未选中边框、「需后端」虚线小标 |
| `ring` | #9C978B | 输入框聚焦边框 |

### 文字

| token | 色值 | 对比度（白底） | 用在哪 |
| --- | --- | --- | --- |
| `ink` | #1B1B1A | 17:1 | 正文、标题 |
| `ink-secondary` | #3C3A35 | 11:1 | 列表项文字、中性横幅文字、用户头像字母 |
| `ink-tag` | #4D4A43 | 8.6:1 | 标签文字、卡片说明、图标按钮 |
| `muted` | #6B6860 | 5.4:1 | 说明、表单标签、时间、表头；也做主数据柱色 |
| `disabled-text` | #57544D | 5.9:1（禁用底上） | 禁用按钮文字 |
| `faint` | #8A867C | 3.6:1 | **只用于**禁用菜单项、图表次要系列、拖拽柄、深色按钮上的加载圈；不用于可读的正文 |

### 状态色（只表达状态）

| 状态 | 主色 | 浅底 | 浅底上的文字 | 浅表面 / 边 | 用途 |
| --- | --- | --- | --- | --- | --- |
| 成功 | `success` #3F7A57 | `success-soft` #E8EFE9 | `success-text` #2F6345 | `success-surface` #F3F7F3 / `success-line` #CFE0D3 | 已发布、评测通过、清单完成、成果已交付、一次性显示的 Key |
| 警示 | `warning` #B7791F | `warning-soft` #FBF1DE | `warning-text` #85570F | `warning-surface` #FFF9EC / `warning-line` #E7C78C | 草稿有修改、正在运行、待审批、待回答的提问、需注意 |
| 错误 | `error` #B4442F | `error-soft` #F8E7E2 | `error` #B4442F | `error-surface` #FCF3F0 / `error-line` #EBC5BB | 失败、删除、必填星号；危险按钮边用 `error-button-line` #E7C9C0 |

- 浅绿底上的文字必须用 `success-text`，不能用 `success`（对比度不足 4.5:1）。
- diff：新增行 `diff-add` #EDF4EE + `diff-add-text` #245437；删除行 `diff-del` #FAEDEA + `diff-del-text` #8F3423 加删除线。
- **没有信息蓝**。需要区分但不表达成败的地方（文件夹图标、接口方法标记、重命名标记），用 `muted` 文字或普通标签底；「运行中」用警示琥珀。中性横幅和提示条用 `surface-panel` + `ink-secondary`。

### AI 刚更新

智能体设计器刚改过的档案节：整块变 `fresh` #FFF6E3，进场时从 `fresh-flash` #FCE9B8 渐回；节标题旁挂「刚更新」标签（`fresh-tag` #FBE7BD 底、`fresh-text` #7A4F0C 字）。

### 对话

所有用户消息气泡都用 `user-bubble` #E2E9E3（偏灰的淡绿，不是品牌色）：构建页、对话页、首页示例、移动端一致。智能体消息不加气泡。

### 深色表面

代码块、Key 展示框、构建页设计器的深色头部：底 `surface-dark` #1F1E1C，字 `on-dark` #EAE6DC（Key、标题用 `on-dark-strong` #F2EFE7），深色上的悬停 `surface-dark-hover` #34322D，深色上的细边 `line-dark` #4A4842。代码高亮：关键字 `code-keyword` #E3B778、字符串 `code-string` #A9CFA4、注释 `code-comment` #A29D90。设计器自己的头像也是 `surface-dark` 配白眼睛。

### 智能体头像色

柔和的中高明度色块，是身份色，不表达状态（雾蓝 `avatar.mist` 也只作身份色，不受「没有蓝色」限制）：珊瑚 #F2B49B、薰衣草 #C8C2E8、麦色 #E7D2AA、鼠尾草 #CADBCF、雾蓝 #B9D0E8、粉 #F4B3C3、驼色 #E3C59D、嫩绿 #C9DDBD、燕麦 #DAD3C4、薄荷 #B8DCD6、芥黄 #F0D58C、默认 #E6E1D6。新智能体按 id 哈希选色和眼睛样式，用户可在「名称与头像」里改。

## Typography

### 字体

| 角色 | 字体 | 说明 |
| --- | --- | --- |
| 衬线 | 思源宋体 Noto Serif SC 700，字距 0.01em | 标题、智能体名、统计数字、版本号。只用 700 一个字重 |
| 无衬线 | 英文数字 Inter Tight，中文苹方（回落 system-ui） | 正文、按钮、表格、表单 |
| 等宽 | JetBrains Mono（回落 SF Mono / Menlo） | 代码、Key、diff、文件路径、快照、快捷键 |

三套字体都随仓库分发（`src/app/fonts/`，SIL OFL 1.1），构建和运行都不连外网。思源宋体按 Google Fonts 的方式切成 101 个分片（`noto-serif-sc.css` 按 unicode-range 声明），浏览器只下载页面上出现的字所在的分片；不要合并成单个大文件，也不要换成在线引用。原型 `owa.css` 引用的是同一批文件。

### 层级

| token | 字号 / 行高 | 字体 | 用在哪 |
| --- | --- | --- | --- |
| `display-hero` | 52 / 1.15 | 衬线 | 探索首页主标题（全站仅此一处） |
| `display-xl` | 40 / 1.2 | 衬线 | 市场详情页智能体名 |
| `display-login` | 38 / 1.3 | 衬线 | 登录页左侧主标语 |
| `display-lg` | 36 / 1.2 | 衬线 | 首页色带分区标题 |
| `headline-lg` | 30 / 1.2 | 衬线 | 管理、账户、开发者页 `h1` |
| `headline-md` | 28 / 1.25 | 衬线 | 登录卡标题、空会话标题、积分余额、详情页价格 |
| `headline-sm` | 26 / 1.2 | 衬线 | 构建页阶段标题、统计卡数字 |
| `title-xl` | 24 / 1.25 | 衬线 | 档案卡里的智能体名 |
| `title-lg` | 22 / 1.3 | 衬线 | 弹窗标题、导出文档标题 |
| `title-md` | 20 / 1.3 | 衬线 | 空状态标题 |
| `title-sm` | 19 / 1.2 | 衬线 | 构建页页头智能体名 |
| `title-card` | 18 / 1.3 | 衬线 | 市场卡片智能体名 |
| `body-lead` | 17 / 1.6 | 无衬线 | 首页副标题、首页大输入框 |
| `label-lg` | 16 / 1.5，600 | 无衬线 | 清单项标题、区块小标题 |
| `body-lg` | 15 / 1.55 | 无衬线 | 页面副标题、详情页说明、列表里加重的名称 |
| `label-brand` | 15，600 | 无衬线 | 顶栏品牌名、对话标题 |
| `body-chat` | 14.5 / 1.7 | 无衬线 | 对话消息正文、思考块 |
| **`body-md`** | **14 / 1.55** | 无衬线 | **默认**：按钮、输入框、表格、列表、说明 |
| `button` | 14，500 | 无衬线 | 按钮文字 |
| `label-md` | 13 / 1.45 | 无衬线 | 小按钮、表单标签、分段控件、chip、工具摘要 |
| `label-table` | 12.5，500 | 无衬线 | 表头 |
| `caption` | 12 / 1.45 | 无衬线 | 时间、标签、阶段徽标 |
| `code-md` | 14 / 1.65 | 等宽 | 代码块、Key、快照 |
| `code-sm` | 12.5 / 1.55 | 等宽 | diff |
| `kbd` | 11 | 等宽 | 快捷键提示（最小字号，仅此处） |

### 原则

- 字重只用 400 / 500 / 600 / 700。衬线固定 700；无衬线强调用 600，按钮 500。
- **成段的说明文字不小于 14px**；12px 只给时间、标签这类短元信息。
- 要强调时，先考虑换成衬线、加大一级，再考虑加粗。
- 移动端正文 16px / 1.5（`typography.mobile-body-md`），页头标题 17px / 600。

## Layout

### 骨架

- **桌面整页即应用**：最小宽 1280px，`100vh` 不整页滚动，各内容区自己滚动。
- **顶栏**：高 60px，左右 28px，纸底加下细线；左边品牌 + 空间导航（探索 / 对话 / 工作室），右边积分胶囊（高 34px）和用户头像（34px）。
- **各空间的分栏**：

| 空间 | 分栏 |
| --- | --- |
| 探索 | Hero 居中（上 44、下 40）→ 色带分区（`48px 80px`）→ 市场分区（`48px 80px 60px`）；市场卡片四列、间距 16px |
| 对话 | 会话列表 268px ｜ 主对话卡 ｜ 右侧工作区 372px |
| 构建页 | 智能体列表 232px ｜ 页头 64px（名称 + 阶段条居中）｜ 设计器栏 428px + 档案 / 阶段内容自适应，栏间与外边距 16px |
| 管理 / 账户 / 开发者 | 侧栏 220px ｜ 主区内边距 `28px 34px`，页标题与右侧操作底部对齐 |

### 间距

以 2 为最小步进：常用 4 · 6 · 8 · 10 · 12 · 14 · 16 · 18 · 20 · 22 · 24 · 28 · 34 · 44 · 48 · 56 · 80。组件内部 8–14，卡片内边距 14–20，分区之间 16–24，大分区 48。

- **元素之间的间隔（gap、外边距）一律用偶数。**
- **组件的外框尺寸落在规范值上**（按钮 40 / 32、输入框 38、标签 22、导航项 36、列表项约 40）。为了凑整，内边距可以用奇数：表格单元格上下 11px + 1px 底线 = 12px，列表项上下 9px + 一行字 ≈ 40px。先定外框，再倒推内边距，不要反过来。
- 图标与文字的光学对齐可以用 1–3px 的微调（如单选圆点下移 3px）。

### 留白与限宽

阅读型内容限宽：上线清单 720px，首页大输入框 780px，chips 820px，空状态上下留 56px。宁可留白，不要把一屏塞满。

## Elevation & Depth

层次主要靠**表面明暗 + 1px 细线**表达，阴影只给浮起来的东西。

| 层级 | 阴影 | 代码 token | 用于 |
| --- | --- | --- | --- |
| 0 平铺 | 无，靠细线 | — | 卡片、面板、表格、输入框 |
| 1 轻浮 | `0 1px 2px rgba(0,0,0,.06)` ~ `0 1px 3px rgba(0,0,0,.07)` | `shadow-xs` / `shadow-sm` | 分段控件选中项、列表选中项 |
| 2 悬停 | `0 10px 30px rgba(60,50,30,.08)` | `shadow-md` | 市场卡片悬停、斜杠命令菜单 |
| 3 浮层 | `0 14px 40px rgba(40,35,25,.14)` | `shadow-lg` | 账号菜单、下拉菜单 |
| 4 模态 | `0 20px 60px rgba(40,35,25,.18–.2)` | — | 弹窗、⌘K 面板 |
| 侧向 | `-20px 0 50px rgba(40,35,25,.08)` | — | 右侧抽屉 |

- 阴影一律暖棕（`rgba(40,35,25,…)` / `rgba(60,50,30,…)`），不用纯黑冷阴影。遮罩统一 `rgba(27,27,26,.28)`。
- 首页大输入框带一层很淡的 `0 8px 30px rgba(60,50,30,.05)`，是唯一的例外。
- 叠放顺序：抽屉 20 · 菜单 70 · 弹窗 80 · toast 90 · ⌘K 95。

## Shapes

形状语言是**柔和的胶囊**：能点的小东西都是全圆角，装内容的容器是大圆角，没有直角。

| token | 值 | 用在哪 |
| --- | --- | --- |
| `xxs` | 3px | 进度条、图表柱、拖拽柄、提示箭头等细小装饰 |
| `xs` | 5px | 快捷键提示、行内代码、接口方法标记、缩略图 |
| `sm` | 8px | 文件树行、工具栏、小图标底 |
| `well` | 9px | 档案节图标底 |
| `md` | 10px | 输入框、下拉、提问选项、菜单项 |
| `lg` | 12px | 列表块、代码块、侧栏项、工具摘要 |
| `xl` | 14px | 菜单、提问卡、横幅、构建页列表项、用户气泡 |
| `2xl` | 16px | 卡片、统计卡、对话输入区 |
| `3xl` | 18px | 大面板、市场卡片、弹窗、⌘K |
| `4xl` | 22px | 首页大输入框、登录大卡片、拖放上传框、移动端输入框与底部面板 |
| `full` | 9999px | 按钮、标签、导航项、分段控件、头像、toast |

- 用户气泡右下角收小：`14px 14px 4px 14px`（移动端 `18px 18px 6px 18px`），表示从右边发出。
- **胶囊一律用 `full`**，不写「高度的一半」这种值（比如 40px 高的按钮不写 20px）——改高度时不会忘了改圆角。
- 例外只有两个：用户气泡的小尾巴（见上）、原型里展示用的手机外框。
- 代码里的圆角类名与本表**名字和尺寸完全一致**（`rounded-sm` 就是 8px），不要写 `rounded-[Npx]`。
- **图标**：线性图标，24 栅格，描边 1.7，圆头圆角，默认 18px，颜色跟随文字。不用填充图标，不用 emoji 当图标。

## Motion & Micro-interaction

动效**快而克制**：反馈立刻出现，浮层进场减速落定，没有装饰性的循环动画——唯一的循环是「智能体运行中」的提示。

| token | 时长 / 曲线 | 用在哪 |
| --- | --- | --- |
| `state-change` | 200ms ease | 卡片悬停上浮、边框和底色变化 |
| `menu-enter` | 180ms ease-out | 菜单上移 6px 淡入 |
| `surface-enter` | 250ms 减速曲线 | 弹窗、⌘K、toast 上移 6px 淡入 |
| `drawer-enter` | 250ms ease-out | 抽屉从右侧 30px 滑入 |
| `message-enter` | 280ms 减速曲线 | 流式输出时每轮消息上移淡入 |
| `check-pop` | 350ms ease-out | 勾选完成：缩放 0.4 → 1.15 → 1 |
| `fresh-flash` | 1200ms ease-out | 「刚更新」从亮黄渐回暖黄 |
| `spinner` | 800ms linear 循环 | 加载圈 |
| `load-progress` | 1400ms 减速曲线走到 75%，补满 180ms，淡出 250ms | 顶部 2px 加载进度条：页面上有加载占位时出现 |
| `run-sweep` | 1800ms 循环 | 智能体运行中，主区顶部 1px 近黑扫描线 |

- **加载 = 占位 + 顶部进度条，数据到了直接出现**。工作页（控制台、工作室、对话、开发者、账户、管理）第一次打开不做内容块错峰、表格逐行、标题逐字这类浮现；只保留统计数字滚动和图表长出。展示页（探索首页、智能体详情、登录）的大标题逐字浮现、首页展示区块整块浮现一次。
- **页内刷新、重试不加动效**：占位保持原表头、原行数和行高，整块区域原地变灰、工具栏留着，页面不缩不弹；结果直接替换，不闪行、不滚数字、不重播标题，只弹「已刷新」。
- 同一页里换一个对象（如构建页左侧换智能体）时，已经显示的列表不重新加载、不画成占位，滚动位置不变，只有右侧内容加载。
- 时机和参数的完整表见 `docs/design/spec/motion.md`。
- 只动 `transform` 和 `opacity`，不动会引起重排的属性。
- 遵守 `prefers-reduced-motion`：关闭循环动画和进场位移，扫描线改成静止的半透明细线。

## Voice & Content Strategy

- **语气**：平实、具体、像同事交代工作。说清楚发生了什么、接下来会怎样，不用感叹号，不用营销腔（「强大」「一键搞定」），不卖萌。
- **说结果，不说操作**：「发布后，调用方改用 v6；可以用 version 锁定旧版本。」而不是「点击发布按钮即可发布」。
- **术语**（一个概念只用一个词）：

| 用这个 | 不用这个 | 说明 |
| --- | --- | --- |
| 智能体 | 机器人、Bot、助理 | 外部产品名里的「飞书机器人」照原样写 |
| 智能体设计器 / 设计器 | 搭建助手、AI 编辑 | 和用户对话、改草稿的那个助手 |
| 工作室 | 我的项目 | 我的智能体所在的空间 |
| 会话 / 对话 | 聊天 | 列表里的一条叫会话；页面和动作叫对话 |
| 草稿 / 发布版 / vN | 未保存版本、正式版 | 版本号写成 v5，不写 V5、版本5 |
| 评测、评测用例 | 测试、测试用例 | |
| 上架 / 下架 | 发布到市场 | 「发布」只指发布新版本 |
| 积分 | 点数、额度 | 价格写「约 2 积分/次」 |
| API Key / Key | 令牌、Token | 「吊销」Key，「撤销」授权或分享 |

- **按钮**：用说明结果的动词短语——「发布 v6」「存为评测用例」「应用到草稿」「先不改」「我已保存」。不用「确定」「OK」「提交」这类空泛词；取消就写「取消」。
- **危险操作**：确认框写清会删除什么、保留什么，例如「会停止运行中的任务、删除工作目录。计费记录保留。」按钮直接写动作（「删除」），不写「确定」。
- **空状态**：说明这里会出现什么 + 一个直接的下一步，例如「还没有智能体」配「新建智能体」。统一用「还没有…」，不用「暂无数据」。
- **出错**：说清哪里失败、原因、下一步，例如「上传返回 403：当前 ERP_TOKEN 没有共享盘写权限。可以在变量里换一个有写权限的值。」
- **桌面专属操作**在移动端给去处，例如「签发 Key、复制调用代码需要在桌面完成。打开桌面端的『会议纪要整理』详情，选择『API 接入』。」
- **数字、日期、单位**：
  - 时间：今天写「今天 14:32」或「14:32」，昨天写「昨天」，今年更早写「11-08」，跨年和表格里写「2026-11-08 14:32」；一分钟内写「刚刚」。
  - 大数：一万以上写「1.8 万次」，以下用千分位「4,210 次」。
  - 数字和中文单位之间留一个空格：「12 张发票」「36 积分」；版本号「v5」连写。
  - 全角中文标点；引用界面上的按钮或名称用「」。

## Components

组件的正式样式在开头 `components:` 参数里，可视化样例在 `@docs/design/prototype/design-preview.html`，真实页面里的用法见对应原型页。下面补充参数表达不了的规则。

### 按钮 → `@docs/design/prototype/design-preview.html#button-primary`

- 主按钮 `button-primary`：40px 高近黑胶囊，悬停纯黑；小号 `button-primary-sm` 32px。**一屏只有一个**。
- 幽灵 `button-ghost`：白底 + 1px `line` 边，次要操作都用它。
- 成功 `button-success`：只用于「已就绪、去下一步」的正向确认，比如评测通过后「去上线清单」、签发 Key 后「我已保存」。
- 危险 `button-danger`：白底红字 + `error-button-line` 边，**不用红色实底**。
- 禁用 `button-disabled`：`disabled` 底 + `disabled-text` 字，无边框。
- 图标胶囊 `button-icon` 30px；关闭 `button-close` 36px 圆；发送 `button-send` 40px 近黑圆（对话框里 34px）。
- 链接：墨色文字 + 下划线（偏移 3px，下划线色 `line-dashed`），不用蓝色链接。

### 输入 → `@docs/design/prototype/design-preview.html#text-input`

- 输入框 38px 高、10px 圆角、`line` 边；聚焦时边变 `ring`，外加 3px `focus-halo` 光晕。下拉选择框同输入框（38px 高，小号 32px）。多行文本同样式、行高 1.6、可纵向拉伸。
- 表单项：标签在上（13px `muted`），间距 6px，项间距 14px；必填用红色星号。
- 单选：16px 圆点，未选 1.5px `control-border` 边，选中为 5px `ink` 粗边。
- 首页大输入框 `ask-box`：780px 宽、22px 圆角、17px 字；对话输入区 `composer`：16px 圆角，右下近黑圆形发送钮。

### 标签、徽标与分段 → `@docs/design/prototype/design-preview.html#tag`

- 标签 22px 高胶囊、12px 字；`tag-ok` / `tag-warn` / `tag-bad` 用状态浅底 + 浅底文字色；`tag-dark` 近黑；描边款为透明底 + `line` 边 + `muted` 字。
- 分段控件：`control-groove` 槽 + 3px 内边距；选中项白底、墨色 600、轻浮阴影。构建页阶段条是放大版（40px），每项可带状态徽标。
- 下划线页签：38px 高，选中为墨色 600 + 2px 墨色下边线。

### 卡片与面板 → `@docs/design/prototype/design-preview.html#card`

- 通用卡片 16px 圆角、`line` 边、无阴影；大面板 18px。
- 市场卡片：18px 圆角、20px 内边距，悬停上浮 2px + 第 2 层阴影；名称 18px 衬线，说明 14px `ink-tag`，下方价格 / 版本标签。
- 统计卡：数字用 26px 衬线。
- 交付卡 `deliver-card`、失败卡 `fail-card`、审批条 `approval-bar` 用对应状态的浅表面 + 状态边。

### 列表、导航与表格 → `@docs/design/prototype/design-preview.html#list-item-active`

- **选中 = 白底 + 1px 细边**（可带极轻阴影），不用色块填充；悬停 `surface-hover`。
- 顶栏空间导航：36px 胶囊，选中 `nav-active` 底 + 墨色 600。侧栏 220px，项高 40px，分组标题 12px `muted`。
- 表格：表头 12.5px / 500 `muted`，下边 `line`；单元格下边 `line-soft`；可点行悬停 `surface-row-hover`，选中 `surface-selected`。

### 状态反馈 → `@docs/design/prototype/design-preview.html#banner-ok`

- 勾选圈 18px（上线清单 28px）：完成为绿底白勾 + `check-pop`；等待为 1.5px `line-dashed` 空心圈；警示为琥珀浅底 + `warning-line` 边。
- 横幅：14px 圆角，`banner-ok` / `banner-warn` / `banner-info`（中性浅底，不是蓝色）。
- 进度条 6px，`control-groove` 槽 + `success` 填充。加载圈 16px，`line-strong` 底圈 + 墨色转动段。
- 空状态：居中，上下 56px，20px 衬线标题 + `muted` 说明 + 一个下一步按钮。
- toast：底部居中近黑胶囊，14px 白字。

### 浮层 → `@docs/design/prototype/design-preview.html#modal`

弹窗默认 520px，按内容在 440–720px 之间取（表单窄、表格和对比宽），18px 圆角，内边距 `26px 28px`，底部按钮右对齐、间距 10px；菜单 14px 圆角、项高 38px；抽屉从右侧滑入，默认 440px，详情多的加宽到 460–560px；⌘K 面板（同 PawMaaS）640px、最高 72% 屏高、距顶 120px、实底，遮罩只压暗不模糊；输入行 52px 高 15px 字，左边放大镜、右边 `Esc` 键帽；条目最少 40px 高，带图标，右侧灰字写所属空间，选中项浅橙底、图标变主色、右侧出现回车符，鼠标移到哪选中就跟到哪；输入时命中的字标主色；底部一行键盘提示「↑ ↓ 选择 · ↵ 打开」。

### 对话与构建专用 → `@docs/design/prototype/design-preview.html#user-bubble`

- 用户消息：右对齐 `user-bubble` 气泡，最大宽 84%。智能体消息：左侧头像 + 12px 发送者名 + 正文，不加气泡。
- 提问卡：白底细边 14px 圆角；选项 34px 高、10px 圆角，选中为墨色描边；待回答时外加 3px `warning-soft` 光晕。
- diff：等宽 12.5px，新增 / 删除行见颜色一节；底部「应用到草稿 / 先不改」。
- 档案节：标题行最小 52px，左侧 30px 图标底，节名固定宽 96px，摘要单行省略；空节图标为虚线框；刚更新的节见「AI 刚更新」。
- 上线清单：最大宽 720px，28px 勾选圈 + 16px / 600 标题 + 14px 说明，完成后标题变 `success-text`。
- 设计器栏头部为深色（`designer-head`），按钮悬停 `surface-dark-hover`。

### 智能体头像 → `@docs/design/prototype/design-preview.html#avatar`

圆形，默认 32px，按场景在 24–64px 之间取（消息旁 24–30、列表 32–36、卡片与页头 40–48、详情 64）。结构：色块圆 + 左上 16% 白色高光 + 8% 黑色内描边 + 一对眼睛。五种眼睛：`pill` 胶囊眼带高光、`round` 白底圆眼、`side` 竖椭圆眼、`dot` 小圆点眼、`white` 白色胶囊眼（只配深色底）。多个头像叠放时带 3px 纸色描边并左移 10px。实现在 `owa.js` 的 `av()`。

## Do's and Don'ts

**Do**
- 颜色、字号、圆角从开头参数里取；代码用 token（`bg-background`、`text-muted-foreground`、`bg-success-soft text-success-text`、`bg-user-bubble`…），不写色值。
- 标题、智能体名、统计数字用衬线；其他用无衬线。
- 选中用「白底 + 细边」，悬停用 `surface-hover`。
- 状态用「浅底 + 深字」的标签或横幅，并配文字，不只靠颜色。
- 出现智能体的地方都带它的头像，同一个智能体颜色和眼睛处处一致。
- 危险操作用白底红字按钮 + 确认框，写清后果。
- 文字和背景对比度不低于 4.5:1（`faint` 只用于禁用和装饰）。
- 原型里还没有后端支持的功能用琥珀虚线小标（`need-backend` / `gap`），它不属于产品界面。

**Don't**
- 不加品牌蓝、信息蓝、紫色、渐变、霓虹、玻璃拟态；不用纯白整页背景、不用冷灰。
- 不新增表面色：现有的表面层次够用，要「再深一点」就往上表里找。
- 不用彩色实底主按钮（成功绿只用于「已就绪、去下一步」）；不用红色实底按钮。
- 不给平铺卡片加阴影，不用黑色硬阴影。
- 不用直角或 4px 小圆角的按钮。
- 不把成段说明写成 12px；无衬线正文不超过 600 字重。
- 不用蓝色下划线链接、不用 emoji 当图标、不混用填充图标。
- 不写「确定」「OK」「暂无数据」「机器人」。

## Responsive Behavior

- **断点**：768px。≥768 为桌面布局（按 1280 设计）；<768 为移动布局。
- **移动端**（原型 `@docs/design/prototype/mobile.html`，375×812 画布）：
  - 正文 16px / 1.5；可点控件最小 44px 高，底部标签栏按钮 48px。
  - 顶栏的空间导航和左侧栏收进左侧抽屉；底部 78px 白底标签栏：探索 / 对话 / 工作室 / 我的。
  - 页头最小 52px，标题 17px / 600；内容左右 18px。
  - 用户气泡圆角 `18px 18px 6px 18px`、最大宽 86%；toast 距底 96px（在标签栏上方）。
  - 列表项左滑出操作：重命名用 `muted` 底、归档用 `warning-text` 底，白字。
  - 签发 Key、复制调用代码、在线试调、逐行对比 / 回滚只在桌面完成，移动端给出说明和去处。
- 多栏布局在窄屏改成单栏 + 抽屉，不做缩小版的多栏。

## Iteration Guide

**改设计的流程**
1. 先在原型（`docs/design/prototype/`）里改，浏览器打开确认。
2. 同步本文件：开头参数 + 对应章节；新颜色先想想能不能用现有 token。
3. 同步 `src/app/globals.css`（代码 token）和预览页 `design-preview.html`。
4. 跑检查（见下），再改 `src/` 代码。

**检查命令**
- 格式与对比度：`npx -y -p @google/design.md designmd lint DESIGN.md`（Google 官方检查工具）。
- 原型是否都在规范里：`node scripts/check-design-tokens.mjs`——原型里出现的每个颜色、字号都必须能在本文件找到。

**让 AI 生成界面时**
- 一次只改一个组件，引用它的参数名（如 `{components.market-card}`）。
- 组件的变体（`-hover`、`-active`、`-sm`）是单独的参数项。
- 处处引用 token，不写色值；拿不准强调方式时，先换衬线、加大一级，再考虑加粗。

**提示词模板**

> 按项目根目录 DESIGN.md 实现：暖纸底 `#F7F6F2`，白卡片 1px `#E6E3DB` 边、16px 圆角、无阴影；标题用思源宋体 700，正文 14px Inter Tight + 苹方；主按钮 40px 高近黑 `#1C1C1C` 胶囊，次要按钮白底细边；状态用浅底深字标签（成功 `#E8EFE9`/`#2F6345`，警示 `#FBF1DE`/`#85570F`，错误 `#F8E7E2`/`#B4442F`）；选中项白底细边、悬停 `#EFEDE7`；只有浮层有暖棕弥散阴影；文案平实，按钮写结果。

## Known Gaps

- **深色模式**：没有设计，也不在计划内。
- **悬停和按下状态**只覆盖了按钮、导航、列表、表格、菜单；其他组件的悬停按「边框加深到 `line-hover`」或「底色到 `surface-hover`」处理。
- **边框色不在组件参数里**：官方格式的组件参数还不支持边框色，所以 `line-hover`、`line-dashed`、`control-border`、`ring`、`focus-halo`、`line-dark` 和各状态的 `-line` 色只在正文和颜色表里说明，官方检查工具会把它们标成「没有被组件引用」（10 条），这是预期内的提示。
- **动效参数**：`motion` 是规范里有的段落，但官方检查工具 0.4.0 还不认识，会提示一条「不是可识别的字段」；工具更新后这条提示会消失。
- **代码已对照本规范的部分**：颜色、字号、圆角、文案（`pnpm design:check` 会拦截写死的色值、规范外的字号和圆角、「暂无」「确定」按钮「机器人」）；弹窗、下拉选择、⌘K 面板、标签等基础组件尺寸已核对。**间距**只按规则（间隔用偶数、外框落在规范尺寸上）收敛了零星几处，没有工具自动检查。
- **真实产品里目测过的页面**：登录、探索、对话、工作室、API Key、用量分析、⌘K 面板、新建智能体弹窗（普通账号）。**平台管理**几页需要管理员账号，没有在真实产品里看过。
- **Windows 上的显示效果**没有实际核实过（字体已随仓库分发，理论上一致）。
- **图表**只定义了柱色（主系列 `muted`、次要 `faint`），没有完整的图表规范。
- **原型里的「原型目录」「新增功能标注」浮标**和移动端展示板是原型工具，不属于产品界面。
