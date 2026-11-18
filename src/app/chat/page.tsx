import { Workbench } from "@/features/workbench/workbench";
import { getContainer } from "@/lib/container";
import { loginRedirectTarget } from "@/lib/server-guard";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ChatPage({
  searchParams,
}: { searchParams: Promise<{ session?: string; agent?: string }> }) {
  const { authService, sessions, auth } = getContainer();

  // 服务端就把未登录的人挡在对话页之外,避免先渲染再被 API 全线 401
  {
    const h = await headers();
    const req = new Request("http://internal/", { headers: { cookie: h.get("cookie") ?? "" } });
    if (!(await authService.currentUser(req))) redirect(await loginRedirectTarget());
  }
  const { session, agent } = await searchParams;
  if (session) {
    const h = await headers();
    const req = new Request("http://internal/", { headers: { cookie: h.get("cookie") ?? "" } });
    try {
      await auth.assertSessionAccess(await auth.resolveWeb(req), session);
    } catch {
      return <Workbench key={session} />;
    }
    if ((await sessions.get(session))?.source === "design") {
      redirect(`/agents/design?session=${encodeURIComponent(session)}`);
    }
  }

  return <Workbench key={session ?? agent ?? "default"} />;
}
