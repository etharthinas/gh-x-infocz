import type { Metadata } from "next";
import localFont from "next/font/local";
import { SectionHeader } from "@/components/SectionHeader";
import { Sidebar } from "@/components/Sidebar";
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

// 첫 페인트 전에 화면 모드와 사이드바 접힘을 정한다(깜빡임 방지). ThemeToggle의 apply와 같은 규칙
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";document.documentElement.dataset.sidebar=localStorage.getItem("sidebar")==="collapsed"?"collapsed":"open"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${pretendard.variable} antialiased`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body className="min-h-[100dvh] bg-canvas font-sans">
        <div className="md:flex">
          <Sidebar />
          <div className="min-w-0 flex-1">
            <div className="mx-auto max-w-[1400px] px-4 pt-8 md:px-8"><SectionHeader /></div>
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
