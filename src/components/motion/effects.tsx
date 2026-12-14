"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import { THEME_EVENT } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";

/*
 * 效果库(原型 owa.js OWA.fx,参数逐项照抄;样式在 globals.css「效果库」段)。
 * 规则:只动 transform / opacity;触屏和「减少动态效果」时不挂鼠标类效果;循环动画只在看得见时跑。
 */

const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

/**
 * 全站常驻的小效果,挂在根布局一次:
 *   点击涟漪(#ripple):按钮按下时从按下处荡开一圈
 *   边框追光(#glow):统计格、首页市场卡片共用一个鼠标光源,离得近的边框亮起来
 *   可变字重(#varfont):顶栏文字标,鼠标附近的字母变粗
 */
export function GlobalEffects() {
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const b = (e.target as Element | null)?.closest<HTMLElement>(
        '[data-slot="button"], .owa-ripple-host',
      );
      if (!b || (b as HTMLButtonElement).disabled || reduce()) return;
      const r = b.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2.2;
      const s = document.createElement("span");
      s.className = "owa-ripple";
      s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
      if (getComputedStyle(b).position === "static") b.style.position = "relative";
      b.style.overflow = "hidden";
      b.append(s);
      window.setTimeout(() => s.remove(), 600);
    };
    let mx = -9999;
    let my = -9999;
    let raf = 0;
    const frame = () => {
      raf = 0;
      const glows = [...document.querySelectorAll<HTMLElement>(".owa-stat, .owa-glow-card")].map(
        (el) => ({ el, r: el.getBoundingClientRect() }),
      );
      for (const { el, r } of glows) {
        el.classList.add("owa-glow");
        if (r.bottom < 0 || r.top > innerHeight) continue;
        const dx = Math.max(r.left - mx, 0, mx - r.right);
        const dy = Math.max(r.top - my, 0, my - r.bottom);
        const dist = Math.hypot(dx, dy);
        el.style.setProperty("--gx", `${mx - r.left}px`);
        el.style.setProperty("--gy", `${my - r.top}px`);
        el.style.setProperty("--go", dist > 160 ? "0" : (1 - dist / 160).toFixed(2));
      }
      for (const s of document.querySelectorAll<HTMLElement>(".owa-vf")) {
        const r = s.getBoundingClientRect();
        const near = my > r.top - 20 && my < r.bottom + 20;
        const d = Math.abs(mx - (r.left + r.width / 2));
        if (near)
          s.style.setProperty("--w", String(Math.round(600 + 300 * Math.max(0, 1 - d / 40))));
        else s.style.removeProperty("--w");
      }
    };
    const move = (e: PointerEvent) => {
      if (!fine() || reduce()) return;
      mx = e.clientX;
      my = e.clientY;
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const leave = () => {
      mx = my = -9999;
      if (!raf) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    const stopCount = watchStatCountUp();
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(raf);
      stopCount();
    };
  }, []);
  return null;
}

/**
 * 数字滚动(原型 owa.js countUp):每个页面第一次出现统计格(.owa-stat,第二个子元素是数字)时,
 * 数字从 0 滚到当前值,0.7 秒、缓出,保留千分位、小数和前后缀。
 * 只在「第一次打开」那一批:之后刷新、重试、切页签再出现的统计格直接显示(motion.md)。
 * 换了地址算新页面,重新允许一次。React 在滚动途中改了数字就停手,不覆盖新值。
 */
function watchStatCountUp(): () => void {
  let path = "";
  let armed = false;
  let closing = 0;
  let giveUp = 0;
  const run = () => {
    if (location.pathname !== path) {
      path = location.pathname;
      armed = true;
      window.clearTimeout(closing);
      closing = 0;
      // 没有统计格的页面(如对话)不一直盯着:进页 10 秒后数据还没到,也就不算「第一次打开」了
      window.clearTimeout(giveUp);
      giveUp = window.setTimeout(() => {
        armed = false;
      }, 10_000);
    }
    if (!armed) return;
    const values = [...document.querySelectorAll<HTMLElement>(".owa-stat > :nth-child(2)")];
    let started = false;
    for (const el of values) {
      if (el.dataset.counted) continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode() as Text | null;
      while (node && !/\d/.test(node.data)) node = walker.nextNode() as Text | null;
      if (!node) continue;
      el.dataset.counted = "1";
      started = true;
      if (!reduce()) countUp(node);
    }
    // 同一批里的统计格可能分几帧挂上来,留 150ms 收齐,之后这一页不再滚
    if (started && !closing)
      closing = window.setTimeout(() => {
        armed = false;
      }, 150);
  };
  const mo = new MutationObserver(run);
  mo.observe(document.body, { childList: true, subtree: true });
  run();
  return () => {
    mo.disconnect();
    window.clearTimeout(closing);
    window.clearTimeout(giveUp);
  };
}

