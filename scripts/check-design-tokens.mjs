#!/usr/bin/env node
/**
 * 核对 DESIGN.md、原型、代码三方的设计取值是否一致。
 *
 *   node scripts/check-design-tokens.mjs          # 只检查，有不一致时退出码 1
 *   node scripts/check-design-tokens.mjs --write  # 先按 DESIGN.md 重新生成预览页的参数块，再检查
 *
 * 检查四件事：
 *   1. 原型（docs/design/prototype 下的 html/css/js）里出现的每个颜色，都在 DESIGN.md 的 colors 里；
 *   2. 原型里出现的每个字号，都在 DESIGN.md 的 typography 里（移动端展示板等原型工具除外，见 PROTOTYPE_ONLY_SIZES）；
 *   3. src/app/globals.css 里与规范对应的颜色变量，取值和 DESIGN.md 一致（对照表见 CODE_TOKEN_MAP，同名变量自动对照）；
 *      深色主题 :root[data-theme="dark"] 与 DESIGN.md colors.dark 同样逐个对照；
 *   5. 产品代码（src）类名里不写死色值，其余地方出现的颜色、text-[Npx] 字号、圆角都在 DESIGN.md 里；
 *   6. 原型与代码的圆角在规范档位里（胶囊用全圆角），文案不出现「暂无」「确定」按钮「机器人」；
 *   4. 预览页 design-preview.html 的参数块与 DESIGN.md 同步。
 *
 * DESIGN.md 开头的 YAML 只用到「键: 值」和缩进嵌套，这里用一个小解析器读，不引入依赖。
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PROTO = join(ROOT, "docs/design/prototype");
const PREVIEW = join(PROTO, "design-preview.html");
const WRITE = process.argv.includes("--write");

/** 只在原型工具（移动端展示板的标题和说明、原型目录页）里出现、不属于产品界面的字号 */
const PROTOTYPE_ONLY_SIZES = new Set(["34px"]);

/** globals.css 变量 → DESIGN.md colors 键 */
const CODE_TOKEN_MAP = {
  "--background": "canvas",
  "--foreground": "ink",
  "--card": "surface",
  "--popover": "surface",
  "--primary": "primary",
  "--primary-foreground": "on-primary",
  "--brand": "brand",
  "--secondary": "control-groove",
  "--muted": "surface-hover",
  "--muted-foreground": "muted",
  "--accent": "surface-hover",
  "--destructive": "error",
  "--destructive-soft": "error-soft",
  "--success": "success",
  "--success-soft": "success-soft",
  "--success-text": "success-text",
  "--warning": "warning",
  "--warning-soft": "warning-soft",
  "--warning-text": "warning-text",
  "--border": "line",
  "--line-soft": "line-soft",
  "--band": "band",
  "--fresh": "fresh",
  "--user-bubble": "user-bubble",
  "--input": "control-border",
  "--ring": "ring",
  "--sidebar": "canvas",
  "--sidebar-active": "surface",
};
/** 与 DESIGN.md 同名的变量（--surface-panel、--diff-add…）自动对照，无需逐个列出 */

function parseFrontMatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) throw new Error("DESIGN.md 开头没有 --- 包起来的参数块");
  const root = {};
  const stack = [{ indent: -1, obj: root }];
  for (const raw of m[1].split("\n")) {
    const line = raw.replace(/\s+#.*$/, "");
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const indent = line.match(/^ */)[0].length;
    const kv = line.trim().match(/^([^:]+):\s*(.*)$/);
    if (!kv) continue;
    while (stack.at(-1).indent >= indent) stack.pop();
    const parent = stack.at(-1).obj;
    const key = kv[1].trim();
    const val = kv[2].trim();
    if (val === "") {
      parent[key] = {};
      stack.push({ indent, obj: parent[key] });
    } else {
      parent[key] = val.replace(/^"(.*)"$/, "$1");
    }
  }
  return root;
}

function flatten(obj, prefix = "") {
  const out = {};
  for (const [k, v] of Object.entries(obj ?? {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "object") Object.assign(out, flatten(v, key));
    else out[key] = v;
  }
  return out;
}

function walk(dir, ext = /\.(html|css|js)$/) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "shots" || e.name === "node_modules" ? [] : walk(p, ext);
    return ext.test(e.name) ? [p] : [];
  });
}

