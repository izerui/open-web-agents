import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 账号查找(管理员,账号选择器用):?q= 按邮箱模糊匹配,最多 20 个;不带 q 给最新注册的 20 个。
 * ?id= 查一个账号(从链接带着账号 id 进来时,选择器据此显示邮箱)。
 * 只回 id、邮箱、是否停用 —— 账号管理页那份带用量的全量列表(最新 500 个)太重,也找不到老账号。
 */
export async function GET(req: Request) {
  try {
    const { auth, users } = getContainer();
    auth.assertCanAdministerPlatform(await auth.resolveWeb(req));
    const params = new URL(req.url).searchParams;
    const id = params.get("id");
    const list = id
      ? [await users.get(id.slice(0, 36))].filter((u) => u !== null)
      : await users.search((params.get("q") ?? "").slice(0, 100), 20);
    return Response.json(
      { accounts: list.map((u) => ({ id: u.id, email: u.email, disabled: u.disabled })) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}
