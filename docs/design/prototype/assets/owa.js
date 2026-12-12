"use strict";
/*
 * Open Web Agents 原型 / 共用脚本（所有页面先引用 owa.css 与本文件）
 * 提供：$/$$/esc/later、图标 ic()、智能体头像 av()、演示数据、顶栏 topnav()、
 *       账号菜单、⌘K 跳转面板、toast / modal / drawer、侧栏 sideNav()、跨页演示状态 OWA.st
 * 页面写法：
 *   OWA.mount({ nav: "studio", body: "<div>…</div>" })   // 渲染顶栏＋页面主体
 *   OWA.on("动作名", (el, ev) => {...})                  // 处理 data-a="动作名" 的点击
 */
/* ---------- 主题：跟随系统 / 浅色 / 深色（localStorage owa.theme），最先执行，避免闪一下浅色 ---------- */
const THEME = {
  get pref() { return localStorage.getItem("owa.theme") || "system"; },
  get dark() { return document.documentElement.dataset.theme === "dark"; },
  apply() {
    const p = this.pref;
    const dark = p === "dark" || (p === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  },
  /** 切换：从点击处以圆形扩散到整页（浏览器不支持页面转场时直接切换） */
  set(pref, from) {
    const go = () => { localStorage.setItem("owa.theme", pref); this.apply(); document.dispatchEvent(new Event("owa-theme")); };
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
    const r = from?.getBoundingClientRect(), x = r ? r.left + r.width / 2 : innerWidth - 60, y = r ? r.top + r.height / 2 : 30;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.documentElement.classList.add("owa-theming");
    const vt = document.startViewTransition(go);
    vt.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] }, { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)", pseudoElement: "::view-transition-new(root)" }));
    vt.finished.finally(() => document.documentElement.classList.remove("owa-theming"));
  },
  toggle(from) { this.set(this.dark ? "light" : "dark", from); },
};
THEME.apply();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => THEME.apply());

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const later = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 图标（线性 24 栅格） ---------- */
const P = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  enter: '<path d="M9 10l-5 5 5 5"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
  clip: '<path d="M20 11.5l-8.3 8.3a5 5 0 0 1-7-7l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L15 7.2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19c1-3.5 3.6-5 6.5-5s5.5 1.5 6.5 5"/><circle cx="17" cy="9" r="2.6"/><path d="M17 14c2.3 0 4 1.2 4.7 4"/>',
  text: '<path d="M5 6h14M5 11h14M5 16h9"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  brace: '<path d="M8 4c-2 0-3 1-3 3v2c0 1.5-1 3-2 3 1 0 2 1.5 2 3v2c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2c0 1.5 1 3 2 3-1 0-2 1.5-2 3v2c0 2-1 3-3 3"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  hook: '<path d="M8 4v8a4 4 0 0 0 8 0M16 12l2-2M16 12l-2-2"/><circle cx="8" cy="4" r="1.5"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>',
  folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  home: '<path d="M4 11l8-7 8 7v9H4z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.5M4 12h.5M4 18h.5"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M9.5 9.5h4a1.8 1.8 0 0 1 0 3.5h-3a1.8 1.8 0 0 0 0 3.5h4M12 7.5v1.8M12 16.5v-1.8"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  logout: '<path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M10 16l-4-4 4-4M6 12h10"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  pulse: '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
  store: '<path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  audit: '<path d="M9 4h6M8 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-2"/><path d="M9 12l2 2 4-4"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11h14V8M10 12h4"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-6 3-11 7"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  filter: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  terminal: '<path d="M5 8l4 4-4 4M12 17h7"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 8"/>',
  rewind: '<path d="M11 18l-7-6 7-6zM20 18l-7-6 7-6z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
};
/** 差异标注：gap("A3") → 与 gaps.md 编号对应的小标，默认隐藏，打开「差异标注」开关后显示 */
const gap = (id, text = "") => `<span class="gap" title="见 gaps.md ${id}">${id}${text ? " " + text : ""}</span>`;
/** 第二轮补画标注：代码里已经有、原型这次补画的效果或小功能（同一个「新增功能标注」开关显示，点线框和 gaps.md 的新功能区分） */
const codeHas = (text = "") => `<span class="gap had" title="代码已有，原型补画">代码已有${text ? " " + text : ""}</span>`;
const ic = (n, s = 18, w = 1.7) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ""}</svg>`;

/* ---------- 智能体身份：色块＋两只眼睛（市场、会话、工作室处处一致） ---------- */
const AV = {
  "expense-reviewer": { c: "#F2B49B", e: "pill" },
  builder: { c: "#1F1E1C", e: "white" },
  default: { c: "#E6E1D6", e: "dot" },
  meeting: { c: "#C8C2E8", e: "round" },
  rival: { c: "#E7D2AA", e: "side" },
  review: { c: "#CADBCF", e: "pill" },
  sql: { c: "#B9D0E8", e: "dot" },
  xhs: { c: "#F4B3C3", e: "round" },
  contract: { c: "#E3C59D", e: "dot" },
  kb: { c: "#C9DDBD", e: "side" },
  weekly: { c: "#DAD3C4", e: "round" },
  currency: { c: "#B8DCD6", e: "dot" },
  travel: { c: "#F0D58C", e: "pill" },
};
function av(k, s = 32) {
  const a = AV[k] || { c: "#E6E1D6", e: "dot" };
  let eyes = "";
  if (a.e === "pill") eyes = '<rect x="13.2" y="13.5" width="4.6" height="10" rx="2.3" fill="#1B1B1A"/><rect x="22.2" y="13.5" width="4.6" height="10" rx="2.3" fill="#1B1B1A"/><circle cx="15" cy="16" r="1" fill="#fff"/><circle cx="24" cy="16" r="1" fill="#fff"/>';
  else if (a.e === "white") eyes = '<rect x="13.2" y="13.5" width="4.4" height="10" rx="2.2" fill="#fff"/><rect x="22.4" y="13.5" width="4.4" height="10" rx="2.2" fill="#fff"/>';
  else if (a.e === "round") eyes = '<circle cx="15" cy="18" r="4.4" fill="#fff"/><circle cx="25" cy="18" r="4.4" fill="#fff"/><circle cx="16" cy="18.6" r="2.2" fill="#1B1B1A"/><circle cx="26" cy="18.6" r="2.2" fill="#1B1B1A"/>';
  else if (a.e === "side") eyes = '<ellipse cx="16" cy="19" rx="2" ry="3.4" fill="#1B1B1A"/><ellipse cx="24" cy="19" rx="2" ry="3.4" fill="#1B1B1A"/><circle cx="16.6" cy="17.6" r=".8" fill="#fff"/><circle cx="24.6" cy="17.6" r=".8" fill="#fff"/>';
  else eyes = '<circle cx="15.5" cy="19" r="2.1" fill="#1B1B1A"/><circle cx="24.5" cy="19" r="2.1" fill="#1B1B1A"/>';
  return `<svg class="av" width="${s}" height="${s}" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19.5" fill="${a.c}"/><circle cx="14" cy="11" r="9" fill="#fff" opacity=".16"/><circle cx="20" cy="20" r="19" fill="none" stroke="rgba(0,0,0,.08)"/>${eyes}</svg>`;
}

/* ---------- 演示数据（全站共用，三处出现必须一致） ---------- */
const MARKET = [
  { k: "meeting", id: "meeting-notes", n: "会议纪要整理", cat: "办公运营", by: "星河数据 周岚", v: 5, price: "约 2 积分/次", uses: "1.8 万次", d: "上传录音或速记，十分钟内整理出决议、待办和负责人。", starters: ["整理今天的周会录音", "只列出待办和负责人", "按项目拆分纪要"] },
  { k: "rival", id: "rival-weekly", n: "竞品周报", cat: "研究分析", by: "市场部 陈一帆", v: 3, price: "约 6 积分/次", uses: "4,210 次", d: "每周抓取 6 家竞品的官网、公众号与招聘动态，汇总成周报。", starters: ["这周竞品有什么新动作", "对比三家的定价变化"] },
  { k: "review", id: "code-reviewer", n: "代码审查员", cat: "开发工具", by: "平台组 许牧", v: 7, price: "约 4 积分/次", uses: "2.6 万次", d: "读 diff 找正确性问题，按严重程度排序，给出可直接应用的修改。", starters: ["审一下这个 PR", "只看并发相关的问题"] },
  { k: "sql", id: "sql-helper", n: "SQL 助手", cat: "开发工具", by: "数据组 何晴", v: 4, price: "约 1 积分/次", uses: "3.1 万次", d: "用中文描述要查什么，生成可读的 SQL，并解释每个连接条件。", starters: ["上月各部门报销总额", "找出重复提交的发票"] },
  { k: "xhs", id: "xhs-copy", n: "小红书文案", cat: "内容创作", by: "品牌部 宋迪", v: 2, price: "约 2 积分/次", uses: "9,860 次", d: "按产品卖点写三版笔记，附标题、标签和配图建议。", starters: ["给新上线的耳机写一篇", "语气更口语一点"] },
  { k: "contract", id: "contract-diff", n: "合同条款比对", cat: "办公运营", by: "法务部 罗婧", v: 3, price: "约 8 积分/次", uses: "2,340 次", d: "比对两版合同的条款差异，标出对我方不利的修改。", starters: ["比对这两份采购合同", "只看付款与违约条款"] },
  { k: "kb", id: "support-kb", n: "客服知识问答", cat: "通用助手", by: "客服中心 唐悦", v: 6, price: "约 1 积分/次", uses: "6.4 万次", d: "基于产品手册回答客户问题，答不上来时转人工并留下工单。", starters: ["退货运费谁出", "发票怎么开"] },
  { k: "weekly", id: "weekly-report", n: "周报生成器", cat: "通用助手", by: "星河数据 周岚", v: 4, price: "约 2 积分/次", uses: "2.2 万次", d: "从日程、提交记录和聊天里汇总本周进展，生成可直接发出的周报。", starters: ["生成我这周的周报", "加上下周计划"] },
];
const CATS = ["全部", "通用助手", "研究分析", "内容创作", "开发工具", "办公运营"];

