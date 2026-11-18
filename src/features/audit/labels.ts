// 审计记录的中文展示:动作名称 + 一句话描述。纯函数,便于测试。

import type { AuditAction } from "@/lib/modules/audit/domain/events";
import { creditsAmount } from "@/lib/modules/billing/domain/credits-display";

/** Record<AuditAction, …>:新增动作忘了配中文名,编译期就会报错。 */
export const ACTION_LABEL: Record<AuditAction, string> = {
  "agent.create": "创建智能体",
  "agent.update": "修改智能体",
  "agent.delete": "删除智能体",
  "agent.publish": "发布版本",
  "agent.activate_version": "切换发布版本",
  "agent.restore_version": "载入版本到草稿",
  "agent.share": "分享智能体",
  "agent.unshare": "撤销分享",
  "knowledge.add": "添加知识文档",
  "knowledge.delete": "删除知识文档",
  "knowledge.update": "修改知识文档",
  "api_key.issue": "签发 API Key",
  "api_key.revoke": "吊销 API Key",
  "api_key.rotate": "轮换 API Key",
  "api_key.rate_limit": "调整 Key 限额",
  "api_key.monthly_limit": "调整 Key 月度积分上限",
  "approval.decide": "审批",
  "approval.revoke_grant": "撤销同类授权",
  "account.create": "创建账号",
  "account.update": "修改账号",
  "account.reset_password": "重置密码",
  "auth.register": "注册",
  "auth.login": "登录",
  "auth.login_failed": "登录失败",
  "me.password_change": "修改密码",
  "me.credentials_update": "修改模型凭证",
  "me.webhook_secret_set": "设置回调签名密钥",
  "me.webhook_secret_clear": "清除回调签名密钥",
  "group.create": "创建用户组",
  "group.member_add": "添加组成员",
  "group.member_remove": "移除组成员",
  "group.delete": "删除用户组",
  "webhook.test": "测试回调",
  "webhook.redeliver": "重发回调",
  "eval.run": "运行评测",
  "capability.update": "更新模型能力与价目",
  "provider.create": "新建模型提供者",
  "provider.update": "更新模型提供者",
  "provider.key_replace": "替换提供者 API Key",
  "provider.test": "测试提供者连接",
  "model.update": "更新模型与价目",
  "model.alias_update": "更新模型别名映射",
  "agent.clone": "克隆智能体",
  "billing.credit": "人工发放积分",
  "billing.debit": "扣回积分",
  "billing.debt_waive": "免除欠款",
  "billing.mode_update": "切换计费模式",
  "billing.package_update": "更新积分套餐",
  "billing.order_create": "创建套餐订单",
  "billing.order_cancel": "取消套餐订单",
  "billing.order_confirm": "人工确认套餐入账",
  "billing.payment_instructions_update": "修改付款说明",
  "market.listing_request": "申请上架市场",
  "market.listing_approve": "通过上架申请",
  "market.listing_reject": "驳回上架申请",
  "market.listing_withdraw": "撤回上架申请",
  "market.unlist_self": "自己从市场下架",
};

/** 操作类型筛选的分组:按动作前缀归到资源;顺序即下拉里的顺序 */
const GROUP_OF_PREFIX: readonly [string, readonly string[]][] = [
  ["智能体", ["agent"]],
  ["知识", ["knowledge"]],
  ["评测", ["eval"]],
  ["API Key", ["api_key"]],
  ["Webhook", ["webhook"]],
  ["审批", ["approval"]],
  ["登录与账号", ["auth", "account", "me"]],
  ["用户组", ["group"]],
  ["积分与订单", ["billing"]],
  ["模型与提供者", ["provider", "model", "capability"]],
];

