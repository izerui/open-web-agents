#!/usr/bin/env node
/**
 * 通用设计规范检查：核对 DESIGN.md、原型、产品代码三方的设计取值是否一致。
 * 不依赖任何 npm 包，所有路径和规则从配置文件读（默认 design-check.config.json）。
 *
 *   node check-design-tokens.mjs                         # 只检查，有不一致时退出码 1
 *   node check-design-tokens.mjs --write                 # 先按 DESIGN.md 重写预览页的参数块，再检查
 *   node check-design-tokens.mjs --init-preview          # 预览页不存在时，从模板生成一份
 *   node check-design-tokens.mjs --config path/to.json   # 指定配置文件
 *   node check-design-tokens.mjs --root path/to/project  # 指定项目根目录（默认当前目录）
 *
 * 检查项（配置里对应路径为空就跳过）：
 *   1. 原型里的每个 #RRGGBB 颜色都在 DESIGN.md 的 colors 里
 *   2. 原型里的每个 font-size 都在 typography 的 fontSize 里
 *   3. 原型里的 border-radius 落在 rounded 档位里
 *   4. 代码 token 文件（如 globals.css）里的颜色变量与 DESIGN.md 同值
 *   5. 产品代码：不写死色值（Tailwind 的 bg-[#…]）、颜色/字号/圆角都在规范里
 *   6. 文案规则（正则 + 提示语，可配置）
 *   7. 预览页参数块与 DESIGN.md 同步
 *
 * DESIGN.md 开头的 YAML 只用到「键: 值」和缩进嵌套，这里用一个小解析器读。
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const argVal = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const ROOT = resolve(argVal("--root") ?? process.cwd());
const CONFIG_PATH = resolve(ROOT, argVal("--config") ?? "design-check.config.json");
const WRITE = args.includes("--write");
const INIT_PREVIEW = args.includes("--init-preview");
const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

const DEFAULTS = {
  designFile: "DESIGN.md",
  prototypeDir: "docs/design/prototype",
  previewFile: "docs/design/prototype/design-preview.html",
  prototypeExts: [".html", ".css", ".js"],
  codeDirs: ["src"],
  codeExts: [".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte", ".css", ".scss"],
  ignoreDirs: ["node_modules", ".next", "dist", "build", "shots", "__tests__"],
  ignoreFilePatterns: ["\\.test\\.", "\\.spec\\."],
  tokenCssFile: "src/app/globals.css",
  tokenCssSelector: ":root",
  tokenCssMap: {},
  tokenCssAutoMatchSameName: true,
  tailwind: true,
  extraFontSizes: [],
  extraRadiusValues: ["999px", "9999px", "50%"],
  extraRoundedArbitrary: ["inherit"],
  prototypeIgnoreLinePatterns: [],
  copyRules: [],
};

if (!existsSync(CONFIG_PATH)) {
  console.error(`找不到配置文件 ${relative(ROOT, CONFIG_PATH) || CONFIG_PATH}`);
  console.error(
    `复制一份模板：cp ${join(SKILL_DIR, "assets/design-check.config.example.json")} ${CONFIG_PATH}`,
  );
  process.exit(2);
}
const cfg = { ...DEFAULTS, ...JSON.parse(readFileSync(CONFIG_PATH, "utf8")) };
const at = (p) => (p ? join(ROOT, p) : null);

function parseFrontMatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) throw new Error(`${cfg.designFile} 开头没有 --- 包起来的参数块`);
  const root = {};
  const stack = [{ indent: -1, obj: root }];
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.replace(/\s+#(?![0-9A-Fa-f]{3,8}\b).*$/, "");
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const indent = line.match(/^ */)[0].length;
    const kv = line.trim().match(/^([^:]+):\s*(.*)$/);
    if (!kv) continue;
    while (stack.at(-1).indent >= indent) stack.pop();
    const parent = stack.at(-1).obj;
    const key = kv[1].trim().replace(/^"(.*)"$/, "$1");
    const val = kv[2].trim();
    if (val === "") {
      parent[key] = {};
      stack.push({ indent, obj: parent[key] });
    } else {
      parent[key] = val.replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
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

const ignoreFile = cfg.ignoreFilePatterns.map((p) => new RegExp(p));
function walk(dir, exts) {
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return cfg.ignoreDirs.includes(e.name) ? [] : walk(p, exts);
    if (!exts.some((x) => e.name.endsWith(x))) return [];
    return ignoreFile.some((r) => r.test(p)) ? [] : [p];
  });
}