/* 工作室：「我的智能体」（含分享给我的） */
const MY_AGENTS = [
  { k: "expense-reviewer", id: "expense-reviewer", n: "报销审核助手", own: "mine", st: "v3，草稿有 4 处修改", tone: "warn", d: "读取发票和报销单，按公司制度做初审，超额提醒审批", runs7: 214, upd: "今天 14:32", contract: true },
  { k: "meeting", id: "meeting-notes", n: "会议纪要整理", own: "mine", st: "已发布 v5", tone: "ok", d: "上传录音或速记，整理出决议、待办和负责人", runs7: 1288, upd: "11-08", market: true },
  { k: "weekly", id: "weekly-report", n: "周报生成器", own: "mine", st: "已发布 v4", tone: "ok", d: "汇总本周进展，生成可直接发出的周报", runs7: 402, upd: "11-02", market: true },
  { k: "rival", id: "rival-weekly-draft", n: "竞品周报（新版）", own: "mine", st: "草稿，未发布", tone: "", d: "加入招聘动态与价格追踪", runs7: 6, upd: "昨天" },
  { k: "contract", id: "contract-diff", n: "合同条款比对", own: "shared-read", st: "分享给我，只读", tone: "", d: "比对两版合同的条款差异", runs7: 0, upd: "10-20", by: "法务部 罗婧" },
  { k: "currency", id: "fx-helper", n: "汇率换算", own: "shared-write", st: "分享给我，可编辑", tone: "", d: "按开票日查询汇率并换算", runs7: 31, upd: "10-30", by: "财务部 钱晓" },
  { k: "default", id: "default", n: "通用助手", own: "builtin", st: "内置，已发布", tone: "ok", d: "平台内置的通用对话智能体", runs7: 96, upd: "—" },
];

/* 对话：会话 */
const SESSIONS = [
  { id: "s1", k: "expense-reviewer", t: "这批 11 月差旅报销能过吗？", at: "14:20", turns: 6, run: true, g: "今天" },
  { id: "s2", k: "meeting", t: "整理周三项目例会", at: "11:05", turns: 3, g: "今天" },
  { id: "s3", k: "sql", t: "上月各部门报销总额", at: "昨天", turns: 4, g: "昨天" },
  { id: "s4", k: "expense-reviewer", t: "外币发票怎么换算", at: "昨天", turns: 2, g: "昨天" },
  { id: "s5", k: "contract", t: "比对两版采购合同", at: "11-07", turns: 5, g: "更早" },
  { id: "s6", k: "weekly", t: "第 45 周周报", at: "11-07", turns: 2, g: "更早" },
  { id: "s7", k: "kb", t: "退货运费谁出", at: "11-03", turns: 1, g: "更早", archived: true },
  { id: "s8", k: "expense-reviewer", t: "10 月差旅报销初审", at: "10-31", turns: 4, g: "更早", archived: true },
];

const USER = { name: "林舟", email: "linzhou@xinghe.example", role: "普通账号", face: "舟", credits: "12,480", frozen: "120", month: "1,862" };
const ADMIN = { name: "周岚", email: "zhoulan@xinghe.example", role: "管理员", face: "岚", credits: "8,200", frozen: "0", month: "3,410" };

/* ---------- 跨页演示状态（localStorage） ---------- */
const OWA = {
  handlers: {},
  /** 待确认的充值订单数（与 admin-packages.html 里「待人工处理」的两单一致） */
  adminPending: 2,
  on(name, fn) { this.handlers[name] = fn; },
  get admin() { return localStorage.getItem("owa.proto.role") === "admin" || /admin-/.test(location.pathname); },
  me() { return this.admin ? ADMIN : USER; },
  st: {
    _k: "owa.proto.state",
    _d: { evalPass: false, version: 3, changes: 4, keyIssued: false },
    all() { try { return { ...this._d, ...JSON.parse(localStorage.getItem(this._k) || "{}") }; } catch { return { ...this._d }; } },
    get(k) { return this.all()[k]; },
    set(k, v) { const a = this.all(); a[k] = v; localStorage.setItem(this._k, JSON.stringify(a)); },
    reset() { localStorage.removeItem(this._k); },
  },
};

/* ---------- 页面目录（顶栏、⌘K、原型目录共用） ---------- */
const PAGES = [
  // [分组, 名称, 文件, 关键词, 仅管理员]
  ["探索", "探索首页", "explore.html", "市场 发现 首页"],
  ["探索", "智能体详情 / 会议纪要整理", "market-detail.html", "详情 市场"],
  ["对话", "对话", "chat.html", "会话 工作台"],
  ["工作室", "我的智能体", "studio.html", "工作室 新建"],
  ["工作室", "报销审核助手 / 编排", "build.html#orch", "构建 配置 提示词"],
  ["工作室", "报销审核助手 / 评测", "build.html#eval", "评测 用例"],
  ["工作室", "报销审核助手 / 发布", "build.html#pub", "发布 上线清单 版本"],
  ["工作室", "报销审核助手 / 接入", "build.html#acc", "接入 调用 Key"],
  ["工作室", "报销审核助手 / 运行", "build.html#run", "运行记录 分析"],
  ["开发者", "API Key 与签名密钥", "dev-keys.html", "key 密钥 webhook 签名"],
  ["开发者", "运行记录", "dev-runs.html", "运行 记录"],
  ["账户", "积分与套餐", "account-billing.html", "积分 余额 充值 订单 流水 消耗"],
  ["账户", "用量分析", "account-usage.html", "用量 token"],
  ["账户", "模型价格", "account-prices.html", "价格 模型 算力"],
  ["账户", "账号安全", "account-security.html", "密码"],
  ["账户", "操作日志", "account-audit.html", "审计 日志"],
  ["平台管理", "账号", "admin-accounts.html", "账号 用户", true],
  ["平台管理", "模型与提供者", "admin-models.html", "模型 提供者 路由 别名", true],
  ["平台管理", "市场上架", "admin-market.html", "上架 下架", true],
  ["平台管理", "套餐与订单", "admin-packages.html", "套餐 订单", true],
  ["平台管理", "计费", "admin-billing.html", "计费 对账 发放 积分", true],
  ["平台管理", "平台运行与用量", "admin-ops.html", "运行 用量 审计", true],
];

