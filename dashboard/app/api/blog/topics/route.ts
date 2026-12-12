import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { proposeTopics, topicFromUpload, type UploadImage } from "@/lib/blog/claude";
import { bsql } from "@/lib/blog/db";
import { findGaps } from "@/lib/blog/gaps";
import { gapOf, sameGap, type GapKey } from "@/lib/blog/types";
import { systemPrompt, topicsPrompt, uploadPrompt } from "@/lib/blog/prompts";
import { parseUpload } from "@/lib/blog/upload";

export const maxDuration = 300;

export async function GET() {
  await connection();
  const rows = await bsql`
    select t.*, count(d.id)::int as draft_count,
           (array_agg(d.status order by d.created_at desc))[1] as latest_status
    from blog.topics t left join blog.drafts d on d.topic_id = t.id
    group by t.id order by t.created_at desc limit 200`;
  return NextResponse.json(rows);
}

// 본문 없음: GEO 공백 전체에서 주제 5개. JSON {gap}: 그 공백 하나에서 주제 2개. 그 밖의 JSON: 직접 올린 이미지·메모로 주제 1개.
export async function POST(req: NextRequest) {
  const body = req.headers.get("content-type")?.includes("application/json") ? await req.json().catch(() => null) : null;
  if (body && !body.gap) return fromUpload(body);
  try {
    const [all, existing] = await Promise.all([
      findGaps(),
      bsql<{ title: string }[]>`select spec->>'title' as title from blog.topics where status <> 'rejected'`,
    ]);
    const gaps = body?.gap ? all.filter((g) => sameGap(g, body.gap as GapKey)) : all;
    if (!gaps.length) return NextResponse.json({ error: "이 질문군은 목록에서 빠졌어요. 새로 고쳐 주세요" }, { status: 400 });
    const topics = await proposeTopics(systemPrompt(), topicsPrompt(gaps, existing.map((r) => r.title), body?.gap ? 2 : 5));
    const ids: number[] = [];
    for (const s of topics) {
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
    const spec = await topicFromUpload(systemPrompt(), uploadPrompt(up.note, up.images.length), up.images as UploadImage[]);
    const [r] = await bsql<{ id: number }[]>`insert into blog.topics (spec) values (${bsql.json({ ...spec, channels: up.channels })}) returning id`;
    return NextResponse.json({ ids: [r.id] });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
