import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import "./globals.css";

const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "45 920",
  display: "swap",
});

export const metadata: Metadata = {
  title: "인포시즈 GEO",
  description: "AI 답변 속 인포시즈 노출·인용 분석",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${pretendard.variable} antialiased`}>
      <body className="min-h-[100dvh] font-sans">
        <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-8 px-4 md:px-8">
            <Link href="/" className="text-[15px] font-semibold tracking-tight">
              인포시즈 <span className="text-accent">GEO</span>
            </Link>
            <nav className="flex gap-1 text-sm">
              <Link href="/" className="rounded-md px-3 py-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">탐색</Link>
              <Link href="/insights" className="rounded-md px-3 py-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">콘텐츠 제안</Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