const designPath = at(cfg.designFile);
if (!existsSync(designPath)) {
  console.error(`找不到 ${cfg.designFile}`);
  process.exit(2);
}
const tokens = parseFrontMatter(readFileSync(designPath, "utf8"));
const colors = flatten(tokens.colors);
const colorSet = new Set(Object.values(colors).map((v) => String(v).toUpperCase()));
const sizeSet = new Set([
  ...Object.values(tokens.typography ?? {})
    .map((t) => t?.fontSize)
    .filter(Boolean),
  ...cfg.extraFontSizes,
]);
const radiusNames = new Set(Object.keys(tokens.rounded ?? {}));
const radiusPx = new Set(Object.values(tokens.rounded ?? {}).map((v) => Number.parseFloat(v)));
const extraRadius = new Set(cfg.extraRadiusValues);
const protoIgnore = cfg.prototypeIgnoreLinePatterns.map((p) => new RegExp(p));
const copyRules = cfg.copyRules.map((r) => ({ re: new RegExp(r.pattern), message: r.message }));
const copyProblems = (line) => copyRules.filter((r) => r.re.test(line)).map((r) => r.message);

const previewPath = at(cfg.previewFile);
const previewData = () => ({
  colors,
  typography: tokens.typography ?? {},
  rounded: tokens.rounded ?? {},
  spacing: Object.fromEntries(
    Object.entries(flatten(tokens.spacing)).filter(([, v]) => /px$/.test(v)),
  ),
  meta: { name: tokens.name ?? "", description: tokens.description ?? "" },
});
const TOKEN_BLOCK = /(\/\* TOKENS:BEGIN[^\n]*\*\/\n)[\s\S]*?(\n\/\* TOKENS:END \*\/)/;

if (INIT_PREVIEW && previewPath && !existsSync(previewPath)) {
  const tpl = readFileSync(join(SKILL_DIR, "assets/design-preview.template.html"), "utf8");
  writeFileSync(
    previewPath,
    tpl.replace(TOKEN_BLOCK, `$1const TOKENS = ${JSON.stringify(previewData(), null, 2)};$2`),
  );
  console.log(`已生成预览页 ${cfg.previewFile}`);
}
if (WRITE && previewPath && existsSync(previewPath)) {
  const html = readFileSync(previewPath, "utf8");
  if (!TOKEN_BLOCK.test(html))
    console.warn(`${cfg.previewFile} 里没有 /* TOKENS:BEGIN */ … /* TOKENS:END */ 标记，跳过重写`);
  else
    writeFileSync(
      previewPath,
      html.replace(TOKEN_BLOCK, `$1const TOKENS = ${JSON.stringify(previewData(), null, 2)};$2`),
    );
}

const problems = [];
const isPreview = (file) => previewPath && resolve(file) === resolve(previewPath);

