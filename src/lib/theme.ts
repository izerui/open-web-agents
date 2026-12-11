/**
 * 深浅色主题：跟随系统 / 浅色 / 深色，记在本机（localStorage `owa.theme`，与原型同名）。
 * 结果写在 <html data-theme="light|dark">，颜色变量见 globals.css 的 :root 与 :root[data-theme="dark"]。
 *
 * 首屏不闪：layout.tsx 在 <head> 里内联 THEME_INIT_SCRIPT，页面画出来之前就定好 data-theme。
 * 切换时从点击处以圆形扩散到整页（原型同款）；浏览器不支持页面转场或系统要求减少动态效果时直接切换。
 */

export type ThemePref = "system" | "light" | "dark";

export const THEME_KEY = "owa.theme";
export const THEME_EVENT = "owa-theme";

/** 内联到 <head> 的初始化脚本：读偏好、套上 data-theme，并在「跟随系统」时跟着系统变 */
export const THEME_INIT_SCRIPT = `(function(){try{var k="${THEME_KEY}",m=matchMedia("(prefers-color-scheme: dark)"),a=function(){var p=localStorage.getItem(k)||"system";document.documentElement.dataset.theme=p==="dark"||(p==="system"&&m.matches)?"dark":"light"};a();m.addEventListener("change",a)}catch(e){document.documentElement.dataset.theme="light"}})();`;

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function isDarkTheme(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

function applyTheme(pref: ThemePref) {
  const dark =
    pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

/** 设置偏好；from 是被点的元素，圆形从它的中心扩散 */
export function setThemePref(pref: ThemePref, from?: Element | null) {
  const go = () => {
    try {
      localStorage.setItem(THEME_KEY, pref);
    } catch {
      /* 无痕模式等存不了：本次照样切换 */
    }
    applyTheme(pref);
    document.dispatchEvent(new Event(THEME_EVENT));
  };
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => {
      ready: Promise<void>;
      finished: Promise<void>;
    };
  };
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    go();
    return;
  }
  const r = from?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : innerWidth - 60;
  const y = r ? r.top + r.height / 2 : 30;
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.classList.add("owa-theming");
  const vt = doc.startViewTransition(go);
  vt.ready
    .then(() =>
      root.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        {
          duration: 520,
          easing: "cubic-bezier(.2,.8,.2,1)",
          pseudoElement: "::view-transition-new(root)",
        },
      ),
    )
    .catch(() => {});
  vt.finished.finally(() => root.classList.remove("owa-theming"));
}

/** 顶栏按钮：在浅色和深色之间切换（「跟随系统」在账号菜单里选） */
export function toggleTheme(from?: Element | null) {
  setThemePref(isDarkTheme() ? "light" : "dark", from);
}