/* ---------- 顶栏 ---------- */
const NAV = [
  ["explore", "探索", "explore.html"],
  ["chat", "对话", "chat.html"],
  ["studio", "工作室", "studio.html"],
  ["dev", "开发者", "dev-keys.html"],
  ["account", "账户", "account-billing.html"],
];
/** 导航上的待办数量角标（代码 use-admin-pending.tsx）：管理员视角下待确认的充值订单数，0 时不显示；页面处理完订单后改 OWA.adminPending 再重画 */
function pendBadge() {
  const n = OWA.admin ? OWA.adminPending : 0;
  if (!n) return "";
  const t = `${n} 个充值订单待确认`;
  return `<span class="owa-pend" title="${t}" aria-label="${t}">${n > 99 ? "99+" : n}</span>`;
}
function brand() {
  return `<a class="brand navlink" href="explore.html" aria-label="Open Web Agents">Open Web <span class="wm-a">Agents</span></a>`;
}
function topnav(active) {
  const me = OWA.me();
  const items = OWA.admin ? [...NAV, ["admin", "管理", "admin-accounts.html"]] : NAV;
  return `<nav class="topnav">
    ${brand()}
    <div class="navs">${items.map(([k, n, h]) => `<a href="${h}" class="${k === active ? "on" : ""}" ${k === active ? 'aria-current="page"' : ""}>${n}${k === "admin" ? pendBadge() : ""}</a>`).join("")}${OWA.admin && OWA.adminPending ? codeHas("待办角标") : ""}</div>
    <div class="nav-r">
      <button class="owa-theme-btn" data-a="owa-theme" aria-label="切换深浅色" title="切换深浅色（账号菜单里可选跟随系统）"><span class="sun">${ic("sun", 18)}</span><span class="moon">${ic("moon", 17)}</span></button>
      <button class="credit" data-a="owa-palette" title="搜索页面、智能体与会话">${ic("search", 16)}<span class="muted">搜索</span><span class="kbd">⌘K</span></button>
      <a class="credit navlink" href="account-billing.html" title="积分与套餐">${ic("coin", 16)}<b>${me.credits}</b><span class="muted">积分</span></a>
      <button class="me" data-a="owa-me" aria-label="账号菜单"><span>${me.name}</span><span class="face">${me.face}</span></button>
    </div>
  </nav>`;
}
function meMenu(btn, byKey = false) {
  closeMenus();
  const me = OWA.me();
  const r = btn.getBoundingClientRect();
  const m = document.createElement("div");
  m.className = "menu owa-me-menu";
  m.style.cssText = `top:${r.bottom + 8}px;right:${innerWidth - r.right}px;position:fixed`;
  m.innerHTML = `<div class="mh2"><div style="font-weight:600">${me.name}</div><div class="muted small">${me.email}</div><span class="tag ${OWA.admin ? "dark" : ""}" style="margin-top:6px">${me.role}</span></div>
    <a href="account-billing.html">${ic("coin", 16)}积分与套餐<span class="muted small" style="margin-left:auto">${me.credits}</span></a>
    <a href="account-security.html">${ic("lock", 16)}账号安全</a>
    <a href="account-audit.html">${ic("audit", 16)}操作日志</a>
    ${OWA.admin ? `<a href="admin-accounts.html">${ic("shield", 16)}平台管理</a>` : ""}
    <div class="owa-theme-row"><span>外观</span><div class="seg">${[["system", "跟随系统"], ["light", "浅色"], ["dark", "深色"]].map(([v, n]) => `<button data-a="owa-theme-set" data-v="${v}" class="${THEME.pref === v ? "on" : ""}">${n}</button>`).join("")}</div></div>
    <hr><button data-a="owa-role">${ic("users", 16)}原型：切换为${OWA.admin ? "普通账号" : "管理员"}视角</button>
    <a href="login.html">${ic("logout", 16)}登出</a>`;
  m.setAttribute("role", "menu");
  menuItems(m).forEach((x) => { x.setAttribute("role", "menuitem"); x.tabIndex = -1; });
  menuTrigger = btn;
  document.body.appendChild(m);
  /* 键盘打开（回车、空格）时焦点落在第一项；鼠标打开时不选中任何项，按 ↓ 再从第一项开始（radix DropdownMenu 同款） */
  if (byKey) menuItems(m)[0]?.focus();
}
/* 菜单项 = 菜单里直接的链接和按钮（外观那一行的分段按钮不算，方向键跳过它） */
const menuItems = (m) => $$(":scope > a, :scope > button", m);
let menuTrigger = null;
function closeMenus(refocus = false) {
  const had = $$(".menu");
  had.forEach((x) => x.remove());
  if (refocus && had.length && menuTrigger?.isConnected) menuTrigger.focus();
}
/** 账号菜单开着时：↑ ↓ 在菜单项之间移动（到头停住），Home / End 跳到首尾，Tab 关掉菜单（页面自己的菜单不接管方向键） */
function menuKey(e) {
  const m = $(".menu.owa-me-menu");
  if (!m) return false;
  const its = menuItems(m), i = its.indexOf(document.activeElement);
  let j = null;
  if (e.key === "ArrowDown") j = i < 0 ? 0 : Math.min(i + 1, its.length - 1);
  else if (e.key === "ArrowUp") j = i < 0 ? its.length - 1 : Math.max(i - 1, 0);
  else if (e.key === "Home") j = 0;
  else if (e.key === "End") j = its.length - 1;
  else if (e.key === "Tab") { closeMenus(); return false; }
  if (j === null) return false;
  e.preventDefault();
  its[j]?.focus();
  return true;
}

/* ---------- ⌘K 跳转面板 ---------- */
function palette(open = true) {
  let p = $("#palette");
  if (!p) {
    p = document.createElement("div");
    p.id = "palette";
    p.innerHTML = `<div class="pbox" role="dialog" aria-label="搜索"><div class="pin">${ic("search", 18)}<input id="pal-q" placeholder="搜索页面、智能体、会话…" autocomplete="off" aria-label="搜索"><span class="kbd">Esc</span></div><div class="pl" id="pal-l" role="listbox"></div>
      <div class="pfoot"><span><span class="kbd">↑</span><span class="kbd">↓</span>选择</span><span><span class="kbd">↵</span>打开</span><span>输入名称或关键词直接筛选</span></div></div>`;
    document.body.appendChild(p);
    p.addEventListener("click", (e) => { if (e.target === p) palette(false); });
    $("#pal-q").addEventListener("input", renderPal);
    /* 鼠标移到哪一项，选中就跟到哪一项（只有一处高亮） */
    $("#pal-l").addEventListener("mousemove", (e) => { const it = e.target.closest(".pi"); if (it && !it.classList.contains("sel")) { $$("#pal-l .pi.sel").forEach((x) => x.classList.remove("sel")); it.classList.add("sel"); } });
    $("#pal-q").addEventListener("keydown", (e) => {
      const its = $$("#pal-l .pi"); let i = its.findIndex((x) => x.classList.contains("sel"));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); its[i]?.classList.remove("sel"); i = (i + (e.key === "ArrowDown" ? 1 : -1) + its.length) % its.length; its[i]?.classList.add("sel"); its[i]?.scrollIntoView({ block: "nearest" }); }
      if (e.key === "Enter" && its[i]) location.href = its[i].getAttribute("href");
      if (e.key === "Escape") { e.preventDefault(); palette(false); }
    });
  }
  const was = p.classList.contains("on");
  p.classList.toggle("on", open);
  /* 关掉时焦点回到打开面板之前的地方（radix Dialog 同款） */
  if (open && !was) palFrom = document.activeElement;
  if (!open && was && palFrom?.isConnected) { palFrom.focus({ preventScroll: true }); palFrom = null; }
  if (open) { $("#pal-q").value = ""; renderPal(); setTimeout(() => $("#pal-q").focus(), 10); }
}
let palFrom = null;
function renderPal() {
  const q = $("#pal-q").value.trim();
  const hit = (s) => !q || s.toLowerCase().includes(q.toLowerCase());
  const groups = {};
  const add = (g, html) => (groups[g] = groups[g] || []).push(html);
  /* 一项 = 图标 + 名称（命中的字标主色）+ 右侧说明 + 选中时的回车符 */
  const hl = (t) => { const k = q && t.toLowerCase().indexOf(q.toLowerCase()); return q && k >= 0 ? esc(t.slice(0, k)) + "<mark>" + esc(t.slice(k, k + q.length)) + "</mark>" + esc(t.slice(k + q.length)) : esc(t); };
  const item = (href, icon, title, meta) => `<a class="pi" role="option" href="${href}">${icon}<span class="pt">${hl(title)}</span><span class="k">${meta}</span><span class="ent">${ic("enter", 14)}</span></a>`;
  const side = Object.values(SIDES).flatMap((g) => g.flatMap(([, its]) => its));
  const PIC = { "explore.html": "home", "market-detail.html": "store", "chat.html": "chat", "studio.html": "grid", "build.html#orch": "layers", "build.html#eval": "check", "build.html#pub": "upload", "build.html#acc": "link", "build.html#run": "pulse" };
  const pic = (h) => PIC[h] || side.find(([sh]) => sh === h)?.[2] || "file";
  add("操作", item("studio.html#new", ic("plus", 16), "新建智能体", "工作室"));
  add("操作", item("chat.html#new", ic("chat", 16), "新会话", "对话"));
  PAGES.filter((p) => (!p[4] || OWA.admin) && hit(p[1] + p[3] + p[0])).forEach((p) => add("页面", item(p[2], ic(pic(p[2]), 16), p[1], p[0])));
  MY_AGENTS.filter((a) => hit(a.n + a.id)).forEach((a) => add("智能体", item(`build.html?agent=${a.id}`, av(a.k, 20), a.n, a.st)));
  SESSIONS.filter((s) => !s.archived && hit(s.t)).forEach((s) => add("会话", item(`chat.html?session=${s.id}`, av(s.k, 20), s.t, `${s.turns} 轮`)));
  const order = q ? ["页面", "智能体", "会话", "操作"] : ["操作", "页面", "智能体", "会话"];
  /* 没输入时智能体组只列前 6 个，多出来的给一行「在工作室查看全部」，右边写总数（代码 command-palette.tsx） */
  const more = !q && (groups["智能体"]?.length || 0) > 6 ? item("studio.html", ic("arrow", 16), "在工作室查看全部", `共 ${MY_AGENTS.length} 个`) : "";
  const html = order.filter((g) => groups[g]).map((g) => `<div class="pg">${g}${g === "智能体" && more ? codeHas("查看全部") : ""}</div>${groups[g].slice(0, q ? 20 : 6).join("")}${g === "智能体" ? more : ""}`).join("");
  $("#pal-l").innerHTML = html || `<div class="empty-state muted">没有匹配「${esc(q)}」的页面、智能体或会话</div>`;
  $("#pal-l .pi")?.classList.add("sel");
}

/* ---------- toast / modal / drawer ---------- */
/**
 * 提示条。kind：true 成功（对勾）/ false 出错、提醒（三角）/ "info" 说明（圆 i）/ "plain" 纯消息（不带图标）——代码 sonner 的 success / error、warning / info / message。
 * opt.desc 第二行说明；opt.dur 停留毫秒（默认 2400，Infinity 常驻）。
 * 同时最多 3 条，第 4 条进来时最早的那条先退场；鼠标停在提示上时全部暂停计时，移开接着走（代码 sonner 同款）。
 */