export function actionGroups(): { label: string; actions: { value: string; label: string }[] }[] {
  const entries = Object.entries(ACTION_LABEL);
  const prefixOf = (action: string) => action.split(".")[0] ?? "";
  const known = new Set(GROUP_OF_PREFIX.flatMap(([, p]) => p));
  const groups = GROUP_OF_PREFIX.map(([label, prefixes]) => ({
    label,
    actions: entries
      .filter(([k]) => prefixes.includes(prefixOf(k)))
      .map(([value, text]) => ({ value, label: text })),
  }));
  // 以后新增了没归组的前缀,放进「其他」,不会从筛选里消失
  const rest = entries.filter(([k]) => !known.has(prefixOf(k)));
  if (rest.length) {
    groups.push({ label: "其他", actions: rest.map(([value, text]) => ({ value, label: text })) });
  }
  return groups.filter((g) => g.actions.length > 0);
}

/** 需要特别留意的动作:界面上用醒目颜色标出。 */
export const SENSITIVE: ReadonlySet<string> = new Set([
  "auth.login_failed",
  "approval.decide",
  "approval.revoke_grant",
  "account.reset_password",
  "account.update",
  "api_key.issue",
  "agent.activate_version",
  "agent.share",
]);

export interface AuditItem {
  id: string;
  at: number;
  actor: { type: "user" | "apiKey" | "anonymous"; id?: string; label?: string };
  action: string;
  resource: { type: string; id?: string };
  details?: Record<string, unknown>;
  ip?: string;
}

export function actionLabel(action: string): string {
  return (ACTION_LABEL as Record<string, string>)[action] ?? action;
}

export function actorLabel(a: AuditItem["actor"]): string {
  if (a.type === "anonymous") return "未登录";
  return a.label ?? (a.type === "apiKey" ? `Key ${a.id ?? ""}` : (a.id ?? "未知"));
}

