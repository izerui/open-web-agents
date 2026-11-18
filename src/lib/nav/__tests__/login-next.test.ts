import { describe, expect, it } from "vitest";
import { loginHref, safeNext } from "../login-next";

describe("safeNext:登录后回哪,只认站内路径", () => {
  it.each([
    ["/agents/abc?tab=x", "/agents/abc?tab=x"],
    ["/chat?session=s1", "/chat?session=s1"],
    ["/", "/"],
    ["/agents/%E4%B8%AD", "/agents/%E4%B8%AD"],
  ])("站内路径原样:%s", (raw, want) => expect(safeNext(raw)).toBe(want));

  it.each([
    [null],
    [undefined],
    [""],
    ["https://evil.com"],
    ["//evil.com"],
    ["/\\evil.com"],
    ["/\t/evil.com"],
    ["javascript:alert(1)"],
    ["agents"],
    ["/login"],
    ["/login?next=/x"],
    ["/中文"],
    ["/a b\u00e9"],
  ])("不安全或无意义的退回首页:%s", (raw) => expect(safeNext(raw)).toBe("/"));
});

describe("loginHref", () => {
  it("带上原页面", () => {
    expect(loginHref("/chat?session=s1")).toBe("/login?next=%2Fchat%3Fsession%3Ds1");
  });
  it("首页或不安全的不带 next", () => {
    expect(loginHref("/")).toBe("/login");
    expect(loginHref(null)).toBe("/login");
    expect(loginHref("//evil.com")).toBe("/login");
  });
});
