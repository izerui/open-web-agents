"use client";

import { BlurInText, HeroGrid, useLongPage } from "@/components/motion/effects";
import { AppShell } from "@/components/shell/app-shell";
import { useEffect, useRef } from "react";
import { AskPanel } from "./ask-panel";
import { AvatarRow } from "./avatar-row";
import { MarketSection } from "./market-section";
import { RecentWork } from "./recent-work";

/**
 * 探索首页(coze-v3,原 /market):说一件事 → 智能体设计器做一个或推荐已有智能体;
 * 你的 AI 同事正在工作(最近会话);市场。
 */
export function ExploreView() {
  // 长页面(原型 longPage):顶栏下的滚动进度条、往下滚时各块浮现一次。滚动容器是外壳的主区
  const scroller = useRef<HTMLElement | null>(null);
  useEffect(() => {
    scroller.current = document.getElementById("main-content");
  }, []);
  useLongPage(scroller);
  // 视差(原型 longPage #parallax):往下滚时头像串跟着下移,滚动距离的 0.35,最多算到 400px
  const avatars = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sc = document.getElementById("main-content");
    const el = avatars.current;
    if (!sc || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onScroll = () => {
      el.style.translate = `0 ${Math.min(sc.scrollTop, 400) * 0.35}px`;
    };
    sc.addEventListener("scroll", onScroll, { passive: true });
    return () => sc.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <AppShell>
      {/* 头部(原型 .hero):复古透视网格 + 流星作背景,大标题逐字浮现 */}
      <div className="owa-hero flex flex-col items-center px-5 pt-11 pb-10 max-md:pt-8">
        <HeroGrid />
        <div ref={avatars}>
          <AvatarRow size={60} avatarClassName="max-md:size-11" />
        </div>
        <h1 className="mt-[22px] mb-2.5 text-center font-display text-[52px] leading-[1.15] font-semibold max-md:text-[28px]">
          <BlurInText>想交给它什么事？</BlurInText>
        </h1>
        <p className="mb-[26px] text-center text-[17px] text-muted-foreground max-md:text-base">
          说一件事，市场里的智能体接手；没有合适的，智能体设计器现场给你做一个。
        </p>
        <AskPanel />
      </div>
      <RecentWork />
      <MarketSection />
    </AppShell>
  );
}