function toast(msg, kind = true, opt = {}) {
  const k = kind === true ? "ok" : kind === false ? "bad" : kind;
  const icon = { ok: ic("check", 16, 2.2), bad: ic("warn", 16), info: ic("info", 16) }[k] || "";
  const t = document.createElement("div");
  t.className = "t " + k;
  t.innerHTML = icon + (opt.desc ? `<span class="tc"><span>${msg}</span><span class="td">${opt.desc}</span></span>` : `<span>${msg}</span>`);
  const box = $("#toast");
  box.appendChild(t);
  TOASTS.push({ el: t, left: opt.dur ?? 2400, at: performance.now(), timer: 0 });
  if (!box.matches(":hover")) toastRun(TOASTS[TOASTS.length - 1]);
  const live = TOASTS.filter((x) => !x.el.classList.contains("out"));
  if (live.length > 3) toastOut(live[0]);
}
const TOASTS = [];
function toastRun(x) { if (Number.isFinite(x.left)) { x.at = performance.now(); x.timer = setTimeout(() => toastOut(x), x.left); } }
function toastOut(x) {
  clearTimeout(x.timer);
  if (x.el.classList.contains("out")) return;
  x.el.classList.add("out");
  setTimeout(() => { x.el.remove(); const i = TOASTS.indexOf(x); if (i >= 0) TOASTS.splice(i, 1); }, 220);
}
document.addEventListener("mouseover", (e) => {
  const box = $("#toast");
  if (!box || !e.target.closest?.("#toast .t") || box.dataset.paused) return;
  box.dataset.paused = "1";
  TOASTS.forEach((x) => { if (!x.el.classList.contains("out") && Number.isFinite(x.left)) { clearTimeout(x.timer); x.left = Math.max(0, x.left - (performance.now() - x.at)); } });
  const leave = (ev) => { if (ev.relatedTarget?.closest?.("#toast .t")) return; box.removeEventListener("mouseout", leave); delete box.dataset.paused; TOASTS.forEach((x) => { if (!x.el.classList.contains("out")) toastRun(x); }); };
  box.addEventListener("mouseout", leave);
});
let modalTimer = 0;
function openModal(html, w = 520) {
  const m = $("#modal"), box = m.querySelector(".box");
  clearTimeout(modalTimer);
  m.classList.remove("closing");
  box.style.width = w + "px";
  box.innerHTML = html;
  const fresh = !m.classList.contains("on");
  if (fresh) modalFrom = document.activeElement;
  m.classList.add("on");
  OWA.motion.once(box, "opening", 360);
  /* 打开时（弹窗里换内容不算）焦点移进第一个能操作的东西（右上角关闭按钮除外，代码里它排在最后）；Tab 在弹窗里转圈；关掉后回到打开前的地方（radix Dialog 同款） */
  if (fresh || !box.contains(document.activeElement)) {
    const first = focusables(box).find((x) => !x.classList.contains("xbtn")) || focusables(box)[0];
    if (first) first.focus({ preventScroll: true }); else { box.tabIndex = -1; box.focus({ preventScroll: true }); }
  }
}
let modalFrom = null;
const focusables = (r) => $$('a[href],button:not(:disabled),input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])', r).filter((x) => x.offsetParent !== null);
function trapTab(e) {
  /* ⌘K：焦点一直留在输入框（条目用方向键选） */
  if ($("#palette.on")) return e.preventDefault();
  const r = $("#modal.on .box");
  if (!r) return;
  const f = focusables(r);
  if (!f.length) return e.preventDefault();
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
}
function closeModal() {
  const m = $("#modal");
  if (!m || !m.classList.contains("on") || m.classList.contains("closing")) return;
  m.classList.add("closing");
  modalTimer = setTimeout(() => m.classList.remove("on", "closing"), 140);
  if (modalFrom?.isConnected) modalFrom.focus({ preventScroll: true });
  modalFrom = null;
}
/** 确认弹窗：danger=true 时主按钮为危险样式 */
function confirmBox({ title, body, ok = "继续", danger = false, onOk }) {
  openModal(`<h3>${title}</h3><div style="margin-top:8px">${body}</div><div class="mfoot"><button class="btn ghost" data-a="owa-close">取消</button><button class="btn ${danger ? "danger" : ""}" id="cf-ok">${ok}</button></div>`, 460);
  $("#cf-ok").onclick = () => { closeModal(); onOk && onOk(); };
}
function openDrawer(html, w = 440) {
  const cur = $("#owa-drawer");
  if (cur && !cur.classList.contains("closing")) {
    /* 抽屉已经开着：原地换内容（换一条记录时内容淡入一次，不再整块滑入） */
    const keep = cur.querySelector(".db")?.scrollTop || 0;
    const same = cur.dataset.head === headKey(html);
    if (cur.classList.contains("docked")) cur.style.setProperty("--dw", w + "px");
    else cur.style.width = w + "px";
    cur.innerHTML = html;
    cur.dataset.head = headKey(html);
    if (same) { const db = cur.querySelector(".db"); if (db) db.scrollTop = keep; } else OWA.motion.once(cur, "swap", 200);
    return;
  }
  cur?.remove();
  const d = document.createElement("aside");
  /* 列表 + 详情页（页面设 OWA.dockDrawer = true）：详情栏常驻在主区右侧，和列表并排、把主区挤窄，不盖住列表（maas 调用日志、令牌同款）；
     其他地方仍是从右侧滑出、盖在内容上的抽屉 */
  const host = OWA.dockDrawer && $("#app .bwrap");
  d.className = host ? "drawer docked" : "drawer";
  d.id = "owa-drawer";
  if (host) d.style.setProperty("--dw", w + "px");
  else d.style.width = w + "px";
  d.innerHTML = html;
  d.dataset.head = headKey(html);
  (host || $("#app")).appendChild(d);
  OWA.motion.once(d, "opening", 420);
}
function headKey(html) { const m = /class="dh"[\s\S]*?<\/div>/.exec(html); return m ? m[0].replace(/<[^>]+>/g, "").slice(0, 80) : ""; }
function closeDrawer() {
  const d = $("#owa-drawer");
  if (!d || d.classList.contains("closing")) return;
  d.classList.add("closing");
  setTimeout(() => d.remove(), 160);
}

/* ---------- 侧栏（开发者 / 账户 / 平台管理） ---------- */
const SIDES = {
  dev: [["开发者", [["dev-keys.html", "API Key 与签名密钥", "key"], ["dev-runs.html", "运行记录", "pulse"]]]],
  account: [["积分", [["account-billing.html", "积分与套餐", "coin"], ["account-usage.html", "用量分析", "chart"], ["account-prices.html", "模型价格", "receipt"]]], ["账号", [["account-security.html", "账号安全", "lock"], ["account-audit.html", "操作日志", "audit"]]]],
  admin: [["平台管理", [["admin-accounts.html", "账号", "users"], ["admin-models.html", "模型与提供者", "cpu"], ["admin-market.html", "市场上架", "store"], ["admin-packages.html", "套餐与订单", "box"], ["admin-billing.html", "计费", "coin"], ["admin-ops.html", "平台运行与用量", "pulse"]]]],
};
function sideNav(kind) {
  const here = location.pathname.split("/").pop();
  return `<aside class="side">${SIDES[kind].map(([g, its]) => `<div class="g">${g}</div>${its.map(([h, n, i]) => `<a href="${h}" class="${h === here ? "on" : ""}" ${h === here ? 'aria-current="page"' : ""}>${ic(i, 17)}${n}${h === "admin-packages.html" ? pendBadge() : ""}</a>`).join("")}`).join('<div style="height:10px"></div>')}</aside>`;
}

/* ---------- 挂载 ---------- */
OWA.mount = function ({ nav, body }) {
  const app = $("#app") || Object.assign(document.body.appendChild(document.createElement("div")), { id: "app" });
  const first = !OWA.mounted;
  OWA.mounted = true;
  app.innerHTML = (nav === false ? "" : `<a class="owa-skip" href="#" data-a="owa-skip">跳到主要内容</a>` + topnav(nav)) + body;
  if (first) OWA.motion.boot(app, nav !== false);
  if (!$("#modal")) document.body.insertAdjacentHTML("beforeend", '<div id="modal"><div class="box"></div></div><div id="toast"></div>');
  if (!$("#proto-fab")) document.body.insertAdjacentHTML("beforeend", `<a id="proto-fab" href="index.html">${ic("grid", 13)}原型目录</a><button id="gap-fab" data-a="owa-gaps">${ic("sparkle", 13)}新增功能标注</button><button id="theme-fab" data-a="owa-theme" aria-label="切换深浅色"><span class="sun">${ic("sun", 13)}</span><span class="moon">${ic("moon", 13)}</span></button>`);
  document.body.classList.toggle("show-gaps", localStorage.getItem("owa.proto.gaps") === "1");
};

