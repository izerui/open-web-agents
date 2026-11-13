import { modelSetupMissing } from "@/features/builder/model-setup";
import { describe, expect, it } from "vitest";

const m = (id: string, available = true) => ({ id, available });

describe("modelSetupMissing:平台还没配好可用的模型(对话页、设计器、试聊据此提示)", () => {
  it("目录还没读到、或读失败时不下结论", () => {
    expect(modelSetupMissing(null)).toBe(false);
    expect(modelSetupMissing({ models: [], aliases: null, failed: true })).toBe(false);
  });

  it("一个模型都没有、或都不可用(没 Key、提供者停用):缺", () => {
    expect(modelSetupMissing({ models: [], aliases: null })).toBe(true);
    expect(modelSetupMissing({ models: [m("a", false)], aliases: { sonnet: "a" } })).toBe(true);
  });

  it("有可用模型但默认路由(别名映射)没设:缺 —— 智能体默认按别名选模型", () => {
    expect(modelSetupMissing({ models: [m("a")], aliases: null })).toBe(true);
  });

  it("有可用模型、设了默认路由:不缺", () => {
    expect(modelSetupMissing({ models: [m("a")], aliases: { sonnet: "a" } })).toBe(false);
  });
});