function countUp(node: Text, ms = 700) {
  const txt = node.data;
  const m = /-?[\d,]*\.?\d+/.exec(txt);
  if (!m) return;
  const raw = m[0];
  const to = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(to) || to === 0) return;
  const dec = (raw.split(".")[1] ?? "").length;
  const comma = raw.includes(",");
  const fmt = (v: number) =>
    comma
      ? v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })
      : v.toFixed(dec);
  const head = txt.slice(0, m.index);
  const tail = txt.slice(m.index + raw.length);
  const t0 = performance.now();
  let wrote = txt;
  const step = (t: number) => {
    // React 换了内容(数据刷新了),以它为准
    if (node.data !== wrote) return;
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    wrote = k < 1 ? head + fmt(to * e) + tail : txt;
    node.data = wrote;
    if (k < 1) requestAnimationFrame(step);
  };
  wrote = head + fmt(0) + tail;
  node.data = wrote;
  requestAnimationFrame(step);
}

/** 可变字重的文字(#varfont):每个字母单独一格,鼠标靠近变粗 */
export function VarFontText({ text }: { text: string }) {
  return (
    <>
      {[...text].map((ch, i) =>
        ch === " " ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: 字母位置固定
          <span key={i}>{"\u00a0"}</span>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: 字母位置固定
          <span key={i} className="owa-vf">
            {ch}
          </span>
        ),
      )}
    </>
  );
}

/**
 * 展示页主标题逐字模糊渐显(#blurin):每字 45ms、模糊 12px、下移 12px;读屏仍读整句。
 * 「\n」画成换行(减少动效、首帧未开动效时也一样)。
 * 一句标题拆成几段分别渲染时(中间夹着 MarkWord 等),后一段传 start = 前面已有的字数,
 * 延迟接着往下数,整句仍是一个字一个字依次出来(原型 blurIn 对整个标题连续计数)。
 */
