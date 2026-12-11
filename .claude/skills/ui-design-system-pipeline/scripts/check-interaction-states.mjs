#!/usr/bin/env node
/**
 * 原型交互状态巡检：能点的东西要有手型光标；块状的可点元素（列表行、卡片、菜单项）要有悬停样式。
 * 需要项目里装了 Playwright（playwright 或 @playwright/test），浏览器用本机 Chrome，没有就用 Playwright 自带的 Chromium。
 *
 *   node check-interaction-states.mjs                      # 扫原型目录下全部 .html
 *   node check-interaction-states.mjs --page settings      # 只扫文件路径含 settings 的页面
 *   node check-interaction-states.mjs --config path.json   # 指定配置文件（默认 design-check.config.json）
 *   node check-interaction-states.mjs --root path          # 指定项目根目录（默认当前目录）
 *
 * 做法：起一个本地静态服务（file:// 下读不到样式表规则），逐页打开，等进场动效播完；
 * 依次点开每个可见页签、配置里的「打开抽屉/弹窗」按钮，每个状态都扫一遍。
 * 「能点」的元素：button、a[href]、summary、带 role=button/tab/option/menuitem 的、tabindex=0 的、
 * 套着复选框的 label、页面脚本里 closest('…') 委托用到的选择器，以及直接绑了 click 的元素。
 * 有问题退出码 1，配置或依赖缺失退出码 2。
 */
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, relative, resolve, sep } from "node:path";

const args = process.argv.slice(2);
const argVal = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const ROOT = resolve(argVal("--root") ?? process.cwd());
const CONFIG_PATH = resolve(ROOT, argVal("--config") ?? "design-check.config.json");
const ONLY = argVal("--page") ?? "";

const DEFAULTS = {
  prototypeDir: "docs/design/prototype",
  previewFile: "docs/design/prototype/design-preview.html",
  ignoreDirs: ["node_modules", "shots"],
  interaction: {},
};
const IDEFAULTS = {
  pages: null, // 只扫这些页面（相对原型目录）；null 表示全部 .html
  ignorePages: [], // 跳过的页面（相对原型目录）
  ignoreSelectors: [], // 已核实不算问题的元素（容器委托、遮罩、品牌 logo 等）
  ignoreDelegated: [], // 脚本里 closest('…') 用到、但不是点击委托的选择器（如找外层容器的 "[id]"）
  openers: [], // 点一下会打开抽屉、弹窗、菜单的按钮，打开后再扫一遍，然后按 Esc 关掉
  urlQuery: "", // 打开页面时附加的查询串，如 "?as=admin"
  readyExpression: null, // 页面加载完成的判断（JS 表达式，为真才开始扫），如 "!window.App?.loading"
  settleMs: 800, // 每次打开、点击后等多久（让进场动效播完）
  viewport: [1440, 900],
};

if (!existsSync(CONFIG_PATH)) {
  console.error(`找不到配置文件 ${relative(ROOT, CONFIG_PATH) || CONFIG_PATH}`);
  process.exit(2);
}
const cfg = { ...DEFAULTS, ...JSON.parse(readFileSync(CONFIG_PATH, "utf8")) };
const icfg = { ...IDEFAULTS, ...cfg.interaction };
const protoRoot = join(ROOT, cfg.prototypeDir);
if (!existsSync(protoRoot)) {
  console.error(`找不到原型目录 ${cfg.prototypeDir}`);
  process.exit(2);
}

const require = createRequire(join(ROOT, "package.json"));
let chromium;
for (const mod of ["playwright", "@playwright/test"]) {
  try {
    ({ chromium } = require(mod));
    break;
  } catch {}
}
if (!chromium) {
  console.error(
    "项目里没有装 Playwright：npm i -D playwright（或 @playwright/test），再 npx playwright install chromium",
  );
  process.exit(2);
}

function walk(dir, exts) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return cfg.ignoreDirs.includes(e.name) ? [] : walk(p, exts);
    return exts.some((x) => e.name.endsWith(x)) ? [p] : [];
  });
}