// 1–3、6：原型
// 预览页只展示参数，自身的外框样式不属于产品，不参与 1–3、6（它由第 7 项单独核对）
for (const file of walk(at(cfg.prototypeDir), cfg.prototypeExts).filter((f) => !isPreview(f))) {
  const rel = relative(ROOT, file);
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (protoIgnore.some((r) => r.test(line.trim()))) return;
      for (const c of line.match(/#[0-9A-Fa-f]{6}\b/g) ?? [])
        if (!colorSet.has(c.toUpperCase()))
          problems.push(`${rel}:${i + 1} 颜色 ${c} 不在 ${cfg.designFile} 里`);
      for (const [, size] of line.matchAll(/font-size:\s*([\d.]+px)/g))
        if (!sizeSet.has(size)) problems.push(`${rel}:${i + 1} 字号 ${size} 不在字号层级里`);
      if (radiusPx.size)
        for (const [, raw] of line.matchAll(/border-radius:\s*([^;}"`]+)/g)) {
          const v = raw.trim();
          if (extraRadius.has(v)) continue;
          const bad = (v.match(/[\d.]+px/g) ?? []).filter(
            (x) => !radiusPx.has(Number.parseFloat(x)),
          );
          if (bad.length) problems.push(`${rel}:${i + 1} 圆角 ${v} 不在圆角档位里`);
        }
      for (const c of copyProblems(line)) problems.push(`${rel}:${i + 1} ${c}`);
    });
}

// 4：代码 token 文件
const tokenCss = at(cfg.tokenCssFile);
if (tokenCss && existsSync(tokenCss)) {
  const css = readFileSync(tokenCss, "utf8");
  const sel = cfg.tokenCssSelector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = css.match(new RegExp(`${sel}\\s*\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
  const mapped = new Set(Object.values(cfg.tokenCssMap));
  const sameName = cfg.tokenCssAutoMatchSameName
    ? Object.fromEntries(
        Object.keys(colors)
          .filter((k) => !k.includes(".") && !mapped.has(k) && new RegExp(`\\s--${k}:`).test(block))
          .map((k) => [`--${k}`, k]),
      )
    : {};
  for (const [cssVar, key] of Object.entries({ ...cfg.tokenCssMap, ...sameName })) {
    const m = block.match(new RegExp(`\\s${cssVar}:\\s*(#[0-9a-fA-F]{6})`));
    const want = colors[key]?.toUpperCase();
    if (!want) problems.push(`配置里 ${cssVar} 对应的 colors.${key} 在 ${cfg.designFile} 里不存在`);
    else if (!m) problems.push(`${cfg.tokenCssFile} 缺少 ${cssVar}（对应 colors.${key}）`);
    else if (m[1].toUpperCase() !== want)
      problems.push(`${cfg.tokenCssFile} ${cssVar} = ${m[1]}，colors.${key} = ${want}`);
  }
} else if (cfg.tokenCssFile) {
  problems.push(`找不到代码 token 文件 ${cfg.tokenCssFile}（不需要就在配置里设为 null）`);
}

// 5、6：产品代码
const roundedRe =
  /(?<![\w[-])rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee))?(?:-([a-z0-9]+)|-\[([^\]]+)\])?(?![\w[-])/g;
for (const dir of cfg.codeDirs ?? []) {
  for (const file of walk(at(dir), cfg.codeExts)) {
    const rel = relative(ROOT, file);
    const isComponent = /\.(tsx?|jsx?|vue|svelte)$/.test(file);
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (cfg.tailwind)
          for (const m of line.matchAll(/[a-z]+-\[#[0-9A-Fa-f]{3,8}\]/g))
            problems.push(`${rel}:${i + 1} 类名 ${m[0]} 写死了色值，改用颜色名`);
        for (const c of line.match(/#[0-9A-Fa-f]{6}\b/g) ?? [])
          if (!colorSet.has(c.toUpperCase()))
            problems.push(`${rel}:${i + 1} 颜色 ${c} 不在 ${cfg.designFile} 里`);
        if (cfg.tailwind && isComponent && radiusNames.size)
          for (const [whole, name, arb] of line.matchAll(roundedRe)) {
            const ok =
              arb !== undefined
                ? cfg.extraRoundedArbitrary.includes(arb)
                : name !== undefined && (radiusNames.has(name) || name === "none");
            if (!ok)
              problems.push(
                `${rel}:${i + 1} 圆角 ${whole} 不在档位里，用 rounded-{${[...radiusNames].join("|")}}`,
              );
          }
        if (cfg.tailwind)
          for (const [, size] of line.matchAll(/text-\[([\d.]+px)\]/g))
            if (!sizeSet.has(size)) problems.push(`${rel}:${i + 1} 字号 ${size} 不在字号层级里`);
        if (!/^\s*(\/\/|\*|\/\*)/.test(line))
          for (const c of copyProblems(line)) problems.push(`${rel}:${i + 1} ${c}`);
      });
  }
}

// 7：预览页参数块
if (previewPath && existsSync(previewPath)) {
  const preview = readFileSync(previewPath, "utf8");
  for (const [k, v] of Object.entries(colors))
    if (!preview.includes(`"${k}": "${v}"`)) {
      problems.push(`${cfg.previewFile} 的参数块没有 colors.${k}，加 --write 重新生成`);
      break;
    }
} else if (cfg.previewFile) {
  problems.push(`找不到预览页 ${cfg.previewFile}，加 --init-preview 生成`);
}

const count = (o) => Object.keys(flatten(o ?? {})).length;
console.log(
  `${cfg.designFile}：${Object.keys(colors).length} 个颜色、${Object.keys(tokens.typography ?? {}).length} 个字号层级、${count(tokens.rounded)} 档圆角、${Object.keys(tokens.components ?? {}).length} 个组件`,
);
if (problems.length) {
  console.log(`\n发现 ${problems.length} 处不一致：`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("原型、预览页、代码 token、产品代码都与规范一致。");