export function BlurInText({ children, start = 0 }: { children: string; start?: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(!reduce()), []);
  if (!on)
    return (
      <>
        {children.split("\n").map((line, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 行位置固定
          <Fragment key={k}>
            {k > 0 && <br />}
            {line}
          </Fragment>
        ))}
      </>
    );
  let i = start;
  return (
    <span aria-label={children}>
      {[...children].map((ch, k) =>
        ch === "\n" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: 字位置固定
          <br key={k} />
        ) : !ch.trim() ? (
          ch
        ) : (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: 字位置固定
            key={k}
            aria-hidden="true"
            className="owa-bt"
            style={{ animationDelay: `${i++ * 45}ms` }}
          >
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

/** 荧光笔圈注(#notation):给标题里的关键词画一笔,1 秒后从左往右刷上 */
export function MarkWord({ children }: { children: ReactNode }) {
  return <span className="owa-mark">{children}</span>;
}

/** 打字机 + 轮换示例(#typing):输入框没内容、没聚焦时,占位文字逐字打出、删掉、换下一句 */
export function useTypingPlaceholder(
  ref: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>,
  words: readonly string[],
  prefix = "比如：",
) {
  useEffect(() => {
    const ta = ref.current;
    if (!ta || reduce() || !words.length) return;
    let w = 0;
    let i = 0;
    let del = false;
    let timer = 0;
    const tick = () => {
      if (!ta.isConnected) return;
      if (ta.value || document.activeElement === ta) {
        ta.placeholder = prefix + words[0];
        timer = window.setTimeout(tick, 600);
        return;
      }
      const s = words[w] ?? "";
      i += del ? -1 : 1;
      ta.placeholder = prefix + s.slice(0, i) + (del || i < s.length ? "▍" : "");
      let wait = del ? 28 : 70;
      if (!del && i >= s.length) {
        del = true;
        wait = 2200;
      } else if (del && i <= 0) {
        del = false;
        w = (w + 1) % words.length;
        wait = 400;
      }
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, 1200);
    return () => window.clearTimeout(timer);
  }, [ref, words, prefix]);
}

/** 乱码解码(#scramble):Key 明文出现时从乱码「破译」成真实内容,0.9 秒 */
export function ScrambleText({ text, className }: { text: string; className?: string }) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (reduce() || text.length < 12) {
      setShown(text);
      return;
    }
    const CH = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      setShown(
        [...text]
          .map((c, i) =>
            i < text.length * k || c === "_" || c === "-" ? c : CH[(Math.random() * CH.length) | 0],
          )
          .join(""),
      );
      if (k < 1) raf = requestAnimationFrame(step);
      else setShown(text);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text]);
  return <span className={cn("owa-scr", className)}>{shown}</span>;
}

/** 颗粒(#grain):整块背景上一层很淡的噪点 */
export function Grain() {
  return <i className="owa-grain" aria-hidden="true" tabIndex={-1} />;
}

/** 极光(#aurora):四条竖向光带缓慢摆动(登录页品牌区) */
export function Aurora() {
  return (
    <div className="owa-aurora" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

/** 首页头部:复古透视网格 + 四颗流星(PawMaaS 官网首屏同款) */
export function HeroGrid() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(!reduce()), []);
  if (!on) return null;
  return (
    <>
      <div className="owa-grid" aria-hidden="true">
        <i />
      </div>
      {[12, 34, 58, 81].map((x, k) => (
        <i
          key={x}
          className="owa-meteor"
          aria-hidden="true"
          tabIndex={-1}
          style={{ left: `${x}%`, animationDelay: `${k * 1.3}s` }}
        />
      ))}
    </>
  );
}

/** 点阵光场(#dots):鼠标附近的点被推开、亮起;点击荡开一圈冲击波;打开 0.9 秒后自己荡一圈 */
export function DotField({ wx, wy }: { wx?: number; wy?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const host = cv?.parentElement;
    if (!cv || !host || reduce()) return;
    const g = cv.getContext("2d");
    if (!g) return;
    const GAP = 18;
    const RAD = 120;
    let W = 0;
    let H = 0;
    let pts: { x: number; y: number; ox: number; oy: number }[] = [];
    let waves: { x: number; y: number; t: number }[] = [];
    let on = false;
    let px = -999;
    let py = -999;
    let raf = 0;
    let base = "";
    let hot = "";
    const colors = () => {
      const css = getComputedStyle(document.documentElement);
      base = css.getPropertyValue("--line-dashed").trim();
      hot = css.getPropertyValue("--warning").trim();
    };
    const draw = () => {
      g.clearRect(0, 0, W, H);
      let busy = false;
      const now = performance.now();
      waves = waves.filter((w) => now - w.t < 1600);
      for (const p of pts) {
        let tx = p.ox;
        let ty = p.oy;
        let heat = 0;
        const dx = p.ox - px;
        const dy = p.oy - py;
        const d = Math.hypot(dx, dy);
        if (d < RAD) {
          const f = (1 - d / RAD) ** 2;
          tx += (dx / (d || 1)) * f * 14;
          ty += (dy / (d || 1)) * f * 14;
          heat = f;
        }
        for (const w of waves) {
          const rr = ((now - w.t) / 1600) * Math.max(W, H) * 0.9;
          const wd = Math.hypot(p.ox - w.x, p.oy - w.y);
          const band = Math.abs(wd - rr);
          if (band < 26) {
            const f = (1 - band / 26) * (1 - (now - w.t) / 1600);
            tx += ((p.ox - w.x) / (wd || 1)) * f * 10;
            ty += ((p.oy - w.y) / (wd || 1)) * f * 10;
            heat = Math.max(heat, f);
          }
        }
        p.x += (tx - p.x) * 0.2;
        p.y += (ty - p.y) * 0.2;
        if (Math.abs(p.x - p.ox) > 0.1 || Math.abs(p.y - p.oy) > 0.1) busy = true;
        g.globalAlpha = 0.35 + heat * 0.65;
        g.fillStyle = heat > 0.05 ? hot : base;
        g.beginPath();
        g.arc(p.x, p.y, 1.1 + heat * 1.8, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      raf = on || busy || waves.length ? requestAnimationFrame(draw) : 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const size = () => {
      const r = host.getBoundingClientRect();
      const dpr = devicePixelRatio;
      W = r.width;
      H = r.height;
      cv.width = W * dpr;
      cv.height = H * dpr;
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      pts = [];
      for (let y = GAP / 2; y < H; y += GAP)
        for (let x = GAP / 2; x < W; x += GAP) pts.push({ x, y, ox: x, oy: y });
      colors();
      draw();
    };
    const pos = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const move = (e: PointerEvent) => {
      [px, py] = pos(e);
      on = true;
      kick();
    };
    const leave = () => {
      px = py = -999;
      on = false;
      kick();
    };
    const downEv = (e: PointerEvent) => {
      const [x, y] = pos(e);
      waves.push({ x, y, t: performance.now() });
      kick();
    };
    const theme = () => {
      colors();
      kick();
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    host.addEventListener("pointerdown", downEv);
    document.addEventListener(THEME_EVENT, theme);
    const ro = new ResizeObserver(size);
    ro.observe(host);
    const first = window.setTimeout(() => {
      if (!W) return;
      waves.push({ x: wx ?? W * 0.3, y: wy ?? H * 0.42, t: performance.now() });
      kick();
    }, 900);
    return () => {
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      host.removeEventListener("pointerdown", downEv);
      document.removeEventListener(THEME_EVENT, theme);
      ro.disconnect();
      cancelAnimationFrame(raf);
      window.clearTimeout(first);
    };
  }, [wx, wy]);
  return <canvas ref={ref} className="owa-dots" aria-hidden="true" tabIndex={-1} />;
}

export type FeedEvent = {
  agent: string;
  name: string;
  text: string;
  /** 头像(与 AgentAvatar 的 icon 同一种写法);不传时按 agent id 算颜色和眼睛 */
  icon?: string | null;
};

/** 通知动态列表(#alist):新的一条从顶部展开把旧的推下去,2.8 秒一条,最多留 5 条 */
export function LiveFeed({ events }: { events: readonly FeedEvent[] }) {
  const [items, setItems] = useState<{ id: number; ev: FeedEvent; enter: boolean }[]>([]);
  const seq = useRef(0);
  useEffect(() => {
    if (!events.length) return;
    const push = () => {
      const id = seq.current++;
      const ev = events[id % events.length] as FeedEvent;
      setItems((old) => [{ id, ev, enter: true }, ...old].slice(0, 5));
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          setItems((old) => old.map((x) => (x.id === id ? { ...x, enter: false } : x))),
        ),
      );
    };
    for (let j = 0; j < 3; j++) push();
    if (reduce()) return;
    const t = window.setInterval(() => {
      if (!document.hidden) push();
    }, 2800);
    return () => window.clearInterval(t);
  }, [events]);
  return (
    <div className="owa-feed" aria-hidden="true">
      {items.map((it, j) => (
        <div key={it.id} className={cn("fi", it.enter && "enter")}>
          <div>
            <div className="r">
              <AgentAvatar id={it.ev.agent} icon={it.ev.icon} size={22} />
              <span>
                <b>{it.ev.name}</b> {it.ev.text}
              </span>
              <span className="t">{j ? `${j * 3} 秒前` : "刚刚"}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** 无限跑马灯(#marquee):一排胶囊向左匀速滚,悬停暂停;内容复制一份接上 */
export function Marquee({ children }: { children: ReactNode }) {
  return (
    <div className="owa-marquee">
      <div className="trk">
        {children}
        <div aria-hidden="true" className="contents" inert>
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * 长页面(#progress #reveal):顶栏下方一条滚动进度;往下滚时新进入视野的块从下方浮现一次。
 * 传入滚动容器;要浮现的块加 data-reveal。
 */
export function useLongPage(scroller: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    const bar = document.createElement("div");
    bar.className = "owa-sprog";
    document.body.append(bar);
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
      },
      { root: sc, threshold: 0.12 },
    );
    const seen = new WeakSet<Element>();
    const watch = () => {
      sc.querySelectorAll<HTMLElement>("[data-reveal] > *").forEach((el, i) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (el.getBoundingClientRect().top < innerHeight || reduce()) return;
        el.classList.add("owa-sr");
        el.style.transitionDelay = `${(i % 4) * 60}ms`;
        io.observe(el);
      });
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(sc, { childList: true, subtree: true });
    const scroll = () => {
      const p = sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight);
      bar.style.setProperty("--p", p.toFixed(4));
    };
    sc.addEventListener("scroll", scroll, { passive: true });
    return () => {
      sc.removeEventListener("scroll", scroll);
      mo.disconnect();
      io.disconnect();
      bar.remove();
    };
  }, [scroller]);
}
