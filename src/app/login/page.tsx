import { LoginForm } from "@/features/auth/login-form";
import { getContainer } from "@/lib/container";
import { safeNext } from "@/lib/nav/login-next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { users, env, authService } = getContainer();
  // 从哪个页面被送来的,登录后回哪去(只认站内路径)
  const raw = (await searchParams).next;
  const next = safeNext(Array.isArray(raw) ? raw[0] : raw);

  // 已登录的人不该再看到登录页
  const h = await headers();
  const req = new Request("http://internal/", { headers: { cookie: h.get("cookie") ?? "" } });
  if (await authService.currentUser(req)) redirect(next);

  const firstRun = (await users.count()) === 0;
  return <LoginForm firstRun={firstRun} allowSignup={firstRun || env.allowSignup} next={next} />;
}
