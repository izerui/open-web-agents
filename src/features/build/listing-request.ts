// 申请上架市场(gaps A13,所有者端)。接口由平台管理(阶段 7)提供:
//   GET  /api/agents/[id]/listing-request → { request: ListingRequest | null }
//   POST /api/agents/[id]/listing-request  body { note?, category? } → 201 { request };
//        400 invalid_category;409 not_published / pending_exists / already_listed
//   DELETE /api/agents/[id]/listing-request → 作者撤回待审核的申请;409 no_pending / not_pending
//   DELETE /api/agents/[id]/listing        → 作者自己下架(不用审核,重新上架仍要申请);409 not_listed
// 已上架的智能体发了新版也走这个申请(更新审核):市场上一直是审核通过的那一版,通过后才换成新版。
// 调用集中在这里;接口不存在(404)时页面显示「上架申请暂不可用」而不是报错。

import { MARKET_CATEGORIES } from "@/lib/modules/market/domain/catalog";

export interface ListingRequest {
  id: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  version: number;
  note?: string | null;
  reason?: string | null;
  /** 申请时选的类别 */
  requestedCategory?: string | null;
  /** 通过时上架到的类别 */
  category?: string | null;
  createdAt: number;
  decidedAt?: number | null;
}

export type ListingState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string }
  | {
      kind: "ok";
      request: ListingRequest | null;
      /** 上过市场、现在已下架 */
      wasListed?: boolean;
    };

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const url = (agentId: string) => `/api/agents/${encodeURIComponent(agentId)}/listing-request`;

export async function fetchListingRequest(
  agentId: string,
  fetcher: Fetcher = fetch,
): Promise<ListingState> {
  try {
    const res = await fetcher(url(agentId), { cache: "no-store" });
    if (res.status === 404) return { kind: "unavailable" };
    if (!res.ok) return { kind: "error", message: `HTTP ${res.status}` };
    const data = (await res.json()) as { request?: ListingRequest | null; wasListed?: boolean };
    return { kind: "ok", request: data.request ?? null, wasListed: data.wasListed === true };
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

const SUBMIT_ERRORS: Record<string, string> = {
  not_published: "需要先发布才能申请上架",
  pending_exists: "已有一条待审核的申请，请等管理员处理",
  already_listed: "市场上已经是当前发布的版本",
  invalid_category: "请选择有效的类别",
};

export async function submitListingRequest(
  agentId: string,
  input: { note?: string; category?: string },
  fetcher: Fetcher = fetch,
): Promise<{ ok: true; request: ListingRequest } | { ok: false; message: string }> {
  const note = input.note?.trim();
  const res = await fetcher(url(agentId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(note ? { note } : {}),
      ...(input.category ? { category: input.category } : {}),
    }),
  });
  if (res.status === 404) return { ok: false, message: "上架申请暂不可用" };
  const data = (await res.json().catch(() => ({}))) as {
    request?: ListingRequest;
    code?: string;
    error?: string;
  };
  if (res.ok && data.request) return { ok: true, request: data.request };
  return {
    ok: false,
    message: (data.code && SUBMIT_ERRORS[data.code]) || data.error || `HTTP ${res.status}`,
  };
}

/** 撤回待审核的申请;成功返回撤回后的申请 */
export async function withdrawListingRequest(
  agentId: string,
  requestId: string,
  fetcher: Fetcher = fetch,
): Promise<{ ok: true; request: ListingRequest } | { ok: false; message: string }> {
  const res = await fetcher(`${url(agentId)}?requestId=${encodeURIComponent(requestId)}`, {
    method: "DELETE",
  });
  const data = (await res.json().catch(() => ({}))) as { request?: ListingRequest; error?: string };
  if (res.ok && data.request) return { ok: true, request: data.request };
  return { ok: false, message: data.error || `HTTP ${res.status}` };
}

/** 作者自己从市场下架 */
export async function unlistFromMarket(
  agentId: string,
  fetcher: Fetcher = fetch,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await fetcher(`/api/agents/${encodeURIComponent(agentId)}/listing`, {
    method: "DELETE",
  });
  if (res.ok) return { ok: true };
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: false, message: data.error || `HTTP ${res.status}` };
}

