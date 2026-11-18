// 分享记录:一张 access_grants 表(按资源类型区分,目前只有智能体)。纯逻辑、零 IO。
//
// 【分享是什么】把已上架的智能体直接推给指定账号或用户组 —— 对方在「分享给我的」和新会话列表里
// 直接看到,不用去市场里找。分享【不额外授予任何权限】:能不能用只看市场上架(审核过的市场版本,
// 见 principal.ts isMarketUsable),下架后分享随之失效、重新上架自动恢复。
//
// 曾经的分享分「只读 / 可编辑」两档、还能「公开给所有账号」:只读会把提示词与知识库原文一并交出去,
// 公开等于绕过上架审核让全平台使用,可编辑的协作者还能再分享、设公开。现在都去掉了 ——
// 智能体只有所有者能改(平台管理员保留接管权),对外使用一律走上架。
//
// 与「归属」的分工:归属(ownerId/callerApiKeyId)决定会话、运行这类私有执行痕迹归谁;
// 把智能体分享给同事,不等于同事能看你用它跑出来的会话。

export type ResourceType = "agent";

export interface Grant {
  id: string;
  resourceType: ResourceType;
  resourceId: string;
  principalType: "user" | "group";
  principalId: string;
  /** 恒为 use(推给对方使用)。旧数据里的 read / write 按 use 对待 */
  permission: string;
}

export interface Subject {
  userId: string;
  role?: "admin" | "user";
  /** 用户所属群组 id(群组功能未启用时为空)。 */
  groupIds?: string[];
}

function matchesSubject(g: Grant, s: Subject): boolean {
  if (g.principalType === "user") return g.principalId === s.userId;
  if (g.principalType === "group") return (s.groupIds ?? []).includes(g.principalId);
  return false;
}

/** 分享给这个主体的资源 id(直接分享给本人,或分享给他所在的组) */
export function grantedResourceIds(s: Subject, grants: Grant[]): string[] {
  return [...new Set(grants.filter((g) => matchesSubject(g, s)).map((g) => g.resourceId))];
}

export interface OwnedResource {
  id: string;
  ownerId: string;
}

/**
 * 能不能读、改这个智能体的定义:只有所有者,以及平台管理员。
 * admin 放开是刻意的:智能体是平台配置资产,管理员需要能接管无人维护的智能体。
 * (这与会话的规则不同 —— 会话是私有执行痕迹,admin 也不越权,见 principal.ts。)
 * 分享不在这里起作用:它不授予读、改权限。
 */
export function hasResourceAccess(s: Subject, resource: OwnedResource): boolean {
  return resource.ownerId === s.userId || s.role === "admin";
}
