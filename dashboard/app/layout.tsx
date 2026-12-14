import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { Suspense } from "react";
import { InfoczLogo } from "@/components/InfoczLogo";
import { Nav } from "@/components/Nav";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./globals.css";

const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "45 920",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "INFOCZ GEO", template: "%s | INFOCZ GEO" },
  description: "AI 답변 속 인포시즈 노출·인용 분석",
  robots: { index: false, follow: false },
};

// 첫 페인트 전에 화면 모드를 정한다(깜빡임 방지). ThemeToggle의 apply와 같은 규칙
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${pretendard.variable} antialiased`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body className="min-h-[100dvh] bg-canvas font-sans">
        <div className="md:flex">
          <aside className="sticky top-0 z-20 flex items-center gap-4 border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur md:h-[100dvh] md:w-56 md:shrink-0 md:flex-col md:items-stretch md:gap-6 md:border-b-0 md:border-r md:px-3 md:py-5">
            <Link href="/" aria-label="INFOCZ GEO 현황" className="flex shrink-0 items-center gap-2 px-3 text-ink">
              <InfoczLogo className="h-[13px] w-auto" />
              <span className="text-[13px] font-medium tracking-[0.08em] text-ink-3">GEO</span>
            </Link>
            <Suspense fallback={null}><Nav /></Suspense>
            <ThemeToggle />
          </aside>
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </body>
    </html>
  );
}