const tokens = parseFrontMatter(readFileSync(join(ROOT, "DESIGN.md"), "utf8"));
const colors = flatten(tokens.colors);
const colorSet = new Set(Object.values(colors).map((v) => v.toUpperCase()));
const sizeSet = new Set(Object.values(tokens.typography ?? {}).map((t) => t.fontSize));
const radiusNames = new Set(Object.keys(tokens.rounded ?? {}));
const radiusPx = new Set(Object.values(tokens.rounded ?? {}).map((v) => Number.parseFloat(v)));
/** 圆角的例外：用户气泡的小尾巴（DESIGN.md「形状」） */
const RADIUS_SHAPES = new Set(["14px 14px 4px 14px", "18px 18px 6px 18px"]);
/** 原型里展示用的手机外框（不属于产品） */
const PROTOTYPE_ONLY_RADIUS_LINE = /^\.(phone|scr)\{/;
/** 文案规范（DESIGN.md「文案」）：不写「暂无」、按钮不写「确定」、不说「机器人」（外部产品名如「飞书机器人」除外） */
function copyProblems(line) {
  const out = [];
  if (line.includes("暂无")) out.push("文案「暂无…」改成「还没有…」");
  if (/>\s*确定\s*</.test(line) || /["'`]确定["'`]/.test(line))
    out.push("按钮不写「确定」，写说明结果的动词短语");
  if (/(?<!飞书|钉钉|企业微信)机器人/.test(line)) out.push("用「智能体」，不说「机器人」");
  return out;
}

if (WRITE) {
  const data = {
    colors,
    typography: tokens.typography,
    rounded: tokens.rounded,
    spacing: Object.fromEntries(
      Object.entries(flatten(tokens.spacing)).filter(([, v]) => /px$/.test(v)),
    ),
  };
  const html = readFileSync(PREVIEW, "utf8");
  const next = html.replace(
    /(\/\* TOKENS:BEGIN[^\n]*\*\/\n)[\s\S]*?(\n\/\* TOKENS:END \*\/)/,
    `$1const TOKENS = ${JSON.stringify(data, null, 2)};$2`,
  );
  writeFileSync(PREVIEW, next);
}

const problems = [];

// 1、2：原型颜色与字号
for (const file of walk(PROTO)) {
  const rel = relative(ROOT, file);
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const c of line.match(/#[0-9A-Fa-f]{6}\b/g) ?? []) {
        if (!colorSet.has(c.toUpperCase()))
          problems.push(`${rel}:${i + 1} 颜色 ${c} 不在 DESIGN.md 里`);
      }
      for (const [, size] of line.matchAll(/font-size:\s*([\d.]+px)/g)) {
        if (!sizeSet.has(size) && !PROTOTYPE_ONLY_SIZES.has(size)) {
          problems.push(`${rel}:${i + 1} 字号 ${size} 不在 DESIGN.md 的字号层级里`);
        }
      }
      if (!PROTOTYPE_ONLY_RADIUS_LINE.test(line.trim())) {
        for (const [, raw] of line.matchAll(/border-radius:\s*([^;}"`]+)/g)) {
          const v = raw.trim();
          if (v === "999px" || v === "50%" || RADIUS_SHAPES.has(v)) continue;
          const bad = (v.match(/[\d.]+px/g) ?? []).filter(
            (x) => !radiusPx.has(Number.parseFloat(x)),
          );
          if (bad.length)
            problems.push(`${rel}:${i + 1} 圆角 ${v} 不在 DESIGN.md 的圆角档位里（胶囊用 999px）`);
        }
      }
      if (!rel.endsWith("design-preview.html"))
        for (const c of copyProblems(line)) problems.push(`${rel}:${i + 1} ${c}`);
    });
}

// 3：代码颜色变量（浅色 :root 对 colors 顶层；深色 :root[data-theme="dark"] 对 colors.dark）
const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
const lightKeys = Object.keys(colors).filter((k) => !k.includes("."));
function checkBlock(label, block, pick) {
  const sameName = Object.fromEntries(
    lightKeys
      .filter(
        (k) =>
          new RegExp(`\\s--${k}:`).test(block) &&
          !(`--${k}` in CODE_TOKEN_MAP) &&
          !Object.values(CODE_TOKEN_MAP).includes(k),
      )
      .map((k) => [`--${k}`, k]),
  );
  for (const [cssVar, key] of Object.entries({ ...CODE_TOKEN_MAP, ...sameName })) {
    const m = block.match(new RegExp(`\\s${cssVar}:\\s*(#[0-9a-fA-F]{6})`));
    const want = pick(key)?.toUpperCase();
    if (!m) problems.push(`globals.css ${label} 缺少 ${cssVar}（对应 DESIGN.md colors.${key}）`);
    else if (m[1].toUpperCase() !== want) {
      problems.push(`globals.css ${label} ${cssVar} = ${m[1]}，DESIGN.md 对应值 = ${want}`);
    }
  }
}
checkBlock("浅色", css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "", (k) => colors[k]);
const darkBlock = css.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)?.[1];
if (darkBlock) checkBlock("深色", darkBlock, (k) => colors[`dark.${k}`]);
else
  problems.push('globals.css 缺少深色主题 :root[data-theme="dark"]（对应 DESIGN.md colors.dark）');

// 5：产品代码——类名里不写色值；其余地方（SVG、头像数据、独立出错页）出现的颜色必须在规范里
for (const file of walk(join(ROOT, "src"), /\.(tsx?|css)$/).filter(
  (f) => !/__tests__|\.test\./.test(f),
)) {
  const rel = relative(ROOT, file);
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const m of line.matchAll(/[a-z]+-\[#[0-9A-Fa-f]{3,6}\]/g)) {
        problems.push(`${rel}:${i + 1} 类名 ${m[0]} 写死了色值，改用颜色名（见 globals.css）`);
      }
      for (const c of line.match(/#[0-9A-Fa-f]{6}\b/g) ?? []) {
        if (!colorSet.has(c.toUpperCase()))
          problems.push(`${rel}:${i + 1} 颜色 ${c} 不在 DESIGN.md 里`);
      }
      // 圆角类名只查组件代码（.ts/.tsx），样式文件里的注释会出现单词 rounded
      const radiusClasses = /\.tsx?$/.test(file)
        ? line.matchAll(
            /(?<![\w[-])rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee))?(?:-([a-z0-9]+)|-\[([^\]]+)\])?(?![\w[-])/g,
          )
        : [];
      for (const m of radiusClasses) {
        const [whole, name, arb] = m;
        if (
          arb !== undefined
            ? !["14px_14px_4px_14px", "inherit"].includes(arb)
            : name === undefined || !(radiusNames.has(name) || name === "none")
        ) {
          problems.push(
            `${rel}:${i + 1} 圆角 ${whole} 不在规范档位里，用 rounded-{${[...radiusNames].join("|")}}`,
          );
        }
      }
      if (!/^\s*(\/\/|\*|\/\*)/.test(line))
        for (const c of copyProblems(line)) problems.push(`${rel}:${i + 1} ${c}`);
      // 动效：Tailwind v4 的 translate-/scale-/rotate- 改的是独立属性，不是 transform；
      // 过渡列表只写了 transform（或 colors 之类）时，上浮、按下缩放、图标旋转会瞬间跳变，不丝滑
      if (/\.tsx?$/.test(file)) {
        const moves = [...line.matchAll(/:-?(translate|scale|rotate)-/g)].map((m) => m[1]);
        const tr = line.match(
          /(?<![\w-])transition(-[a-z]+|-\[[^\]]+\])?(?![\w-])|\[transition:[^\]]+\]/,
        );
        if (
          moves.length &&
          tr &&
          !["transition", "transition-all", "transition-transform"].includes(tr[0])
        )
          for (const p of new Set(moves))
            if (!tr[0].includes(p))
              problems.push(
                `${rel}:${i + 1} 用了 ${p}-* 但过渡 ${tr[0]} 不含 ${p}，动作会瞬间跳变（v4 里 ${p} 是独立属性，不是 transform）`,
              );
      }
      for (const [, size] of line.matchAll(/text-\[([\d.]+px)\]/g)) {
        if (!sizeSet.has(size))
          problems.push(`${rel}:${i + 1} 字号 ${size} 不在 DESIGN.md 的字号层级里`);
      }
    });
}

// 4：预览页参数块
const preview = readFileSync(PREVIEW, "utf8");
for (const [k, v] of Object.entries(colors)) {
  if (!preview.includes(`"${k}": "${v}"`)) {
    problems.push(`design-preview.html 的参数块没有 colors.${k}，运行 --write 重新生成`);
    break;
  }
}

const n = (o) => Object.keys(flatten(o ?? {})).length;
console.log(
  `DESIGN.md：${Object.keys(colors).length} 个颜色、${Object.keys(tokens.typography ?? {}).length} 个字号层级、${n(tokens.rounded)} 档圆角、${Object.keys(tokens.components ?? {}).length} 个组件`,
);
if (problems.length) {
  console.log(`\n发现 ${problems.length} 处不一致：`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("原型、预览页、代码颜色变量、产品代码都与 DESIGN.md 一致。");