/* ---------- 全局事件 ---------- */
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-a]");
  if (!e.target.closest(".menu") && !(t && t.dataset.a === "owa-me")) closeMenus();
  if (e.target.id === "modal") closeModal();
  const tabBtn = e.target.closest(".tabs > button,.seg > button,.stages > .stg");
  if (tabBtn && !tabBtn.classList.contains("on")) OWA.motion.tabIn(tabBtn);
  if (!t) return;
  const a = t.dataset.a;
  if (a === "owa-palette") return palette(true);
  if (a === "owa-theme") return THEME.toggle(t);
  if (a === "owa-theme-set") { $$(".owa-theme-row .seg button").forEach((b) => b.classList.toggle("on", b === t)); return THEME.set(t.dataset.v, t); }
  if (a === "owa-me") return meMenu(t, e.detail === 0);
  if (a === "owa-close") return closeModal();
  if (a === "owa-skip") {
    /* 跳到主要内容（代码 app-shell.tsx）：焦点移到主区，再按 Tab 就是页面里的第一个控件 */
    e.preventDefault();
    const main = $("#app .main, #app .bmain, #app .cwrap, #app .pbody") || $("#app > :not(.topnav):not(.owa-skip)");
    if (main) { if (!main.hasAttribute("tabindex")) main.tabIndex = -1; main.style.outline = "none"; main.focus(); }
    return;
  }
  if (a === "owa-drawer-close") return closeDrawer();
  if (a === "owa-role") { localStorage.setItem("owa.proto.role", OWA.admin ? "user" : "admin"); location.href = OWA.admin ? "explore.html" : "admin-accounts.html"; return; }
  if (a === "owa-gaps") { const on = !document.body.classList.contains("show-gaps"); document.body.classList.toggle("show-gaps", on); localStorage.setItem("owa.proto.gaps", on ? "1" : "0"); return; }
  if (a === "owa-toast") return toast(t.dataset.t || "已完成", t.dataset.bad !== "1");
  if (/copy/.test(a)) OWA.motion.copied(t);
  const h = OWA.handlers[a];
  if (h) h(t, e);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "k" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); palette(!$("#palette")?.classList.contains("on")); }
  if (menuKey(e)) return;
  if (e.key === "Tab") trapTab(e);
  if (e.key === "Escape") {
    /* Esc 只关最上面那一层：弹窗 → 菜单 → ⌘K（输入框自己处理）→ 抽屉（代码 DockedPane：Esc 关闭详情栏） */
    if ($("#modal.on")) { closeModal(); closeMenus(); return; }
    if ($(".menu")) return closeMenus(!!$(".menu.owa-me-menu"));
    if (e.defaultPrevented || $("#palette.on")) return;
    const d = $("#owa-drawer:not(.closing)");
    if (d) { const x = d.querySelector('[data-a="owa-drawer-close"]'); x ? x.click() : closeDrawer(); }
  }
});
document.addEventListener("mouseover", (e) => {
  const it = e.target.closest?.(".owa-me-menu > a, .owa-me-menu > button");
  if (it && document.activeElement !== it && it.closest(".menu").contains(document.activeElement)) it.focus({ preventScroll: true });
});


/* =====================================================================
   交互状态与动效（公共层）。规则说明见 docs/design/spec/motion.md
   只在这几个时机动：第一次打开、切换页签、打开浮层、改动落地、值得庆祝的时刻；
   之后筛选、搜索、刷新、翻页只显示加载占位，结果直接出现。
   ===================================================================== */
OWA.motion = (() => {
  const HAS_ID = "[id]", MAIN_AREA = ".main,.bmain", TAB_AREA = ".main,.rscroll,.db,.box,.ccard,.bright,.bmain,.wpane,.sec2,.blk,.card", TAB_GROUP = ".tabs,.seg,.stages";
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const once = (el, cls, ms) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); };

  /* 页签选中线 / 分段滑块：记住上一次的位置，整块重画后也从旧位置滑过去 */
  const memo = new Map();
  const keyOf = (box) => {
    const host = box.closest(HAS_ID);
    const kind = box.classList.contains("tabs") ? "tabs" : box.classList.contains("stages") ? "stages" : "seg";
    const peers = host ? [...host.querySelectorAll("." + kind)] : [];
    return `${host ? host.id : "doc"}|${kind}|${peers.indexOf(box)}|${box.children.length}`;
  };
  function syncBox(box, still) {
    if (!box.isConnected || !box.offsetWidth) return;
    const kind = box.classList.contains("tabs") ? "ink" : "thumb";
    const on = [...box.children].find((x) => x.classList.contains("on") && !x.classList.contains("owa-" + kind));
    let ind = box.querySelector(":scope > .owa-" + kind);
    if (!on) { if (ind) ind.style.opacity = "0"; return; }
    const key = keyOf(box);
    const pos = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
    if (!ind) {
      ind = document.createElement("i");
      ind.className = "owa-" + kind + " still";
      ind.setAttribute("aria-hidden", "true");
      box.prepend(ind);
      box.classList.add(kind === "ink" ? "has-ink" : "has-thumb");
      const prev = memo.get(key);
      if (prev && !still && !reduce()) place(ind, prev, kind);
      else place(ind, pos, kind);
      void ind.offsetWidth;
    }
    ind.style.opacity = "";
    if (ind.classList.contains("still") !== !!still) ind.classList.toggle("still", !!still);
    place(ind, pos, kind);
    memo.set(key, pos);
  }
  function place(ind, p, kind) {
    /* 页签选中线两端各缩 8px（PawMaaS 同款） */
    ind.style.width = (kind === "ink" ? Math.max(0, p.w - 16) : p.w) + "px";
    if (kind === "ink") ind.style.transform = `translateX(${p.x + 8}px)`;
    else { ind.style.height = p.h + "px"; ind.style.transform = `translate(${p.x}px,${p.y}px)`; }
  }
  let raf = 0;
  const syncAll = (still) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => $$(".tabs,.seg,.stages").forEach((b) => syncBox(b, still))); };

  /* 改动行闪一下：同一张表重画时，只有一两行内容变了（或新增），就闪这几行；筛选、翻页这类大变化不闪 */
  const tables = new Map();
  const rowsOf = (tb) => new Map($$("tbody tr[data-id]", tb).map((r) => [r.dataset.id, r.textContent.replace(/\s+/g, " ")]));
  /* 刷新、重试时的加载占位沿用原表格的样子（PawMaaS 同款）：表头不动，灰条行数、行高和原来一样，页面不会先缩再弹 */
  const shapes = new Map();
  function keepShape(tb, key) {
    if (!tb.classList.contains("owa-skel-tb")) {
      const bd = tb.tBodies[0], prev = shapes.get(key);
      if (prev?.el !== tb && tb.tHead && bd?.rows.length)
        shapes.set(key, { el: tb, head: tb.tHead.outerHTML.replace("<thead", "<thead inert"), cols: tb.tHead.rows[0]?.cells.length || 5, rows: bd.rows.length, rh: bd.offsetHeight / bd.rows.length });
      return;
    }
    const s = shapes.get(key);
    if (!s || tb.dataset.owaShaped || !tb.tBodies[0]) return;
    tb.dataset.owaShaped = "1";
    const w = [58, 72, 46, 64, 38, 52];
    tb.tBodies[0].innerHTML = Array.from({ length: Math.min(s.rows, 25) }, (_, r) => `<tr style="height:${Math.round(s.rh)}px">${Array.from({ length: s.cols }, (_, c) => `<td><span class="owa-skel-bar" style="width:${w[(r + c) % w.length]}%"></span></td>`).join("")}</tr>`).join("");
    tb.insertAdjacentHTML("afterbegin", s.head);
  }
  function checkTables() {
    $$("table.tb").forEach((tb) => {
      const host = tb.closest(HAS_ID);
      if (!host) return;
      const key = host.id + "|" + $$("table.tb", host).indexOf(tb);
      keepShape(tb, key);
      const now = rowsOf(tb), before = tables.get(key);
      tables.set(key, now);
      if (!before || !before.size || !now.size || tb.dataset.owaSeen) return;   /* 上一次是加载占位（刷新、重试）：结果直接出现，不当改动闪行 */
      tb.dataset.owaSeen = "1";
      const changed = [...now].filter(([id, txt]) => before.get(id) !== txt).map(([id]) => id);
      const kept = [...now.keys()].filter((id) => before.has(id)).length;
      if (changed.length && changed.length <= 2 && kept >= Math.min(before.size, now.size) - 2)
        changed.forEach((id) => tb.querySelector(`tbody tr[data-id="${CSS.escape(id)}"]`)?.classList.add("owa-fresh"));
    });
  }

  new MutationObserver((list) => {
    const mine = (n) => n.nodeType === 1 && (n.classList.contains("owa-ink") || n.classList.contains("owa-thumb"));
    const real = list.filter((m) => !mine(m.target) && !(m.type === "childList" && [...m.addedNodes, ...m.removedNodes].every(mine)));
    if (real.some((m) => m.type === "childList" || (m.target.closest && m.target.closest(TAB_GROUP)))) syncAll(false);
    if (real.some((m) => m.type === "childList")) checkTables();
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
  addEventListener("resize", () => syncAll(true));
  document.fonts?.ready.then(() => syncAll(true));

  /* 数字滚动：从 0 滚到当前值，保留千分位、小数和前后缀 */
  function countUp(el, ms = 700) {
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent));
    if (!node || reduce()) return;
    const txt = node.textContent, m = /-?[\d,]*\.?\d+/.exec(txt);
    if (!m) return;
    const raw = m[0], to = Number(raw.replace(/,/g, "")), dec = (raw.split(".")[1] || "").length, comma = raw.includes(",");
    if (!Number.isFinite(to) || to === 0) return;
    const fmt = (v) => (comma ? v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec));
    el.classList.add("owa-num");
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      node.textContent = txt.slice(0, m.index) + fmt(to * e) + txt.slice(m.index + raw.length);
      if (k < 1) requestAnimationFrame(step); else node.textContent = txt;
    };
    requestAnimationFrame(step);
  }

  /* 第一次打开：约 0.3 秒加载占位 → 内容错峰浮现、表格逐行淡入、读数滚动。地址带 ?nofl 可跳过（截图、自动检查用） */
  function boot(app, withSkeleton) {
    $$(".tabs,.seg,.stages").forEach((b) => syncBox(b, true));
    if (/[?&]nofl\b/.test(location.search)) { OWA.ready = true; return; }
    OWA.ready = false;
    const reveal = () => {
      app.classList.remove("owa-boot");
      if (!reduce()) { app.classList.add("owa-reveal"); $$(".stat .n").forEach((n) => countUp(n)); }
      setTimeout(() => { app.classList.remove("owa-reveal"); OWA.ready = true; }, 420);
    };
    if (withSkeleton && !reduce()) { app.classList.add("owa-boot"); setTimeout(reveal, 300); }
    else reveal();
  }

  /* 切换页签：等页面重画完，把这次露出来的区域整块淡入一次 */
  function tabIn(btn) {
    if (reduce()) return;
    const area = btn.closest(TAB_AREA);
    if (!area) return;
    requestAnimationFrame(() => requestAnimationFrame(() => { const a = area.isConnected ? area : btn.closest(MAIN_AREA) || area; once(a, "owa-tabin", 240); }));
  }

  /* 复制成功：图标换成对勾弹一下 */
  function copied(btn) {
    const svg = btn.querySelector("svg");
    if (!svg || btn.classList.contains("owa-done")) return;
    const old = svg.outerHTML;
    svg.outerHTML = ic("check", Number(svg.getAttribute("width")) || 14, 2.2);
    btn.classList.add("owa-done");
    setTimeout(() => { if (!btn.isConnected) return; btn.querySelector("svg").outerHTML = old; btn.classList.remove("owa-done"); }, 1200);
  }

  /* 展示页主标题：逐字模糊渐显（每字 45ms，模糊 12px，下移 12px）；读屏仍读整句 */
  function blurIn(el) {
    if (!el || reduce()) return;
    el.setAttribute("aria-label", el.textContent.trim());
    let i = 0;
    const walk = (n) => {
      [...n.childNodes].forEach((c) => {
        if (c.nodeType === 3) {
          const f = document.createDocumentFragment();
          [...c.textContent].forEach((ch) => { if (!ch.trim()) { f.append(ch); return; } const s = document.createElement("span"); s.className = "owa-bt"; s.setAttribute("aria-hidden", "true"); s.style.animationDelay = i++ * 45 + "ms"; s.textContent = ch; f.append(s); });
          c.replaceWith(f);
        } else if (c.nodeType === 1 && c.tagName !== "SVG" && c.tagName !== "BR") walk(c);
      });
    };
    walk(el);
  }

  /* 彩纸：两侧各 90 片，带翻转；颜色取智能体头像色和状态色 */
  function confetti() {
    if (reduce()) return;
    const cv = document.createElement("canvas");
    cv.id = "owa-confetti"; cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
    document.body.append(cv);
    const g = cv.getContext("2d"), dpr = devicePixelRatio;
    const css = getComputedStyle(document.documentElement);
    const cols = [AV.travel.c, AV["expense-reviewer"].c, AV.meeting.c, AV.review.c, AV.sql.c, css.getPropertyValue("--ok").trim(), css.getPropertyValue("--btn").trim()];
    const ps = [];
    [[0, -1], [innerWidth, 1]].forEach(([x0, dir]) => { for (let i = 0; i < 90; i++) { const a = (-60 - Math.random() * 25) * Math.PI / 180, v = 9 + Math.random() * 8; ps.push({ x: x0, y: innerHeight * 0.75, vx: -dir * Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + Math.random() * 5, h: 9 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: cols[i % cols.length] }); } });
    const t0 = performance.now();
    const step = (t) => {
      g.clearRect(0, 0, cv.width, cv.height);
      ps.forEach((p) => { p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr; g.save(); g.translate(p.x * dpr, p.y * dpr); g.rotate(p.r); g.scale(1, Math.cos(p.r * 2)); g.fillStyle = p.c; g.fillRect(-p.w * dpr / 2, -p.h * dpr / 2, p.w * dpr, p.h * dpr); g.restore(); });
      if (t - t0 < 2600) requestAnimationFrame(step); else cv.remove();
    };
    requestAnimationFrame(step);
  }

  return { once, boot, tabIn, copied, blurIn, confetti, countUp, sync: syncAll };
})();

