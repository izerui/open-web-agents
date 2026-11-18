// MCP 配置里写死的密钥:识别、转成「每人自己填」的变量。纯逻辑,零 IO。
//
// 【原则】密钥属于使用的人,不属于智能体 —— 不管是自己用、从市场用还是克隆一份,都用自己的。
// 承载它的是变量:MCP 的地址、环境变量、启动参数里写 {{变量名}},值按使用者存放(密钥加密)。
// 作者把令牌直接写进 MCP 配置,上架后所有市场用户共用作者的账号与额度,克隆的人还会拿到它。
// 所以:构建页提示并一键转成变量;上架前拦下;克隆时把写死的密钥转成变量(值不带过去)。
//
// 【怎么认】没法百分之百判断一个字符串是不是密钥,按两条线索:
// - 名字像:环境变量名、地址参数名、命令行开关名里有 key / token / secret / password 等;
// - 值像:常见令牌前缀(sk-、ghp_、xoxb- 等),或一长串字母数字混合、没有空格的随机串。
// 地址里的账号密码(user:pass@)一律算。已经是 {{变量}} 引用的不算。
// 认不出的字面值视为作者愿意共享的普通配置(构建页会提示「这里填的内容别人克隆时会看到」)。

import type { McpDef } from "@/lib/shared";
import type { AgentConfig, VariableDef } from "./config";

const SECRET_NAME =
  /(api[-_]?key|access[-_]?key|secret|token|passw(or)?d|pwd|auth|credential|cookie|session|private[-_]?key|bearer|signature)/i;
const TOKEN_PREFIX =
  /^(sk-|sk_|pk_|rk_|ghp_|gho_|ghu_|ghs_|github_pat_|xox[abpr]-|AKIA|ASIA|AIza|ya29\.|eyJ|glpat-|npm_)/;
const VAR_REF = /\{\{[A-Za-z_][A-Za-z0-9_]*\}\}/g;

/** 去掉 {{变量}} 引用后还剩字面内容吗 */
/** 要换成变量的那部分:「Bearer xxx」只取 xxx(前缀留在配置里) */
function secretValue(value: string): string {
  return value.replace(/^Bearer\s+/i, "");
}

function literalPart(value: string): string {
  return value
    .replace(VAR_REF, "")
    .replace(/^Bearer\s+/i, "")
    .trim();
}

/** 值本身像不像令牌 */
export function looksLikeToken(value: string): boolean {
  const v = literalPart(value);
  if (!v) return false;
  if (TOKEN_PREFIX.test(v)) return true;
  // 一长串、没有空格与路径分隔、字母数字混合的随机串
  return (
    v.length >= 24 &&
    !/[\s/]/.test(v) &&
    /[A-Za-z]/.test(v) &&
    /\d/.test(v) &&
    !/^[a-z]+(-[a-z0-9]+)+$/.test(v) // 包名、kebab-case 标识不算
  );
}

/** 一处写死的密钥 */
export interface SecretSpot {
  /** MCP 的名字 */
  server: string;
  where: "env" | "url-query" | "url-userinfo" | "args";
  /** env 的键、地址参数名、命令行开关名;userinfo 为 "password",裸参数为它的下标 */
  key: string;
  /** 原值(克隆时丢弃;一键转换时存成作者自己的变量值) */
  value: string;
}

function argSpots(server: string, args: string[]): { index: number; key: string; value: string }[] {
  const out: { index: number; key: string; value: string }[] = [];
  for (const [i, raw] of args.entries()) {
    const eq = /^(--?[A-Za-z][\w-]*)=(.*)$/.exec(raw);
    if (eq) {
      const [, flag = "", value = ""] = eq;
      if (literalPart(value) && (SECRET_NAME.test(flag) || looksLikeToken(value))) {
        out.push({ index: i, key: flag.replace(/^-+/, ""), value: secretValue(value) });
      }
      continue;
    }
    const prev = args[i - 1];
    // 「--token xxxx」:前一个是像密钥的开关,这一个是它的值
    if (prev && /^--?[A-Za-z][\w-]*$/.test(prev) && SECRET_NAME.test(prev) && literalPart(raw)) {
      out.push({ index: i, key: prev.replace(/^-+/, ""), value: secretValue(raw) });
      continue;
    }
    if (!raw.startsWith("-") && looksLikeToken(raw)) {
      out.push({ index: i, key: `${server}_arg${i}`, value: raw });
    }
  }
  return out;
}

