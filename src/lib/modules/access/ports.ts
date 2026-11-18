import type { Grant, ResourceType } from "@/lib/modules/access/domain/grants";

/** 一条分享:把已上架的智能体推给某个账号或用户组(见 domain/grants.ts) */
export interface NewGrant {
  id: string;
  resourceType: ResourceType;
  resourceId: string;
  principalType: "user" | "group";
  principalId: string;
  permission: "use";
}

export interface GrantRepo {
  /** 某资源上的全部分享。 */
  listForResource(resourceType: ResourceType, resourceId: string): Promise<Grant[]>;
  /** 某类资源的全部分享 —— 列表页一次拉齐,避免 N+1 查询。 */
  listForType(resourceType: ResourceType): Promise<Grant[]>;
  /** 分享(同一 对象+资源 重复分享时按覆盖处理)。 */
  grant(g: NewGrant): Promise<Grant>;
  revoke(id: string): Promise<void>;
  /** 资源被删除时清掉其分享,避免悬挂记录。 */
  revokeAllForResource(resourceType: ResourceType, resourceId: string): Promise<void>;
}