/* 提示气泡（代码 ui/tooltip.tsx）：给元素加 data-tip="文字"，悬停或键盘聚焦时立刻在正上方出现，离开就消失 */
(() => {
  let tip = null, host = null;
  const hide = () => { tip?.remove(); tip = host = null; };
  const show = (el) => {
    if (el === host) return;
    hide();
    host = el;
    tip = document.createElement("div");
    tip.className = "owa-tipbox";
    tip.setAttribute("role", "tooltip");
    tip.textContent = el.dataset.tip;
    document.body.append(tip);
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    /* 在元素正上方居中，三角 5px 落在元素上沿；贴边时往里收 8px；上面放不下就翻到下面，三角朝上 */
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
    const above = r.top - h - 5 >= 8;
    tip.style.left = left + "px";
    tip.style.top = (above ? r.top - h - 5 : r.bottom + 5) + "px";
    if (!above) tip.classList.add("below");
  };
  document.addEventListener("pointerover", (e) => { const el = e.target.closest?.("[data-tip]"); el ? show(el) : host && !host.contains(e.target) && hide(); });
  document.addEventListener("focusin", (e) => { const el = e.target.closest?.("[data-tip]"); if (el) show(el); });
  document.addEventListener("focusout", (e) => { if (e.target === host) hide(); });
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  addEventListener("scroll", hide, true);
})();

/**
 * 一块数据没读到（代码 load-error.tsx LoadError）：说清是哪块、为什么，给一个重试。
 * OWA.loadErr("账号列表", "服务端返回 HTTP 502", "重试动作名", compact) —— 重试按钮是 data-a="重试动作名"；compact = 区块里一行的小号样式
 */
OWA.loadErr = (what, msg, retry = "", compact = false) =>
  `<output class="owa-loaderr${compact ? " compact" : ""}"><p class="t">${ic("warn", 14)}${esc(what)}没读到</p><p class="m">${esc(msg)}</p>${retry ? `<button class="btn ghost" data-a="${retry}">${ic("refresh", 14)}重试</button>` : ""}</output>`;

/* 列表重新加载时的占位：按真实版式画，结果到了直接替换，不逐行浮现 */
OWA.skel = {
  table(rows = 6, cols = 5) {
    const w = [58, 72, 46, 64, 38, 52];
    return `<table class="tb owa-skel-tb" aria-busy="true" aria-label="正在加载"><tbody>${Array.from({ length: rows }, (_, r) => `<tr>${Array.from({ length: cols }, (_, c) => `<td><span class="owa-skel-bar" style="width:${w[(r + c) % w.length]}%"></span></td>`).join("")}</tr>`).join("")}</tbody></table>`;
  },
  lines(n = 4) {
    const w = [70, 92, 56, 84, 64];
    return `<div class="owa-skel-lines" aria-busy="true" aria-label="正在加载">${Array.from({ length: n }, (_, i) => `<span class="owa-skel-bar" style="width:${w[i % w.length]}%"></span>`).join("")}</div>`;
  },
};

/* 顶部细进度条（PawMaaS 同款）：页面上有加载占位（第一次打开、页内刷新、重试）时往前走、到 75% 等着，
   占位消失就补满再淡出——告诉用户「在取数据」，不是卡住了。页面不用改，按占位自动出现 */
(() => {
  const bar = document.createElement("div");
  bar.className = "owa-prog"; bar.setAttribute("aria-hidden", "true"); bar.innerHTML = "<i></i>";
  let on = false, t = 0, pend = 0;
  const set = (v) => {
    if (v === on) return;
    on = v;
    if (!bar.isConnected) document.body.append(bar);
    clearTimeout(t);
    if (v) { bar.className = "owa-prog"; void bar.offsetWidth; bar.className = "owa-prog run"; }
    else { bar.className = "owa-prog run done"; t = setTimeout(() => { if (!on) bar.className = "owa-prog"; }, 600); }
  };
  const check = () => { pend = 0; if (document.body) set(!!document.querySelector('.owa-boot, [aria-busy="true"]')); };
  new MutationObserver((list) => { if (!pend && list.some((m) => m.target !== bar && m.target.parentNode !== bar)) pend = requestAnimationFrame(check); })
    .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-busy"] });
})();

/* =====================================================================
   效果库：按已有的类名自动挂效果，页面不用改。参考 docs/design/frontend-effects
   规则：只动 transform / opacity；触屏、减少动态效果时不挂鼠标类效果；循环动画只在看得见时跑
   ===================================================================== */