const s = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** 一句话说明这次操作做了什么。 */
export function describeAudit(e: AuditItem): string {
  const d = e.details ?? {};
  switch (e.action) {
    case "agent.create":
    case "agent.update": {
      const changed = Array.isArray(d.changed) ? (d.changed as string[]) : [];
      const via = d.via === "designer" ? "（通过 AI 设计师）" : "";
      return `「${s(d.name)}」${via}${changed.length ? `:改动 ${changed.join("、")}` : ""}`;
    }
    case "agent.delete":
      return `「${s(d.name)}」`;
    case "agent.publish":
      return `发布 v${s(d.version)}${d.note ? `：${s(d.note)}` : ""}`;
    case "agent.activate_version":
      return `发布版本 ${d.from ? `v${s(d.from)}` : "无"} → v${s(d.to)}`;
    case "agent.restore_version":
      return `把 v${s(d.version)} 载入草稿`;
    case "agent.share":
      return `分享给 ${s(d.target)}`;
    case "agent.unshare":
      return `取消对 ${s(d.principalId) || "?"} 的分享`;
    case "knowledge.add":
    case "knowledge.delete":
      return `「${s(d.title)}」`;
    case "api_key.issue":
      return `「${s(d.name) || "未命名"}」${
        d.boundAgentId ? `，仅限智能体「${s(d.boundAgentName) || s(d.boundAgentId)}」` : ""
      }`;
    case "api_key.revoke":
      return `「${s(d.name) || "未命名"}」`;
    case "api_key.rotate":
      return `「${s(d.name) || "未命名"}」签发新 Key，旧 Key 于 ${s(d.oldExpiresAt)} 失效`;
    case "api_key.rate_limit":
      return `「${s(d.name) || "未命名"}」每分钟上限 ${d.from ?? "默认"} → ${d.to ?? "默认"}`;
    case "api_key.monthly_limit":
      return `「${s(d.name) || "未命名"}」本月积分上限 ${limitText(d.from)} → ${limitText(d.to)}`;
    case "billing.credit":
      return typeof d.amountMicroCredits === "string" && /^\d+$/.test(d.amountMicroCredits)
        ? `${creditsAmount(d.amountMicroCredits)} 积分${d.via === "batch" ? "（批量发放）" : ""}`
        : "";
    case "billing.debit":
      return typeof d.amountMicroCredits === "string" && /^\d+$/.test(d.amountMicroCredits)
        ? `${creditsAmount(d.amountMicroCredits)} 积分${d.reason ? `：${s(d.reason)}` : ""}`
        : "";
    case "billing.debt_waive":
      return typeof d.amountMicroCredits === "string" && /^\d+$/.test(d.amountMicroCredits)
        ? `${s(d.runs)} 笔运行共 ${creditsAmount(d.amountMicroCredits)} 积分${d.reason ? `：${s(d.reason)}` : ""}`
        : "";
    case "billing.mode_update":
      return `${modeText(d.from)} → ${modeText(d.to)}`;
    case "approval.decide":
      return `${d.decision === "approved" ? "批准" : "拒绝"} ${s(d.tool)}${
        d.remember ? `，并授权本会话内同类（${s(d.grantLabel)}）不再询问` : ""
      }${d.runId ? `（运行 ${s(d.runId)}）` : ""}`;
    case "approval.revoke_grant":
      return `撤销本会话的同类授权：${s(d.grantLabel) || s(d.grantCategory)}`;
    case "account.create":
      return `${s(d.email)}(${s(d.role)})`;
    case "account.update": {
      const changes = (d.changes ?? {}) as Record<string, { from: unknown; to: unknown }>;
      const parts = Object.entries(changes).map(([k, v]) =>
        k === "monthlyLimitMicroCredits"
          ? `月度积分上限：${limitText(v.from)} → ${limitText(v.to)}`
          : k === "legacyMonthlyLimitMicroUsd"
            ? `旧美元上限 $${(Number(v.from) / 1_000_000).toFixed(2)} 已改为积分上限`
            : `${k}: ${String(v.from)} → ${String(v.to)}`,
      );
      return `${s(d.email)}${parts.length ? `：${parts.join("，")}` : ""}`;
    }
    case "account.reset_password":
      return s(d.email);
    case "auth.login_failed":
      return `${s(d.email)}:${s(d.reason)}`;
    case "me.credentials_update":
      return `Base URL ${s(d.baseUrl)}，模型 Key ${s(d.modelKey)}`;
    case "group.create":
      return `「${s(d.name)}」`;
    case "group.member_add":
      return `「${s(d.group)}」加入 ${s(d.email)}`;
    case "webhook.test":
      return d.ok
        ? `成功（HTTP ${s(d.httpStatus)}）`
        : `失败${d.httpStatus ? `(HTTP ${s(d.httpStatus)})` : ""}`;
    case "webhook.redeliver":
      return "已放回发件箱";
    case "eval.run":
      return `对 ${s(d.target) === "draft" ? "草稿" : `v${s(d.target)}`} 跑 ${s(d.cases)} 个用例`;
    case "group.member_remove":
      return `「${s(d.group)}」移除 ${s(d.memberId)}`;
    case "group.delete":
      return `「${s(d.name)}」${typeof d.members === "number" ? `（${d.members} 位成员）` : ""}`;
    case "market.listing_request":
      return `「${s(d.name)}」v${s(d.version)} 申请上架${d.note ? `：${s(d.note)}` : ""}`;
    case "market.listing_approve":
      return `「${s(d.name)}」上架到「${s(d.categoryName) || s(d.category)}」`;
    case "market.listing_reject":
      return `「${s(d.name)}」：${s(d.reason)}`;
    case "market.listing_withdraw":
      return `「${s(d.name)}」v${s(d.version)}`;
    case "market.unlist_self":
      return `「${s(d.name)}」${d.version ? `（市场上是 v${s(d.version)}）` : ""}`;
    case "agent.clone":
      return `克隆自「${s(d.sourceAgentId)}」v${s(d.sourceVersion)}`;
    default:
      return "";
  }
}

function limitText(v: unknown): string {
  return typeof v === "string" && /^\d+$/.test(v) ? `${creditsAmount(v)} 积分` : "不限";
}

function modeText(v: unknown): string {
  return v === "live" ? "正式扣费" : v === "trial" ? "试算" : String(v);
}
