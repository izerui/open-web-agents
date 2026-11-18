// 调用主体与归属判定。纯逻辑,零 IO —— 授权规则必须能被穷举单测。

import {
  type OwnedResource,
  type Subject,
  hasResourceAccess,
} from "@/lib/modules/access/domain/grants";
import { isBuiltinAgent, isSystemAgent } from "@/lib/modules/agent/domain/system-agent";

/** 谁在调用。web = 平台内人类(当前单用户);apiKey = 第三方系统。 */
export type Principal =
  | { type: "web"; userId: string; role?: "admin" | "user" }
  | {
      type: "apiKey";
      keyId: string;
      ownerId: string;
      agentId?: string;
      /** 这把 Key 单独设的每分钟上限;undefined = 平台默认。 */
      rateLimitPerMinute?: number;
    };

/** 资源的归属信息(从库里读出后传入)。 */
export interface SessionOwnership {
  id: string;
  agentId: string;
  ownerId?: string;
  callerApiKeyId?: string;
  /** 计费账号。API Key 会话没有 owner,签发 key 的人凭它查看用自己 key 发起的运行。 */
  billingUserId?: string;
}

export type Decision = { allowed: true } | { allowed: false; reason: string };

export interface InvokableResource extends OwnedResource {
  marketListed?: boolean;
  /** 上架审核通过的版本;市场使用权只覆盖这一版 */
  marketVersion?: number;
}

/**
 * 市场元数据只授予使用能力,不参与 read/write 分享判定。
 * 必须有审核通过的版本:上架看的是「审过的那一版」,不是作者当前的发布指针。
 */
export function isMarketUsable(agent: InvokableResource): boolean {
  return (
    !isSystemAgent(agent.id) &&
    agent.marketListed === true &&
    typeof agent.marketVersion === "number" &&
    Number.isInteger(agent.marketVersion) &&
    agent.marketVersion > 0
  );
}

const ALLOW: Decision = { allowed: true };
const deny = (reason: string): Decision => ({ allowed: false, reason });

/**
 * 能否访问某会话(读事件流、看工作空间文件、取结果)。
 *
 * 这是 question-bank 的已知短板:那边任何人拿到 sessionId 就能读别人的工作空间。
 * 这里的规则:
 * - web 用户:只能访问自己创建的会话
 * - API Key:只能访问【由它自己发起】的会话 —— 光有同一智能体的 key 还不够,
 *   否则同一智能体的两个调用方能互相读到对方的输入与产物
 */
export function canAccessSession(p: Principal, s: SessionOwnership): Decision {
  if (p.type === "web") {
    if (!s.ownerId) {
      // 用自己的 key 发起的接口调用 / API 会话:签发人能看到全过程。
      // 曾经只有管理员看得到 —— 集成方对自己调用的"全程过程监控"实际不可用
      if (s.billingUserId && s.billingUserId === p.userId) return ALLOW;
      // 无归属的历史数据(单用户时期创建)。开了登录之后若一律放行,任何新用户都能
      // 读到这些会话 —— 故只对 admin 开放:既不丢旧数据,也不构成跨用户泄露。
      return p.role === "admin" ? ALLOW : deny("session has no owner");
    }
    return s.ownerId === p.userId ? ALLOW : deny("session belongs to another user");
  }

  if (!s.callerApiKeyId) return deny("session was not created by an API key");
  return s.callerApiKeyId === p.keyId ? ALLOW : deny("session belongs to another caller");
}