/** 找出 MCP 配置里写死的密钥(已是 {{变量}} 引用的不算) */
export function findHardcodedSecrets(servers: readonly McpDef[] | undefined): SecretSpot[] {
  const spots: SecretSpot[] = [];
  for (const s of servers ?? []) {
    for (const [k, v] of Object.entries(s.env ?? {})) {
      if (literalPart(v) && (SECRET_NAME.test(k) || looksLikeToken(v))) {
        spots.push({ server: s.name, where: "env", key: k, value: secretValue(v) });
      }
    }
    if (s.url) {
      const u = parseUrlKeepingVars(s.url);
      if (u) {
        if (u.password && literalPart(u.password)) {
          spots.push({ server: s.name, where: "url-userinfo", key: "password", value: u.password });
        }
        for (const [k, v] of u.params) {
          if (literalPart(v) && (SECRET_NAME.test(k) || looksLikeToken(v))) {
            spots.push({ server: s.name, where: "url-query", key: k, value: v });
          }
        }
      }
    }
    for (const a of argSpots(s.name, s.args ?? [])) {
      spots.push({ server: s.name, where: "args", key: a.key, value: a.value });
    }
  }
  return spots;
}

/** 解析地址,{{变量}} 原样保留在参数值里(URL 构造器会把花括号转义,这里自己拆查询串) */
function parseUrlKeepingVars(url: string): { password: string; params: [string, string][] } | null {
  const m = /^([a-z][a-z0-9+.-]*:\/\/)(?:([^@/?#]*)@)?([^?#]*)(\?[^#]*)?/i.exec(url);
  if (!m) return null;
  const userinfo = m[2] ?? "";
  const password = userinfo.includes(":") ? userinfo.slice(userinfo.indexOf(":") + 1) : "";
  const query = (m[4] ?? "").slice(1);
  const params: [string, string][] = query
    ? query.split("&").map((pair) => {
        const at = pair.indexOf("=");
        const k = at < 0 ? pair : pair.slice(0, at);
        const v = at < 0 ? "" : pair.slice(at + 1);
        return [safeDecode(k), safeDecode(v)];
      })
    : [];
  return { password: safeDecode(password), params };
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** 由 MCP 名与位置拼一个变量名:大写下划线,与已有变量不重名 */
function variableNameFor(spot: SecretSpot, taken: Set<string>): string {
  const part = (s: string) =>
    s
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toUpperCase();
  const keyPart = spot.where === "url-userinfo" ? "PASSWORD" : part(spot.key);
  let base = [part(spot.server), keyPart].filter(Boolean).join("_") || "SECRET";
  if (!/^[A-Za-z_]/.test(base)) base = `V_${base}`;
  base = base.slice(0, 56);
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base}_${i}`;
  taken.add(name);
  return name;
}

export interface ExtractedSecret {
  /** 新建的变量名 */
  name: string;
  server: string;
  where: SecretSpot["where"];
  key: string;
  /** 原值:一键转换时存成作者自己的变量值;克隆时丢弃 */
  value: string;
}

/**
 * 把 MCP 配置里写死的密钥换成 {{变量}} 引用,并补上「每人自己填」的密钥变量定义(必填)。
 * 同一个原值在多处出现时共用一个变量。没有写死的密钥时原样返回。
 */
export function extractSecretsToVariables(cfg: AgentConfig): {
  config: AgentConfig;
  extracted: ExtractedSecret[];
} {
  const spots = findHardcodedSecrets(cfg.mcpServers);
  if (spots.length === 0) return { config: cfg, extracted: [] };
  const taken = new Set((cfg.variables ?? []).map((v) => v.name));
  const byValue = new Map<string, ExtractedSecret>();
  const nameOf = (spot: SecretSpot): string => {
    const hit = byValue.get(spot.value);
    if (hit) return hit.name;
    const created: ExtractedSecret = { ...spot, name: variableNameFor(spot, taken) };
    byValue.set(spot.value, created);
    return created.name;
  };

  const servers = (cfg.mcpServers ?? []).map((s) => {
    const mine = spots.filter((p) => p.server === s.name);
    if (mine.length === 0) return s;
    const next: McpDef = { ...s };
    if (s.env) {
      next.env = Object.fromEntries(
        Object.entries(s.env).map(([k, v]) => {
          const spot = mine.find((p) => p.where === "env" && p.key === k);
          return [k, spot ? replaceLiteral(v, `{{${nameOf(spot)}}}`) : v];
        }),
      );
    }
    if (s.url) next.url = rewriteUrl(s.url, mine, nameOf);
    if (s.args) {
      const hits = argSpots(s.name, s.args);
      next.args = s.args.map((raw, i) => {
        const hit = hits.find((h) => h.index === i);
        if (!hit) return raw;
        const spot = mine.find(
          (p) => p.where === "args" && p.key === hit.key && p.value === hit.value,
        );
        if (!spot) return raw;
        const ref = `{{${nameOf(spot)}}}`;
        const eq = /^(--?[A-Za-z][\w-]*)=/.exec(raw);
        return eq ? `${eq[1]}=${replaceLiteral(hit.value, ref)}` : replaceLiteral(raw, ref);
      });
    }
    return next;
  });

  const extracted = [...byValue.values()];
  const defs: VariableDef[] = extracted.map((e) => ({
    name: e.name,
    description: `MCP「${e.server}」的密钥(${describeWhere(e)}),每个使用者填自己的`,
    required: true,
    secret: true,
  }));
  return {
    config: { ...cfg, mcpServers: servers, variables: [...(cfg.variables ?? []), ...defs] },
    extracted,
  };
}

/** 「Bearer xxx」只换掉 xxx;其余整段换成引用 */
function replaceLiteral(value: string, ref: string): string {
  return /^Bearer\s+/i.test(value) ? value.replace(/^(Bearer\s+).*$/i, `$1${ref}`) : ref;
}

function rewriteUrl(url: string, spots: SecretSpot[], nameOf: (s: SecretSpot) => string): string {
  const m = /^([a-z][a-z0-9+.-]*:\/\/)(?:([^@/?#]*)@)?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(url);
  if (!m) return url;
  const [, scheme = "", userinfo, rest = "", query = "", hash = ""] = m;
  let auth = userinfo !== undefined ? `${userinfo}@` : "";
  const pw = spots.find((p) => p.where === "url-userinfo");
  if (pw && userinfo !== undefined) {
    const user = userinfo.slice(0, userinfo.indexOf(":"));
    auth = `${user}:{{${nameOf(pw)}}}@`;
  }
  const q = query
    ? `?${query
        .slice(1)
        .split("&")
        .map((pair) => {
          const at = pair.indexOf("=");
          if (at < 0) return pair;
          const k = safeDecode(pair.slice(0, at));
          const spot = spots.find((p) => p.where === "url-query" && p.key === k);
          return spot ? `${pair.slice(0, at)}={{${nameOf(spot)}}}` : pair;
        })
        .join("&")}`
    : "";
  return `${scheme}${auth}${rest}${q}${hash}`;
}

function describeWhere(e: Pick<SecretSpot, "where" | "key">): string {
  if (e.where === "env") return `环境变量 ${e.key}`;
  if (e.where === "url-query") return `地址参数 ${e.key}`;
  if (e.where === "url-userinfo") return "地址里的密码";
  return `启动参数 ${e.key}`;
}

/** 给人看的位置说明(上架被拦、构建页提示用) */
export function secretSpotText(s: Pick<SecretSpot, "server" | "where" | "key">): string {
  return `MCP「${s.server}」的${describeWhere(s)}`;
}
