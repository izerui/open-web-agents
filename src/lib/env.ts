import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * 平台环境配置。所有变量以 OWA_ 前缀。
 * dataDir 强制解析为绝对路径:agent 的 cwd 由此派生,相对路径会随 agent 在 Bash 里 cd 而漂移,
 * 导致工具把产物吐进源码树。
 */
const schema = z.object({
  OWA_DATABASE_URL: z.string().startsWith("mysql://"),
  OWA_REDIS_URL: z.string().startsWith("redis://"),
  OWA_DATA_DIR: z.string().default("./data"),
  // 会话签名与用户密钥加密的主密钥。生产必须显式设置;未设时用开发默认值并在启动时告警
  OWA_SESSION_SECRET: z.string().default(""),
  OWA_SECRET_KEY: z.string().default(""),
  OWA_SANDBOX: z
    .preprocess(
      (v) =>
        v === undefined || v === ""
          ? true
          : !["0", "false", "off", "no"].includes(String(v).toLowerCase()),
      z.boolean(),
    )
    .default(true),
  // stdio MCP 会在平台宿主机直接启动进程,不受 agent 沙箱约束,必须显式开启。
  OWA_ALLOW_STDIO_MCP: z
    .preprocess(
      (v) => ["1", "true", "on", "yes"].includes(String(v ?? "").toLowerCase()),
      z.boolean(),
    )
    .default(false),
  // webhook 投递与 MCP 测试连接允许连内网私有网段(RFC1918 / CGNAT / IPv6 ULA)。回环与云元数据地址始终禁止。
  OWA_WEBHOOK_ALLOW_PRIVATE: z
    .preprocess(
      (v) => ["1", "true", "on", "yes"].includes(String(v ?? "").toLowerCase()),
      z.boolean(),
    )
    .default(false),
  // 是否开放自助注册(第一个账号始终可以注册,成为平台管理员)
  OWA_ALLOW_SIGNUP: z
    .preprocess(
      (v) =>
        v === undefined || v === ""
          ? true
          : !["0", "false", "off", "no"].includes(String(v).toLowerCase()),
      z.boolean(),
    )
    .default(true),
  // 同一来源地址的登录/注册次数上限(每窗口);0 关闭。按账号的登录限流始终开启
  OWA_AUTH_IP_RATE_LIMIT: z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : Number(v)),
    z.number().int().min(0).default(30),
  ),
  // invoke 每把 API Key 每分钟的新调用上限(Key 可单独设更低的值);0 关闭
  OWA_INVOKE_RATE_LIMIT_PER_KEY: z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : Number(v)),
    z.number().int().min(0).default(60),
  ),
  // invoke 每个智能体每分钟的新调用上限(所有 Key 合计);0 关闭
  OWA_INVOKE_RATE_LIMIT_PER_AGENT: z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : Number(v)),
    z.number().int().min(0).default(600),
  ),
  // 单个 worker 进程同时执行的运行数
  OWA_WORKER_CONCURRENCY: z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : Number(v)),
    z.number().int().min(1).max(64).default(4),
  ),
});

export interface Env {
  databaseUrl: string;
  redisUrl: string;
  /** 绝对路径 */
  dataDir: string;
  /** 登录会话签名密钥 */
  sessionSecret: string;
  /** 用户凭证加密主密钥 */
  secretKey: string;
  sandbox: boolean;
  /** 是否允许智能体配置在宿主机启动 stdio MCP 进程。 */
  allowStdioMcp: boolean;
  /** webhook 是否允许投递到内网私有网段。 */
  webhookAllowPrivate: boolean;
  /** 单个 worker 进程的并发运行数。 */
  workerConcurrency: number;
  /** 是否开放自助注册。 */
  allowSignup: boolean;
  /** 同一来源地址的登录/注册次数上限;0 = 不按地址限流。 */
  authIpRateLimit: number;
  /** invoke 每把 Key 每分钟新调用的默认上限;0 = 不限。 */
  invokeRateLimitPerKey: number;
  /** invoke 每个智能体每分钟新调用上限(所有 Key 合计);0 = 不限。 */
  invokeRateLimitPerAgent: number;
}

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const p = schema.parse(raw);
  return {
    databaseUrl: p.OWA_DATABASE_URL,
    redisUrl: p.OWA_REDIS_URL,
    dataDir: path.resolve(p.OWA_DATA_DIR),
    // 开发默认值:能跑起来,但生产必须显式配置(见 loadEnv 的告警)
    sessionSecret: p.OWA_SESSION_SECRET || "dev-insecure-session-secret",
    secretKey: p.OWA_SECRET_KEY || "dev-insecure-secret-key",
    sandbox: p.OWA_SANDBOX,
    allowStdioMcp: p.OWA_ALLOW_STDIO_MCP,
    webhookAllowPrivate: p.OWA_WEBHOOK_ALLOW_PRIVATE,
    workerConcurrency: p.OWA_WORKER_CONCURRENCY,
    allowSignup: p.OWA_ALLOW_SIGNUP,
    authIpRateLimit: p.OWA_AUTH_IP_RATE_LIMIT,
    invokeRateLimitPerKey: p.OWA_INVOKE_RATE_LIMIT_PER_KEY,
    invokeRateLimitPerAgent: p.OWA_INVOKE_RATE_LIMIT_PER_AGENT,
  };
}

