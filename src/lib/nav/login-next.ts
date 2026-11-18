// 登录后回到原页面:未登录被送去登录页时带上 ?next=<原地址>,登录成功后回去。
//
// 【只认站内路径】next 来自地址栏,谁都能改。只接受以单个 / 开头的站内路径,
// 「//evil.com」「/\evil.com」这类会被浏览器当成别的站的写法一律不认,退回首页 —— 防开放跳转。

/** 代理把当前页面的路径 + 查询串放进这个请求头,服务端守卫据此拼 next */
export const PATH_HEADER = "x-owa-path";

/** 把地址栏里的 next 收成安全的站内路径;不合格的给 "/" */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  // 只收可打印 ASCII:控制字符(换行、制表等)浏览器会剥掉,剥掉后可能变成 //;中文等未编码字符
  // 写进 Location 头会让服务端报错。正常流程里的 next 都是编码过的
  if (/[^\x20-\x7e]/.test(raw)) return "/";
  // 回登录页本身没有意义
  if (raw === "/login" || raw.startsWith("/login?")) return "/";
  return raw;
}

/** 去登录页的地址:原页面是首页或不安全时不带 next */
export function loginHref(path: string | null | undefined): string {
  const next = safeNext(path);
  return next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
}
