import { NextResponse } from "next/server";
import { connection } from "next/server";
import { proposeTopics } from "@/lib/blog/claude";
import { bsql } from "@/lib/blog/db";
import { findGaps } from "@/lib/blog/gaps";
import { systemPrompt, topicsPrompt } from "@/lib/blog/prompts";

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

export async function POST() {
  try {
    const [gaps, existing] = await Promise.all([
      findGaps(),
      bsql<{ title: string }[]>`select spec->>'title' as title from blog.topics where status <> 'rejected'`,
    ]);
    const topics = await proposeTopics(await systemPrompt(), topicsPrompt(gaps, existing.map((r) => r.title)));
    const ids: number[] = [];
    for (const s of topics) {
      const [r] = await bsql<{ id: number }[]>`insert into blog.topics (spec) values (${bsql.json(s)}) returning id`;
      ids.push(r.id);
    }
    return NextResponse.json({ ids });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
