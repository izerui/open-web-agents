/** 平台内部执行器,不参与业务智能体的授权、分享或发布。 */
export const DESIGN_EXECUTOR_ID = "agent-architect";

export function isSystemAgent(id: string): boolean {
  return id === DESIGN_EXECUTOR_ID;
}

/** 平台内置、所有登录用户都能直接使用的智能体(通用智能体)。归 system 所有,定义只有管理员能改 */
export const BUILTIN_AGENT_IDS: readonly string[] = ["default"];

export function isBuiltinAgent(id: string): boolean {
  return BUILTIN_AGENT_IDS.includes(id);
}