// 页面脚本里 closest('…') 用到的选择器：点击委托在容器上，真正被点的是这些元素
const delegated = new Set();
for (const f of walk(protoRoot, [".js", ".html"])) {
  for (const m of readFileSync(f, "utf8").matchAll(/closest\(\s*(['"`])([^'"`]+)\1/g))
    if (!icfg.ignoreDelegated.includes(m[2])) delegated.add(m[2]);
}

const previewAbs = cfg.previewFile ? join(ROOT, cfg.previewFile) : null;
const pages = (icfg.pages ?? walk(protoRoot, [".html"]).map((f) => relative(protoRoot, f)))
  .map((p) => p.split(sep).join("/"))
  .filter((p) => !icfg.ignorePages.includes(p))
  .filter((p) => !previewAbs || resolve(protoRoot, p) !== resolve(previewAbs))
  .filter((p) => !ONLY || p.includes(ONLY))
  .sort();

const MIME = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};
// 服务根设为项目根：原型可能用相对路径引用产品代码里的字体等文件
const server = createServer((req, res) => {
  const f = join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  const type = MIME[extname(f)] ?? "application/octet-stream";
  res.writeHead(200, {
    "content-type": /^(text|application\/(javascript|json))/.test(type)
      ? `${type}; charset=utf-8`
      : type,
  });
  createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/${cfg.prototypeDir.replace(/^\/|\/$/g, "")}/`;

function scanInPage([delegatedSel, ignoreSel]) {
  const topSplit = (t) => {
    const out = [];
    let depth = 0;
    let buf = "";
    for (const c of t) {
      if (c === "(") depth++;
      if (c === ")") depth--;
      if (c === "," && !depth) {
        out.push(buf);
        buf = "";
      } else buf += c;
    }
    out.push(buf);
    return out;
  };
  const hoverBases = [];
  const walkRules = (rules) => {
    for (const r of rules) {
      if (r.cssRules && !r.selectorText) walkRules(r.cssRules);
      else if (r.selectorText?.includes(":hover"))
        for (const s of topSplit(r.selectorText)) {
          const i = s.indexOf(":hover");
          if (i > 0) hoverBases.push(s.slice(0, i).trim());
        }
    }
  };
  for (const sh of document.styleSheets) {
    try {
      walkRules(sh.cssRules);
    } catch {}
  }
  const safeMatches = (el, s) => {
    try {
      return el.matches(s);
    } catch {
      return false;
    }
  };
  const hasHover = (el) => hoverBases.some((b) => safeMatches(el, b));
  const intrinsic =
    "button,a[href],summary,label,[role=button],[role=tab],[role=option],[role=menuitem],[role=link],[tabindex='0'],tr";
  const candidates = [
    intrinsic,
    "[data-ics-click]",
    "[onclick]",
    ...delegatedSel.filter((s) => {
      try {
        document.querySelector(s);
        return true;
      } catch {
        return false;
      }
    }),
  ].join(",");
  const ctl = "button,input,select,textarea,a[href],[role=switch],[role=button],[role=checkbox]";
  const desc = (el) => {
    const cls =
      typeof el.className === "string" && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}`
        : "";
    const id = el.id ? `#${el.id}` : "";
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 16);
    return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` 「${text}」` : ""}`;
  };
  const vw = innerWidth * innerHeight;
  const out = [];
  for (const el of document.querySelectorAll(candidates)) {
    if (el === document.body || el === document.documentElement) continue;
    if (el.closest("[hidden],[inert],[aria-hidden='true']")) continue;
    if (ignoreSel.some((s) => safeMatches(el, s) || el.closest(s))) continue;
    if (el.matches("input,select,textarea,:disabled,[aria-disabled='true'],svg *")) continue;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const isIntrinsic = el.matches(intrinsic);
    // 纯说明文字的 label：不包着、也不指向复选框或单选
    if (el.matches("label")) {
      const target = el.htmlFor ? document.getElementById(el.htmlFor) : el.querySelector("input");
      if (!target?.matches("input[type=checkbox],input[type=radio]")) continue;
    }
    // 表格行：只有被脚本处理点击（直接绑定或委托）的才算可点
    if (
      el.matches("tr") &&
      !el.matches("[data-ics-click],[onclick],[tabindex='0']") &&
      !delegatedSel.some((s) => safeMatches(el, s))
    )
      continue;
    // 委托点击的容器：本身不是控件，里面又有真正的控件或很大，点击目标是里面的元素
    if (!isIntrinsic && (el.querySelector(ctl) || rect.width * rect.height > vw * 0.4)) continue;
    const cs = getComputedStyle(el);
    if (cs.pointerEvents === "none" || cs.visibility === "hidden") continue;
    if (
      [
        "grab",
        "grabbing",
        "not-allowed",
        "crosshair",
        "move",
        "col-resize",
        "row-resize",
        "help",
        "text",
        "zoom-in",
      ].includes(cs.cursor)
    )
      continue;
    const issues = [];
    if (cs.cursor !== "pointer") issues.push(`没有手型光标（${cs.cursor}）`);
    const block =
      ["block", "flex", "grid", "table-row", "list-item"].includes(cs.display) && rect.width > 160;
    if (block && !el.matches("button,[role=tab],summary,label,a[href]") && !hasHover(el))
      issues.push("没有悬停样式");
    if (issues.length) out.push(`${desc(el)}：${issues.join("、")}`);
  }
  return [...new Set(out)];
}

let browser;
try {
  browser = await chromium.launch({ headless: true, channel: "chrome" });
} catch {
  browser = await chromium.launch({ headless: true });
}
const page = await browser.newPage({
  viewport: { width: icfg.viewport[0], height: icfg.viewport[1] },
});
// 记下直接绑了点击的元素
await page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (["click", "pointerdown", "mousedown"].includes(type) && this instanceof Element)
      this.setAttribute("data-ics-click", "");
    return add.call(this, type, ...rest);
  };
});
const settle = async () => {
  await page.waitForTimeout(150);
  if (icfg.readyExpression)
    await page.waitForFunction(icfg.readyExpression, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(icfg.settleMs);
};
const scan = () => page.evaluate(scanInPage, [[...delegated], icfg.ignoreSelectors]);

const report = {};
for (const p of pages) {
  const found = new Set();
  try {
    await page.goto(base + p + icfg.urlQuery, { waitUntil: "load" });
    await settle();
    for (const x of await scan()) found.add(x);
    const tabs = page.locator("[role=tab]:visible");
    const n = await tabs.count();
    for (let i = 0; i < n; i++) {
      try {
        await tabs.nth(i).click({ timeout: 1500 });
        await settle();
        for (const x of await scan()) found.add(x);
      } catch {}
    }
    for (const opener of icfg.openers) {
      try {
        const b = page.locator(`${opener}:visible`).first();
        if (!(await b.count())) continue;
        await b.click({ timeout: 1500 });
        await settle();
        for (const x of await scan()) found.add(x);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
      } catch {}
    }
  } catch (e) {
    found.add(`页面打不开：${e.message.split("\n")[0]}`);
  }
  if (found.size) report[p] = [...found];
}
await browser.close();
server.close();

const total = Object.values(report).reduce((a, l) => a + l.length, 0);
for (const [p, list] of Object.entries(report)) {
  console.log(`\n${p}`);
  for (const x of list) console.log(`  - ${x}`);
}
console.log(
  total
    ? `\n扫了 ${pages.length} 页，${Object.keys(report).length} 页共 ${total} 处缺少交互反馈。已核实不算问题的，加进配置 interaction.ignoreSelectors。`
    : `扫了 ${pages.length} 页，能点的元素都有手型光标和悬停样式。`,
);
process.exitCode = total ? 1 : 0;
