import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * 设计令牌的可读性底线:正文对比度 ≥4.5:1,主文字 ≥7:1;主按钮(橙底白字,与 maas-api 原型同一套)≥4.5:1。
 * 浅色与深色主题都要过线。读的是 globals.css 的原文,改色值时这里会先红 —— 原型审查时灰绿标签就是 4.34 没过线。
 */
const css = readFileSync(fileURLToPath(new URL("../globals.css", import.meta.url)), "utf8");

function rootVars(selector = ":root"): Record<string, string> {
  const esc = selector.replace(/[[\]"]/g, (c) => `\\${c}`);
  const block = css.match(new RegExp(`${esc}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  const vars: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) {
    if (name && value) vars[name] = value;
  }
  return vars;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe.each([
  ["浅色", ":root"],
  ["深色", ':root[data-theme="dark"]'],
])("设计令牌(%s)", (_, selector) => {
  const v = rootVars(selector);
  const pair = (fg: string, bg: string) => {
    const [a, b] = [v[fg], v[bg]];
    expect(a, `缺少 --${fg}`).toBeDefined();
    expect(b, `缺少 --${bg}`).toBeDefined();
    return contrast(a ?? "#000000", b ?? "#000000");
  };

  it("主文字在底色上 ≥7:1", () => {
    expect(pair("foreground", "background")).toBeGreaterThanOrEqual(7);
  });

  it("次要文字在底色与卡片上都 ≥4.5:1", () => {
    expect(pair("muted-foreground", "background")).toBeGreaterThanOrEqual(4.5);
    expect(pair("muted-foreground", "card")).toBeGreaterThanOrEqual(4.5);
  });

  it("状态标签的文字在各自浅底上 ≥4.5:1", () => {
    expect(pair("success-text", "success-soft")).toBeGreaterThanOrEqual(4.5);
    expect(pair("warning-text", "warning-soft")).toBeGreaterThanOrEqual(4.5);
    expect(pair("destructive", "destructive-soft")).toBeGreaterThanOrEqual(4.5);
  });

  it("主按钮文字 ≥4.5:1", () => {
    expect(pair("primary-foreground", "primary")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("主题", () => {
  it('有深色主题(<html data-theme="dark">),不用 .dark 类', () => {
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{/);
    expect(css).not.toMatch(/\.dark\s*\{/);
  });
});
