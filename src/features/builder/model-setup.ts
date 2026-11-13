/**
 * 平台还没配好可用的模型吗?
 *
 * 模型提供者、模型与默认路由(别名映射)只在「管理 → 模型与提供者」里配置,新部署一开始是空的。
 * 对话页、设计器、试聊据此提前提示,别等用户发了消息才报「平台还没有配置模型」。
 * 目录还没读到或读失败时不下结论(不能把网络问题说成没配置)。
 */
export function modelSetupMissing(
  catalog: {
    models: readonly { available: boolean }[];
    aliases: Record<string, string> | null;
    failed?: boolean;
  } | null,
): boolean {
  if (!catalog || catalog.failed) return false;
  return !catalog.models.some((m) => m.available) || !catalog.aliases;
}
