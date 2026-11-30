import { NextResponse } from "next/server";
import { connection } from "next/server";
import { proposeTopics } from "@/lib/blog/claude";
import { bsql } from "@/lib/blog/db";
import { findGaps } from "@/lib/blog/gaps";
import { groundKeywords } from "@/lib/blog/keywords";
import { systemPrompt, topicsPrompt } from "@/lib/blog/prompts";

export const maxDuration = 300;

export async function GET() {
  await connection();
  const rows = await bsql`
    select t.*, count(d.id)::int as draft_count,
           (array_agg(d.status order by d.created_at desc))[1] as latest_status,
           coalesce(array_agg(distinct d.channel) filter (where d.id is not null), '{}') as channels,
           -- 초안 언어: 영문 원본, 영문에서 만든 LinkedIn은 en. 초안이 없으면 시장으로 정한다
           coalesce(array_agg(distinct case when d.channel = 'blog_en' or (d.channel = 'linkedin' and p.channel = 'blog_en') then 'en' else 'ko' end)
                    filter (where d.id is not null),
                    array[case when t.spec->>'market' = 'us_security' then 'en' else 'ko' end]) as langs
    from blog.topics t left join blog.drafts d on d.topic_id = t.id left join blog.drafts p on p.id = d.parent_id
    group by t.id order by t.created_at desc limit 200`;
  return NextResponse.json(rows);
}

export async function POST() {
  try {
    const [gaps, existing] = await Promise.all([
      findGaps(),
      bsql<{ title: string }[]>`select spec->>'title' as title from blog.topics where status <> 'rejected'`,
    ]);
    const topics = await proposeTopics(await systemPrompt(), topicsPrompt(gaps, existing.map((r) => r.title)), { phase: "propose" });
    const ids: number[] = [];
    for (const s of topics) {
      // 키워드는 같은 시장·단계 질문군의 근거 후보 안에서만, 근거 수치는 데이터에서 붙인다
      const cands = gaps.filter((g) => g.market === s.market && g.stage === s.stage).flatMap((g) => g.keywords ?? []);
      s.keywords = groundKeywords(s.keywords ?? [], cands, s.type);
      const [r] = await bsql<{ id: number }[]>`insert into blog.topics (spec) values (${bsql.json(s)}) returning id`;
      ids.push(r.id);
    }
    return NextResponse.json({ ids });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
