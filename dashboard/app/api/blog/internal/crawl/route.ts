import { NextResponse } from "next/server";
import { syncSite } from "@/lib/blog/posts";

// 주 1회 사이트 글 수집 + 요점 요약 (vercel.json crons). 인증은 proxy.ts(Authorization: Bearer CRON_SECRET)
export const maxDuration = 300;

export async function GET() {
  try {
    return NextResponse.json({ ok: true, ...(await syncSite()) });
  } catch (e) {
    console.error("weekly crawl failed:", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "crawl failed" }, { status: 502 });
  }
}
