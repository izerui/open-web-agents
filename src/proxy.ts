import { PATH_HEADER } from "@/lib/nav/login-next";
import { type NextRequest, NextResponse } from "next/server";

/**
 * 把当前页面的路径交给服务端组件:页面守卫把未登录的人送去登录页时,
 * 要带上 ?next=<原地址>,登录后才能回来(见 lib/nav/login-next.ts)。
 * 服务端组件拿不到请求地址,只能经由请求头转一手。只做这一件事,不做鉴权。
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // 只管页面:接口、静态资源、图片不经过
  matcher: ["/((?!api/|_next/|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
