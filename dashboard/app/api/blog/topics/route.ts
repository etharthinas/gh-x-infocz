import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { proposeTopics, topicFromUpload, type UploadImage } from "@/lib/blog/claude";
import { bsql } from "@/lib/blog/db";
import { findGaps, gapByKey, gapsForSegment } from "@/lib/blog/gaps";
import { groundKeywords } from "@/lib/blog/keywords";
import { gapOf, sameGap, type GapKey } from "@/lib/blog/types";
import { systemPrompt, topicsPrompt, uploadPrompt } from "@/lib/blog/prompts";
import { parseUpload } from "@/lib/blog/upload";

export const maxDuration = 300;

export async function GET(req: NextRequest) {
  await connection();
  // ?q=: 본문까지 찾아 맞는 주제 id만 돌려준다 (제목·설명은 화면에서 바로 거른다)
  const q = req.nextUrl.searchParams.get("q")?.trim();
  if (q) {
    const like = "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const hits = await bsql<{ id: string; snippet: string | null }[]>`
      select t.id::text, (select substr(d.body_md, greatest(strpos(lower(d.body_md), lower(${q})) - 40, 1), 120)
                          from blog.drafts d where d.topic_id = t.id and d.body_md ilike ${like} order by d.updated_at desc limit 1) as snippet
      from blog.topics t
      where t.spec::text ilike ${like} or exists (select 1 from blog.drafts d where d.topic_id = t.id and d.body_md ilike ${like})`;
    return NextResponse.json(hits);
  }
  const rows = await bsql`
    select t.*, count(d.id)::int as draft_count,
           greatest(t.updated_at, max(d.updated_at)) as touched_at,
           coalesce(array_agg(distinct d.published_url) filter (where d.published_url is not null), '{}') as published,
           (array_agg(d.status order by d.created_at desc))[1] as latest_status,
           -- 검토할 곳: 시장의 원본 언어 초안(없으면 다른 원본) 최신 버전의 [확인 필요] 표시 수
           (select (length(x.body_md) - length(replace(x.body_md, '[확인 필요', ''))) / length('[확인 필요') from blog.drafts x
             where x.topic_id = t.id and x.channel in ('blog_ko', 'blog_en') and x.status in ('ready', 'approved') and x.body_md is not null
             order by (x.channel = case when t.spec->>'market' = 'us_security' then 'blog_en' else 'blog_ko' end) desc, x.id desc limit 1)::int as flags,
           coalesce(array_agg(distinct d.channel) filter (where d.id is not null), '{}') as channels,
           -- 초안 언어: 영문 원본, 영문에서 만든 LinkedIn은 en. 초안이 없으면 시장으로 정한다
           coalesce(array_agg(distinct case when d.channel = 'blog_en' or (d.channel = 'linkedin' and p.channel = 'blog_en') then 'en' else 'ko' end)
                    filter (where d.id is not null),
                    array[case when t.spec->>'market' = 'us_security' then 'en' else 'ko' end]) as langs
    from blog.topics t left join blog.drafts d on d.topic_id = t.id left join blog.drafts p on p.id = d.parent_id
    group by t.id order by t.created_at desc limit 200`;
  return NextResponse.json(rows);
}

// 근거는 매일 측정 최근 7일 (lib/blog/gaps.ts).
// 본문 없음: 놓친 답변이 많은 질문군 15개에서 주제 5개. JSON {gap}: 그 질문군 하나에서 주제 2개. JSON {segment: {market, stage}}: 현황의 구간 하나에서 2개.
// 그 밖의 JSON: 직접 올린 이미지·메모로 주제 1개.
export async function POST(req: NextRequest) {
  const body = req.headers.get("content-type")?.includes("application/json") ? await req.json().catch(() => null) : null;
  const seg = body?.segment as { market?: string; stage?: string } | undefined;
  if (body && !body.gap && !seg) return fromUpload(body);
  try {
    const key = body?.gap as GapKey | undefined;
    const [all, existing] = await Promise.all([
      seg ? gapsForSegment(String(seg.market), String(seg.stage)) : key ? gapByKey({ market: String(key.market), stage: String(key.stage), topic: String(key.topic) }) : findGaps(),
      bsql<{ title: string }[]>`select spec->>'title' as title from blog.topics where status <> 'rejected'`,
    ]);
    const gaps = key ? all.filter((g) => sameGap(g, key)) : all;
    if (!gaps.length) return NextResponse.json({ error: seg ? "이 구간은 최근 7일 매일 측정 답변이 없어요" : "이 질문군은 목록에서 빠졌어요. 새로 고쳐 주세요" }, { status: 400 });
    const topics = await proposeTopics(await systemPrompt(), topicsPrompt(gaps, existing.map((r) => r.title), key || seg ? 2 : 5), { phase: "propose" });
    const ids: number[] = [];
    for (const s of topics) {
      // 키워드는 같은 시장·단계 질문군의 근거 후보 안에서만, 근거 수치는 데이터에서 붙인다
      const cands = gaps.filter((g) => g.market === s.market && g.stage === s.stage).flatMap((g) => g.keywords ?? []);
      s.keywords = groundKeywords(s.keywords ?? [], cands, s.type);
      const gap = gapOf(s.queries, gaps) ?? (gaps.length === 1 ? gaps[0] : undefined);
      const spec = gap ? { ...s, gap: { market: gap.market, stage: gap.stage, topic: gap.topic } } : s;
      const [r] = await bsql<{ id: number }[]>`insert into blog.topics (spec) values (${bsql.json(spec)}) returning id`;
      ids.push(r.id);
    }
    return NextResponse.json({ ids });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}

async function fromUpload(body: unknown) {
  const up = parseUpload(body);
  if ("error" in up) return NextResponse.json({ error: up.error }, { status: 400 });
  try {
    const spec = await topicFromUpload(await systemPrompt(), uploadPrompt(up.note, up.images.length), up.images as UploadImage[], { phase: "upload" });
    const [r] = await bsql<{ id: number }[]>`insert into blog.topics (spec) values (${bsql.json({ ...spec, channels: up.channels })}) returning id`;
    return NextResponse.json({ ids: [r.id] });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