OWA.fx = (() => {
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = () => matchMedia("(hover: hover) and (pointer: fine)").matches;
  const done = new WeakSet(), marks = {};
  /* 每种效果各记各的，避免一个元素挂了 A 效果就挂不上 B */
  const once = (el, key = "_") => { const set = (marks[key] ||= new WeakSet()); return set.has(el) ? false : (set.add(el), true); };
  const T0 = performance.now();

  /* 点击涟漪（#ripple） */
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".btn,.sendbtn,.chip,.opt");
    if (!b || b.disabled || reduce()) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2;
    const s = document.createElement("span");
    s.className = "owa-ripple";
    s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.append(s);
    setTimeout(() => s.remove(), 600);
  });

  /* 边框追光（#glow）、三维倾斜（#tilt）、磁吸（#magnet）、程序坞（#dock）：一个 rAF 里先统一读位置、再统一写，避免读写交错 */
  const GLOW = ".stat,.au-stats > *,.sec2 .mcard", TILT = ".owa-no-tilt", MAG = ".owa-no-magnet";
  let mx = -9999, my = -9999, raf = 0;
  function frame() {
    raf = 0;
    /* 读 */
    const glows = $$(GLOW).map((el) => ({ el, r: el.getBoundingClientRect() }));
    const hit = mx > -999 ? document.elementFromPoint(mx, my)?.closest(TILT) : null;
    const hr = hit?.getBoundingClientRect();
    const mags = $$(MAG).map((el) => ({ el, r: el.getBoundingClientRect(), t: el.style.transform }));
    const rows = $$(".owa-no-dock").map((row) => {
      const avs = $$(".av", row), rr = row.getBoundingClientRect();
      /* 记下没放大时每个头像的中心（相对整排），放大后的位置会反过来影响计算 */
      if ((!row._base || row._base.length !== avs.length) && avs.every((a) => !a.style.transform)) { row._base = avs.map((a) => { const r = a.getBoundingClientRect(); return r.left + r.width / 2 - rr.left; }); row._w = avs[0]?.getBoundingClientRect().width || 0; }
      return { row, avs, rr, w: row._w || 0 };
    });
    /* 写 */
    for (const { el, r } of glows) {
      el.classList.add("owa-glow");
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const dx = Math.max(r.left - mx, 0, mx - r.right), dy = Math.max(r.top - my, 0, my - r.bottom), dist = Math.hypot(dx, dy);
      el.style.setProperty("--gx", `${mx - r.left}px`);
      el.style.setProperty("--gy", `${my - r.top}px`);
      el.style.setProperty("--go", dist > 160 ? 0 : (1 - dist / 160).toFixed(2));
    }
    $$(".owa-tilt.tilting").forEach((el) => { if (el !== hit) { el.classList.remove("tilting"); el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); if (!el.matches(GLOW)) el.style.setProperty("--go", 0); } });
    if (hit) {
      hit.classList.add("owa-tilt", "tilting");
      const px = (mx - hr.left) / hr.width - 0.5, py = (my - hr.top) / hr.height - 0.5, k = hit.classList.contains("md-hero") ? 3 : 7;
      hit.style.setProperty("--rx", `${(-py * k).toFixed(2)}deg`);
      hit.style.setProperty("--ry", `${(px * k).toFixed(2)}deg`);
      if (!hit.matches(GLOW)) { hit.style.setProperty("--gx", `${mx - hr.left}px`); hit.style.setProperty("--gy", `${my - hr.top}px`); hit.style.setProperty("--go", 1); }
    }
    for (const { el, r } of mags) {
      el.classList.add("owa-magnet");
      /* 位置里含着上一帧的位移，先减回去再算 */
      const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(el.style.transform) || [0, 0, 0];
      const cx = r.left + r.width / 2 - m[1], cy = r.top + r.height / 2 - m[2], dx = mx - cx, dy = my - cy, R = Math.max(r.width, r.height) * 1.6;
      if (Math.hypot(dx, dy) < R) { el.classList.add("pull"); el.style.transform = `translate(${(dx * 0.3).toFixed(1)}px,${(dy * 0.3).toFixed(1)}px)`; }
      else if (el.classList.contains("pull")) { el.classList.remove("pull"); el.style.transform = ""; }
    }
    for (const { row, avs, rr, w } of rows) {
      row.classList.add("owa-dock");
      const near = my > rr.top - 30 && my < rr.bottom + 30 && mx > rr.left - 40 && mx < rr.right + 40;
      if (!row._base) continue;
      avs.forEach((a, i) => {
        const c = rr.left + row._base[i];
        const s = near ? 1 + 0.45 * Math.max(0, 1 - Math.abs(mx - c) / 110) : 1;
        a.style.transform = s > 1.005 ? `scale(${s.toFixed(3)})` : "";
        const extra = ((s - 1) * w) / 2;
        a.style.marginLeft = s > 1.005 ? `${(i ? -10 : 0) + extra}px` : "";
        a.style.marginRight = s > 1.005 ? `${extra}px` : "";
      });
    }
  }
  document.addEventListener("pointermove", (e) => {
    if (!fine() || reduce()) return;
    mx = e.clientX; my = e.clientY;
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { mx = my = -9999; if (!raf) raf = requestAnimationFrame(frame); });
  addEventListener("resize", () => $$(".avrow").forEach((r) => (r._base = null)));

  /* 打字机 + 轮换示例（#typing）：首页输入框的占位文字 */
  function typing(ta) {
    if (!ta || !once(ta, "typing") || reduce()) return;
    const words = ["做一个审核报销单的助手，超过 5000 元提醒我", "把周三例会录音整理成决议和待办", "每周一汇总 6 家竞品的动态发给我", "比对两版采购合同，标出对我们不利的条款"];
    let w = 0, i = 0, del = false;
    const tick = () => {
      if (!ta.isConnected) return;
      if (ta.value || document.activeElement === ta) { ta.placeholder = "比如：" + words[0]; return setTimeout(tick, 600); }
      const s = words[w];
      i += del ? -1 : 1;
      ta.placeholder = "比如：" + s.slice(0, i) + (del || i < s.length ? "▍" : "");
      let wait = del ? 28 : 70;
      if (!del && i >= s.length) { del = true; wait = 2200; }
      else if (del && i <= 0) { del = false; w = (w + 1) % words.length; wait = 400; }
      setTimeout(tick, wait);
    };
    setTimeout(tick, 1200);
  }

  /* 荧光笔圈注（#notation）：给标题里的关键词画一笔 */
  function mark(el, word) {
    if (!el || !once(el, "mark") || !el.textContent.includes(word)) return;
    const walk = (n) => { for (const c of [...n.childNodes]) { if (c.nodeType === 3 && c.textContent.includes(word)) { const [a, b] = c.textContent.split(word); const sp = document.createElement("span"); sp.className = "owa-mark"; sp.textContent = word; c.replaceWith(a, sp, b); return true; } if (c.nodeType === 1 && walk(c)) return true; } return false; };
    walk(el);
  }

  /* 乱码解码（#scramble）：Key 明文出现时，从乱码「破译」成真实内容 */
  function scramble(el) {
    if (!once(el, "scramble") || reduce()) return;
    const to = el.textContent, CH = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    if (to.length < 12) return;
    el.classList.add("owa-scr");
    const t0 = performance.now(), dur = 900;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      el.textContent = [...to].map((c, i) => (i < to.length * k || c === "_" || c === "-" ? c : CH[(Math.random() * CH.length) | 0])).join("");
      if (k < 1) requestAnimationFrame(step); else el.textContent = to;
    };
    requestAnimationFrame(step);
  }

  /* 点阵光场（#dots）：鼠标附近的点被推开、亮起；点击荡开一圈冲击波 */
  function dots(host, opt = {}) {
    if (!host || !once(host, "dots") || reduce()) return;
    const cv = document.createElement("canvas");
    cv.className = "owa-dots";
    host.prepend(cv);
    const g = cv.getContext("2d"), GAP = 18, RAD = 120;
    let W = 0, H = 0, pts = [], waves = [], on = false, px = -999, py = -999, raf2 = 0;
    const css = () => getComputedStyle(document.documentElement);
    let base = "", hot = "";
    const colors = () => { base = css().getPropertyValue("--c-line-dashed").trim(); hot = css().getPropertyValue("--c-warning").trim(); };
    const size = () => {
      const r = host.getBoundingClientRect(), dpr = devicePixelRatio;
      W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      pts = [];
      for (let y = GAP / 2; y < H; y += GAP) for (let x = GAP / 2; x < W; x += GAP) pts.push({ x, y, ox: x, oy: y });
      colors(); draw();
    };
    const draw = () => {
      g.clearRect(0, 0, W, H);
      let busy = false;
      const now = performance.now();
      waves = waves.filter((w) => now - w.t < 1600);
      for (const p of pts) {
        let tx = p.ox, ty = p.oy, heat = 0;
        const dx = p.ox - px, dy = p.oy - py, d = Math.hypot(dx, dy);
        if (d < RAD) { const f = (1 - d / RAD) ** 2; tx += (dx / (d || 1)) * f * 14; ty += (dy / (d || 1)) * f * 14; heat = f; }
        for (const w of waves) {
          const rr = ((now - w.t) / 1600) * Math.max(W, H) * 0.9, wd = Math.hypot(p.ox - w.x, p.oy - w.y), band = Math.abs(wd - rr);
          if (band < 26) { const f = (1 - band / 26) * (1 - (now - w.t) / 1600); tx += ((p.ox - w.x) / (wd || 1)) * f * 10; ty += ((p.oy - w.y) / (wd || 1)) * f * 10; heat = Math.max(heat, f); }
        }
        p.x += (tx - p.x) * 0.2; p.y += (ty - p.y) * 0.2;
        if (Math.abs(p.x - p.ox) > 0.1 || Math.abs(p.y - p.oy) > 0.1) busy = true;
        g.globalAlpha = 0.35 + heat * 0.65;
        g.fillStyle = heat > 0.05 ? hot : base;
        g.beginPath(); g.arc(p.x, p.y, 1.1 + heat * 1.8, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      if (on || busy || waves.length) raf2 = requestAnimationFrame(draw); else raf2 = 0;
    };
    const kick = () => { if (!raf2) raf2 = requestAnimationFrame(draw); };
    host.addEventListener("pointermove", (e) => { const r = host.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; on = true; kick(); });
    host.addEventListener("pointerleave", () => { px = py = -999; on = false; kick(); });
    host.addEventListener("pointerdown", (e) => { const r = host.getBoundingClientRect(); waves.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }); kick(); });
    new ResizeObserver(size).observe(host);
    document.addEventListener("owa-theme", () => { colors(); kick(); });
    setTimeout(() => { if (!W) return; waves.push({ x: opt.wx ?? W * 0.3, y: opt.wy ?? H * 0.42, t: performance.now() }); kick(); }, 900);
  }

  /* 通知动态列表（#alist）：新的一条从顶部展开，把旧的推下去 */
  function feed(host) {
    if (!host || !once(host, "feed")) return;
    const box = document.createElement("div");
    box.className = "owa-feed";
    box.setAttribute("aria-hidden", "true");
    host.querySelector("p")?.after(box);
    const evs = [
      ["expense-reviewer", "报销审核助手", "审完 12 张发票，2 张需审批"], ["meeting", "会议纪要整理", "从 42 分钟录音里整理出 5 条待办"], ["review", "代码审查员", "在 PR #318 里找到 1 个并发问题"],
      ["sql", "SQL 助手", "生成了「上月各部门报销总额」"], ["contract", "合同条款比对", "标出 3 处对我方不利的修改"], ["weekly", "周报生成器", "第 45 周周报已发出"], ["kb", "客服知识问答", "回答了「退货运费谁出」"],
    ];
    let i = 0;
    const push = () => {
      if (!box.isConnected) return;
      const [k, n, t] = evs[i++ % evs.length];
      const it = document.createElement("div");
      it.className = "fi enter";
      it.innerHTML = `<div><div class="r">${av(k, 22)}<span><b>${n}</b> ${t}</span><span class="t">刚刚</span></div></div>`;
      box.prepend(it);
      requestAnimationFrame(() => requestAnimationFrame(() => it.classList.remove("enter")));
      $$(".fi", box).slice(5).forEach((x) => x.remove());
      $$(".fi .t", box).forEach((x, j) => { if (j) x.textContent = `${j * 3} 秒前`; });
    };
    for (let j = 0; j < 3; j++) push();
    if (!reduce()) setInterval(() => { if (!document.hidden) push(); }, 2800);
  }

  /* 无限跑马灯（#marquee）：市场里正在被用的智能体 */
  function marquee(host) {
    if (!host || !once(host, "marquee")) return;
    const it = MARKET.map((m) => `<a class="it navlink" href="market-detail.html?id=${m.id}">${av(m.k, 28)}<b>${m.n}</b>${m.uses}</a>`).join("");
    const el = document.createElement("div");
    el.className = "owa-marquee";
    el.innerHTML = `<div class="trk">${it}${it.replace(/<a /g, '<a tabindex="-1" aria-hidden="true" ')}</div>`;
    host.querySelector("p")?.after(el);
  }

  /* 集成光束图（#integrate）：你的系统 → 智能体 → 回调 */
  function beamDiagram(host, agent = "expense-reviewer", name = "报销审核助手") {
    if (!host || !once(host, "beamDiagram")) return;
    const d = document.createElement("div");
    d.className = "owa-beamdia";
    d.innerHTML = `<svg class="wires" aria-hidden="true"></svg>
      <div class="col">${[["brace", "你们的 ERP"], ["terminal", "定时任务"], ["globe", "内部网站"]].map(([i, n]) => `<span class="nd">${ic(i, 15)}${n}</span>`).join("")}</div>
      <div class="hub" title="${name}">${av(agent, 44)}</div>
      <div class="col r">${[["hook", "Webhook 回调"], ["brace", "结构化结果"]].map(([i, n]) => `<span class="nd">${ic(i, 15)}${n}</span>`).join("")}</div>`;
    host.prepend(d);
    const wire = () => {
      const svg = d.querySelector("svg"), R = d.getBoundingClientRect(), hub = d.querySelector(".hub").getBoundingClientRect();
      const hx = hub.left + hub.width / 2 - R.left, hy = hub.top + hub.height / 2 - R.top;
      svg.innerHTML = $$(".nd", d).map((n, k) => {
        const r = n.getBoundingClientRect(), left = n.closest(".col").classList.contains("r") === false;
        const x = left ? r.right - R.left : r.left - R.left, y = r.top + r.height / 2 - R.top, mx2 = (x + hx) / 2;
        const p = left ? `M${x},${y} C${mx2},${y} ${mx2},${hy} ${hx - 36},${hy}` : `M${hx + 36},${hy} C${mx2},${hy} ${mx2},${y} ${x},${y}`;
        return `<path class="w" d="${p}"/><path class="f" d="${p}" style="animation-delay:${k * 0.45}s"/>`;
      }).join("");
    };
    new ResizeObserver(wire).observe(d);
  }

  /* 长页面：滚动进度条（#progress）、滚动渐显（#reveal）、视差（#parallax） */
  function longPage(sc) {
    if (!sc || !once(sc, "longPage")) return;
    const bar = document.createElement("div");
    bar.className = "owa-sprog";
    document.body.append(bar);
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { root: sc, threshold: 0.12 });
    const watch = () => $$(".band > *, .sec2 > *, .mgrid > *, .md-cols > *, .md-sec", sc).forEach((el, i) => {
      if (done.has(el)) return; done.add(el);
      if (el.getBoundingClientRect().top < innerHeight || reduce()) return;
      el.classList.add("owa-sr"); el.style.transitionDelay = `${(i % 4) * 60}ms`; io.observe(el);
    });
    watch();
    new MutationObserver(watch).observe(sc, { childList: true, subtree: true });
    const av2 = sc.querySelector(".hero .avrow");
    sc.addEventListener("scroll", () => {
      const p = sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight);
      bar.style.setProperty("--p", p.toFixed(4));
      if (av2 && !reduce()) av2.style.translate = `0 ${Math.min(sc.scrollTop, 400) * 0.35}px`;
    }, { passive: true });
  }

  /* 可变字重（#varfont）：顶栏品牌名，鼠标附近的字母变粗 */
  function varfont(brand) {
    if (!brand || !once(brand, "varfont")) return;
    const tn = [...brand.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (!tn) return;
    const span = document.createElement("span");
    span.setAttribute("aria-label", tn.textContent);
    span.innerHTML = [...tn.textContent].map((c) => `<span class="owa-vf" aria-hidden="true">${c === " " ? "&nbsp;" : c}</span>`).join("");
    tn.replaceWith(span);
    brand.addEventListener("pointermove", (e) => $$(".owa-vf", brand).forEach((s) => { const r = s.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2)); s.style.setProperty("--w", Math.round(600 + 300 * Math.max(0, 1 - d / 40))); }));
    brand.addEventListener("pointerleave", () => $$(".owa-vf", brand).forEach((s) => s.style.removeProperty("--w")));
  }

  /* 按页面现有结构自动挂上 */
  function scan() {
    typing($(".hero .askbox textarea"));
    mark($(".band h2"), "正在工作");
    mark($(".lg-left h1"), "AI 同事");
    const hero = $(".hero");
    if (hero && once(hero, "grid") && !reduce()) hero.insertAdjacentHTML("afterbegin", '<div class="owa-grid" aria-hidden="true"><i></i></div>' + [12, 34, 58, 81].map((x, k) => `<i class="owa-meteor" aria-hidden="true" style="left:${x}%;animation-delay:${k * 1.3}s"></i>`).join(""));
    const lg = $(".lg-left");
    if (lg && !lg.querySelector(".owa-aurora") && !reduce()) { lg.insertAdjacentHTML("afterbegin", '<div class="owa-aurora" aria-hidden="true"><i></i><i></i><i></i><i></i></div><i class="owa-grain" aria-hidden="true"></i>'); dots(lg); feed(lg); }
    const band = $(".band");
    if (band && !band.querySelector(".owa-grain")) band.insertAdjacentHTML("afterbegin", '<i class="owa-grain" aria-hidden="true"></i>');
    marquee($(".sec2"));
    longPage($("#ex-scroll") || ($(".md-wrap") && $(".md-wrap").closest(".pbody")));
    $$(".keybox code, #dk-plain").forEach(scramble);
    const acc = $("[data-fx=integrate]");
    if (acc) beamDiagram(acc, acc.dataset.agent, acc.dataset.name);
    /* 标题逐字浮现只用在展示页（探索、智能体详情、登录），工作页标题直接显示；只在第一次进入时播，页内刷新、重试重画标题不再重播 */
    if (OWA.ready !== true && performance.now() - T0 < 1500) $$(".hero h1, .md-hero h1, .lg-left h1").forEach((h) => { if (once(h, "blur") && !h.querySelector(".owa-bt")) OWA.motion.blurIn(h); });
  }
  let pend = 0;
  new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; scan(); }); }).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("DOMContentLoaded", scan);
  setTimeout(scan, 0);
  return { scramble, dots, feed, marquee, beamDiagram, mark };
})();
