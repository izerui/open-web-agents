import { GlobalEffects } from "@/components/motion/effects";
import { LoadProgress } from "@/components/motion/load-progress";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

/*
 * 字体随仓库分发(src/app/fonts,SIL OFL 1.1,许可证同目录),不在构建时从网上拉取。
 *
 * 【为什么】next/font/google 会在构建时联网下载字体,网络一抖整个构建就失败 ——
 * 实际遇到过连续多次因连不上 fonts.gstatic.com 而构建失败。本地文件让构建不依赖外网。
 * 用 Geist / Geist Mono 可变字体(与原型、maas-api 原型同一批文件);中文按字体栈回落到苹方等系统字体。
 * 标题不再用衬线体,和正文同一套字体、600 字重。
 */
// 变量名会成为 @font-face 的字体族名:用具体的名字,别用 sans / mono 这类过于通用的名字
const geist = localFont({
  src: "./fonts/Geist-Variable.woff2",
  weight: "100 900",
  variable: "--font-sans",
  display: "swap",
});

// 会话 ID、文件名、代码预览大量使用等宽字体,不定义就会落到浏览器默认值
const geistMono = localFont({
  src: "./fonts/GeistMono-Variable.woff2",
  weight: "100 900",
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Open Web Agents",
  description: "可自定义专用场景的智能体平台",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="zh-CN"
      className={`${geist.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* 深浅色在画面出来之前定好,避免先闪一下浅色(跟随系统 / 浅色 / 深色,见 src/lib/theme.ts) */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: 固定的内联脚本,不含外部输入 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster />
        <LoadProgress />
        <GlobalEffects />
      </body>
    </html>
  );
}
