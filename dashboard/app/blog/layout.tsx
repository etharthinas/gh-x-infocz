import { IBM_Plex_Sans } from "next/font/google";

// blog.infocz.ai와 같은 서체: 라틴은 IBM Plex Sans, 한글은 루트에서 불러온 Pretendard
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex", display: "swap" });

export default function BlogLayout({ children }: LayoutProps<"/blog">) {
  return <div className={`${plex.variable} blog-root`}>{children}</div>;
}