/**
 * 能否调用某智能体。两道关卡缺一不可:
 *
 * 1. **key 绑定**:key 若绑定了具体智能体,就只能调那一个 —— 便于给每个对接方发限定 key。
 * 2. **资源授权**:所有者 / 管理员,或市场上架(审核通过)的使用权 —— 被分享的人也属于后者。
 *
 * 第 2 关曾经缺失,是个真实越权:当时 web 主体一律放行、未绑定的 key 也一律放行,
 * 于是【知道 agentId 就能运行别人的私有智能体】—— 撤销分享只是从列表里隐藏,
 * 不阻止使用,而智能体的 systemPrompt 与知识库正文会直接进入攻击者的会话。
 *
 * 教训:「有一套授权体系」不等于「每条路径都接了它」。分享读写路径当时都接了,
 * 唯独最要紧的运行路径没接 —— 而那才是资产真正泄漏的地方。
 */
export function canInvokeAgent(p: Principal, agent: InvokableResource, subject: Subject): Decision {
  return invokeVia(p, agent, subject)
    ? ALLOW
    : deny(
        isSystemAgent(agent.id)
          ? "platform executor is private"
          : p.type === "apiKey" && p.agentId && p.agentId !== agent.id
            ? "api key is bound to another agent"
            : "no access to this agent",
      );
}

/**
 * 凭什么能调用:access = 所有者 / 管理员(按发布指针或草稿运行);
 * market = 市场使用权(只能跑审核通过的市场版本;被分享的人也是这一种)。不能调用为 null。
 */
export function invokeVia(
  p: Principal,
  agent: InvokableResource,
  subject: Subject,
): "access" | "market" | null {
  if (isSystemAgent(agent.id)) return null;
  if (p.type === "apiKey" && p.agentId && p.agentId !== agent.id) return null;
  // key 以其归属用户的身份参与判定 —— 不能靠签发 key 给自己提权
  if (hasResourceAccess(subject, agent)) return "access";
  // 平台内置的通用智能体:所有登录用户都能用(按发布指针或草稿),定义只有管理员能看、能改
  if (isBuiltinAgent(agent.id)) return "access";
  return isMarketUsable(agent) ? "market" : null;
}

/**
 * 主体对某个智能体能做到哪一级:none / read / write。所有"读智能体相关资源"的路由都走它。
 *
 * 【为什么不能只看签发人】API Key 曾在这些路由里被 subjectOf 换成签发人的身份,
 * 只按签发人的资源授权判定 —— Key 自己绑定的 agentId 被丢掉了:给第三方的 A 专用 Key
 * 能读到签发人名下 B 的完整配置,甚至能改 B 的知识库与分享设置。
 *
 * 规则:
 * - Key 绑定了别的智能体 → none(与"不存在"不可区分);
 * - Key 最多 read:它是给系统调用智能体用的,不是管理凭证,签发人的 write 不传给它 ——
 *   于是也拿不到 MCP 环境变量、逃生舱这些只给可写者看的配置;
 * - 网页登录:所有者与管理员可写,其他人 none(分享不授予读写,只凭市场使用权调用)。
 */
export function agentAccessLevel(
  p: Principal,
  agent: OwnedResource,
  subject: Subject,
): "none" | "read" | "write" {
  if (isSystemAgent(agent.id)) return "none";
  if (p.type === "apiKey" && p.agentId && p.agentId !== agent.id) return "none";
  if (!hasResourceAccess(subject, agent)) return "none";
  return p.type === "apiKey" ? "read" : "write";
}

/** 能否管理智能体定义(创建/修改)。对外 key 一律不行,防止调用方改提示词。 */
export function canManageAgents(p: Principal): Decision {
  return p.type === "web" ? ALLOW : deny("api keys cannot manage agents");
}

/**
 * 能否做平台管理动作(改别人的账号)。
 *
 * 【为什么对外 key 一律不行,哪怕它归管理员所有】key 是发给第三方系统的凭据,
 * 会躺在别人的服务器配置里。它的用途是调用智能体,不该顺带继承签发人的平台管理权 ——
 * 否则一把泄漏的 key 就能停掉全平台的账号。
 */
export function canAdministerPlatform(p: Principal): Decision {
  if (p.type !== "web") return deny("api keys cannot administer the platform");
  return p.role === "admin" ? ALLOW : deny("admin only");
}