/**
 * 解析掉路径里的符号链接。
 *
 * 【为什么 path.resolve 不够】SDK 拿到 cwd 后【先解析真实路径】,再把它编码成
 * transcript 的 projects 子目录名;而 resolve 只处理 `..` 与相对段,不碰符号链接。
 * dataDir 里只要有一段是软链,写入方按真实路径编码、读取方按软链路径编码,
 * 两个目录名就对不上 —— 历史回放整个读不到,且表现是空白页不是报错。
 *
 * 【目录可能还不存在】首次启动时 data/ 尚未创建,realpath 会 ENOENT。但符号链接
 * 只可能在【已存在的祖先】上,所以逐级回退到最长的已存在前缀去解析,再把剩余段拼回来。
 * 一路退到根都不存在(理论上不会发生)就原样返回,不让路径解析拖垮启动。
 */
function realpathBestEffort(dir: string): string {
  let head = dir;
  const tail: string[] = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(head), ...tail);
    } catch {
      const parent = path.dirname(head);
      if (parent === head) return dir;
      tail.unshift(path.basename(head));
      head = parent;
    }
  }
}

/**
 * 已不再生效的模型接入变量。
 *
 * 模型提供者、模型与别名映射只在「管理 → 模型与提供者」里配置(存数据库,Key 加密)。
 * 早先这几个变量会在首次启动时被收编成「平台默认」提供者,之后再改却不生效 —— 改了以为生效、
 * 实际还在用库里的旧 Key,排查很费劲。现在完全不读它们;还配着的,启动时提醒一次。
 */
const LEGACY_MODEL_VARS = [
  "OWA_ANTHROPIC_BASE_URL",
  "OWA_ANTHROPIC_API_KEY",
  "OWA_MODEL",
  "OWA_MODEL_FABLE",
  "OWA_MODEL_OPUS",
  "OWA_MODEL_SONNET",
  "OWA_MODEL_HAIKU",
] as const;

export function ignoredModelVars(raw: Record<string, string | undefined>): string[] {
  return LEGACY_MODEL_VARS.filter((k) => (raw[k] ?? "").trim() !== "");
}

/**
 * 还想关掉登录(OWA_AUTH_REQUIRED=0)。曾经有个关闭登录的本地模式:所有请求当作一个固定的匿名管理员。
 * 它不是真实账号,积分、分享、市场这些按账号运转的功能在它身上都不成立,已去掉 ——
 * 现在一律要求登录(开发时注册一个账号即可,第一个注册的自动成为管理员)。
 */
export function wantsAuthOff(raw: Record<string, string | undefined>): boolean {
  return ["0", "false", "off", "no"].includes((raw.OWA_AUTH_REQUIRED ?? "").trim().toLowerCase());
}

let warnedLegacyModelVars = false;
let warnedAuthOff = false;

export function loadEnv(): Env {
  const env = parseEnv(process.env);
  const ignored = ignoredModelVars(process.env);
  if (ignored.length && !warnedLegacyModelVars) {
    warnedLegacyModelVars = true;
    console.warn(
      `[owa] 这些环境变量已不再生效,已忽略:${ignored.join("、")}。模型提供者、模型与 Key 请在「管理 → 模型与提供者」里配置。`,
    );
  }
  if (wantsAuthOff(process.env) && !warnedAuthOff) {
    warnedAuthOff = true;
    console.warn(
      "[owa] OWA_AUTH_REQUIRED=0 已不再生效:不再支持关闭登录,一律要求登录。开发时注册一个账号即可,第一个注册的自动成为管理员。",
    );
  }
  env.dataDir = realpathBestEffort(env.dataDir);
  /**
   * 生产环境缺密钥【直接拒绝启动】,不再只是告警。
   *
   * 这两个默认值就写在开源仓库里,任何人都读得到。只 warn 的后果是:部署方漏配一个
   * 环境变量 → 服务照常起来、看起来一切正常 → 攻击者用公开常量伪造登录会话接管任意
   * 账号,或用同一常量解密 users.anthropic_key_enc 列,还原所有用户的明文密钥。
   *
   * 一条淹没在启动日志里的 warning 换不来这个风险。不安全的默认值在生产必须是硬失败。
   */
  if (process.env.NODE_ENV === "production") {
    const missing: string[] = [];
    if (!process.env.OWA_SESSION_SECRET) missing.push("OWA_SESSION_SECRET(会话可被伪造)");
    if (!process.env.OWA_SECRET_KEY) missing.push("OWA_SECRET_KEY(用户密钥可被解密)");
    if (missing.length > 0) {
      throw new Error(
        `[owa] 生产环境拒绝以开发默认密钥启动 —— 缺少:${missing.join("、")}。请用 \`openssl rand -base64 32\` 生成后配置并重启。`,
      );
    }
  }
  return env;
}
