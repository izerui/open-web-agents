import { describe, expect, it } from "vitest";
import {
  extractSecretsToVariables,
  findHardcodedSecrets,
  looksLikeToken,
  secretSpotText,
} from "../mcp-secrets";

const base = { systemPrompt: "p", model: "sonnet" as const };

describe("looksLikeToken", () => {
  it("常见令牌前缀与长随机串算;包名、普通词、变量引用不算", () => {
    for (const v of [
      "sk-abc",
      "ghp_x",
      "xoxb-1-2",
      "AKIAIOSFODNN7EXAMPLE",
      "a1B2c3D4e5F6g7H8i9J0k1L2",
    ]) {
      expect(looksLikeToken(v)).toBe(true);
    }
    for (const v of [
      "@modelcontextprotocol/server-github",
      "server-filesystem-extra-long-name",
      "-y",
      "cn-hangzhou",
      "{{API_KEY}}",
      "Bearer {{API_KEY}}",
    ]) {
      expect(looksLikeToken(v)).toBe(false);
    }
  });
});

describe("findHardcodedSecrets", () => {
  it("认出环境变量、地址参数、地址里的密码、启动参数里写死的密钥", () => {
    const spots = findHardcodedSecrets([
      {
        name: "gh",
        type: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-github", "--token", "abc", "--api-key=xyz"],
        env: { GITHUB_TOKEN: "ghp_123", REGION: "cn", KEY_REF: "{{GH}}" },
      },
      { name: "feishu", type: "http", url: "https://u:pw@mcp.feishu.cn/sse?token=t1&lang=zh" },
    ]);
    expect(spots.map((s) => [s.server, s.where, s.key])).toEqual([
      ["gh", "env", "GITHUB_TOKEN"],
      ["gh", "args", "token"],
      ["gh", "args", "api-key"],
      ["feishu", "url-userinfo", "password"],
      ["feishu", "url-query", "token"],
    ]);
    expect(secretSpotText(spots[0] as (typeof spots)[number])).toBe(
      "MCP「gh」的环境变量 GITHUB_TOKEN",
    );
  });

  it("已经写成变量的、普通配置不算", () => {
    expect(
      findHardcodedSecrets([
        {
          name: "ok",
          type: "http",
          url: "https://api.example.com/v1?token={{API_KEY}}&region=cn",
        },
        {
          name: "ok2",
          type: "stdio",
          command: "node",
          args: ["server.js", "--port=8080"],
          env: { AUTH: "Bearer {{API_KEY}}", HOST: "db.internal:5432" },
        },
      ]),
    ).toEqual([]);
  });
});

describe("extractSecretsToVariables", () => {
  it("写死的密钥换成 {{变量}} 并补上每人自己填的密钥变量;Bearer 前缀保留;同一个值共用一个变量", () => {
    const { config, extracted } = extractSecretsToVariables({
      ...base,
      mcpServers: [
        {
          name: "crm",
          type: "stdio",
          command: "node",
          args: ["run.js", "--token", "sk-same-value-1234567890"],
          env: { AUTHORIZATION: "Bearer sk-same-value-1234567890", REGION: "cn" },
        },
        { name: "erp", type: "http", url: "https://erp.example.com/mcp?api_key=k1&lang=zh" },
      ],
      variables: [{ name: "CRM_AUTHORIZATION", required: false, secret: false }],
    });
    const [crm, erp] = config.mcpServers ?? [];
    // 已有同名变量 CRM_AUTHORIZATION:新变量换一个名字,不覆盖;两处同一个令牌共用它
    expect(crm?.args).toEqual(["run.js", "--token", "{{CRM_AUTHORIZATION_2}}"]);
    expect(crm?.env).toEqual({ AUTHORIZATION: "Bearer {{CRM_AUTHORIZATION_2}}", REGION: "cn" });
    expect(erp?.url).toBe("https://erp.example.com/mcp?api_key={{ERP_API_KEY}}&lang=zh");
    expect(extracted.map((e) => [e.name, e.value])).toEqual([
      ["CRM_AUTHORIZATION_2", "sk-same-value-1234567890"],
      ["ERP_API_KEY", "k1"],
    ]);
    expect(config.variables).toEqual([
      { name: "CRM_AUTHORIZATION", required: false, secret: false },
      expect.objectContaining({ name: "CRM_AUTHORIZATION_2", required: true, secret: true }),
      expect.objectContaining({ name: "ERP_API_KEY", required: true, secret: true }),
    ]);
    // 转完再查:没有写死的密钥了
    expect(findHardcodedSecrets(config.mcpServers)).toEqual([]);
  });

  it("没有写死的密钥时原样返回", () => {
    const cfg = { ...base, mcpServers: [{ name: "a", type: "http" as const, url: "https://x" }] };
    expect(extractSecretsToVariables(cfg)).toEqual({ config: cfg, extracted: [] });
  });
});
