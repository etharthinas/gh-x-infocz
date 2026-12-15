import { connection, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";
import { syncSite } from "@/lib/blog/posts";
import { run } from "@/lib/db";

// POST(사이트 수집 + 바뀐 글 요점 요약)가 오래 걸린다
export const maxDuration = 300;

// 실제로 있는 글 목록 + 우리 초안 몇 개가 그 글을 링크하는지
export async function GET() {
  await connection();
  const rows = await bsql`
    select p.url, p.title, p.summary, p.category, p.image, p.lang, p.source, p.published_at, p.synced_at, p.draft_id, d.topic_id, p.digest, p.body_md is not null as crawled,
           (select count(distinct x.topic_id)::int from blog.drafts x where x.body_md like '%' || p.url || '%' and x.topic_id is distinct from d.topic_id) as linked_from
    from blog.posts p left join blog.drafts d on d.id = p.draft_id
    order by p.published_at desc nulls last, p.id desc`;
  // 성과: 측정한 AI 답변(10월 측정 + 매일 측정)이 이 글을 출처로 몇 번 썼나. 끝 / 와 # 뒤만 무시하고 같은 주소끼리 센다
  const norm = (u: string) => u.trim().replace(/#.*$/, "").replace(/\/+$/, "");
  let cites = new Map<string, number>();
  try {
    const c = await run<{ u: string; k: number }>(`select rtrim(split_part(url, '#', 1), '/') as u, count(*)::int as k
      from dash.citation_detail where rtrim(split_part(url, '#', 1), '/') = any($1::text[]) group by 1`, [rows.map((r) => norm(String(r.url)))]);
    cites = new Map(c.map((x) => [x.u, x.k]));
  } catch (e) {
    console.error("post citations unavailable:", e);
  }
  return NextResponse.json(rows.map((r) => ({ ...r, cited: cites.get(norm(String(r.url))) ?? 0 })));
}

export async function POST() {
  try {
    return NextResponse.json({ ok: true, ...(await syncSite()) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "sync failed" }, { status: 502 });
  }
}
