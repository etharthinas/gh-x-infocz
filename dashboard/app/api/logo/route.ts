import { NextRequest, NextResponse } from "next/server";
import { logoDomain } from "@/lib/entity";

// 업체 로고: 업체 도메인의 파비콘으로 넘긴다. 도메인이 없으면 이름 첫 글자
const CACHE = { "Cache-Control": "private, max-age=86400" };
const HOST = /^[a-z0-9.-]+\.[a-z]{2,}$/i;

function initial(name: string) {
  const ch = [...name.trim()][0] ?? "?";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#e5e7eb"/><text x="16" y="21.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" font-weight="600" fill="#4b5563">${ch.replace(/[<&>"]/g, "")}</text></svg>`;
  return new NextResponse(svg, { headers: { "Content-Type": "image/svg+xml", ...CACHE } });
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const name = sp.get("n");
  const domain = name ? await logoDomain(name) : sp.get("d");
  if (!domain || !HOST.test(domain)) return initial(name ?? domain ?? "?");
  return NextResponse.redirect(`https://www.google.com/s2/favicons?domain=${domain}&sz=64`, { status: 302, headers: CACHE });
}