/** 发布阶段「申请上架市场」一行的状态文案与按钮 */
export function listingView(i: {
  state: ListingState;
  publishedVersion: number | null;
  /** 当前已上架市场 */
  listed: boolean;
  /** 市场上的版本(上架审核通过的那一版);未上架为 null */
  marketVersion?: number | null;
}): {
  text: string;
  tone: "" | "ok" | "warn" | "bad";
  canSubmit: boolean;
  button: string;
  /** 已上架、申请的是更新:类别可不选,沿用市场上的类别 */
  update: boolean;
  /** 有待审核的申请:可以撤回 */
  canWithdraw: boolean;
  /** 在市场上:作者可以自己下架 */
  canUnlist: boolean;
} {
  const s = i.state;
  const r0 = s.kind === "ok" ? s.request : null;
  const base = {
    update: false,
    canWithdraw: r0?.status === "pending",
    canUnlist: s.kind === "ok" && i.listed,
  };
  if (s.kind === "unavailable")
    return { ...base, text: "上架申请暂不可用", tone: "", canSubmit: false, button: "提交申请" };
  if (s.kind === "loading")
    return { ...base, text: "正在读取申请状态…", tone: "", canSubmit: false, button: "提交申请" };
  if (s.kind === "error")
    return {
      ...base,
      text: `申请状态读取失败：${s.message}`,
      tone: "bad",
      canSubmit: false,
      button: "提交申请",
    };
  const r = s.request;
  if (i.listed) {
    const m = i.marketVersion ?? null;
    const p = i.publishedVersion;
    if (r?.status === "pending" && m !== null)
      return {
        ...base,
        update: true,
        text: `已提交 v${r.version} 的更新审核，审核通过前市场上仍是 v${m}`,
        tone: "warn",
        canSubmit: false,
        button: "等待审核",
      };
    if (m === null || p === null || m === p)
      return {
        ...base,
        text: m === null ? "已在市场上架" : `已在市场上架，市场上是 v${m}`,
        tone: "ok",
        canSubmit: false,
        button: "已上架",
      };
    const update = { ...base, update: true };
    if (r?.status === "rejected" && r.version === p)
      return {
        ...update,
        text: `v${p} 的更新审核被驳回：${r.reason || "管理员没有写原因"}。市场上仍是 v${m}`,
        tone: "bad",
        canSubmit: true,
        button: "重新提交",
      };
    return {
      ...update,
      text: `市场上是审核过的 v${m}；当前发布的 v${p} 还没审核，市场用户看不到。提交审核，通过后市场才更新`,
      tone: "warn",
      canSubmit: true,
      button: "提交更新审核",
    };
  }
  if (i.publishedVersion === null)
    return {
      ...base,
      text: "需要先发布才能申请上架",
      tone: "",
      canSubmit: false,
      button: "提交申请",
    };
  // 下架过(作者自己或管理员)且没有在审的申请:直接说已下架,而不是复述上一条申请的状态
  if (s.wasListed && r?.status !== "pending")
    return {
      ...base,
      text: "已从市场下架；重新上架要再提交申请，经管理员审核",
      tone: "",
      canSubmit: true,
      button: "重新申请",
    };
  if (!r)
    return {
      ...base,
      text: "上架由管理员在「平台管理，市场上架」审核；需要先发布",
      tone: "",
      canSubmit: true,
      button: "提交申请",
    };
  if (r.status === "pending") {
    const cat = MARKET_CATEGORIES.find((c) => c.id === r.requestedCategory)?.name;
    return {
      ...base,
      text: `已提交 v${r.version} 的申请${cat ? `（类别：${cat}）` : ""}，等待审核`,
      tone: "warn",
      canSubmit: false,
      button: "等待审核",
    };
  }
  if (r.status === "rejected")
    return {
      ...base,
      text: `上次申请被驳回：${r.reason || "管理员没有写原因"}`,
      tone: "bad",
      canSubmit: true,
      button: "重新申请",
    };
  if (r.status === "withdrawn")
    return {
      ...base,
      text:
        r.reason === "作者下架"
          ? "已从市场下架；重新上架要再提交申请，经管理员审核"
          : `v${r.version} 的申请已撤回，改好后可以重新提交`,
      tone: "",
      canSubmit: true,
      button: "重新申请",
    };
  return {
    ...base,
    text: `已不在市场上（之前审核通过的是 v${r.version}）；重新上架要再提交申请，经管理员审核`,
    tone: "",
    canSubmit: true,
    button: "重新申请",
  };
}
