import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { bsql } from "@/lib/blog/db";
import { forbidden } from "@/lib/blog/guide";
import { queueDraft, startDraft } from "@/lib/blog/run";
import { checkDraft } from "@/lib/blog/check";
import { inblogEnabled } from "@/lib/blog/inblog-api";
import { library } from "@/lib/blog/posts";
import { segmentRate } from "@/lib/blog/gaps";
import { deriveLang, originalsFor, type Channel, type TopicSpec } from "@/lib/blog/types";

export const maxDuration = 300;

const parseId = async (ctx: { params: Promise<{ id: string }> }) => {
  const id = Number((await ctx.params).id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};
const bad = (m: string) => NextResponse.json({ error: m }, { status: 400 });

export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const id = await parseId(ctx);
  if (!id) return bad("bad id");
  const [topic] = await bsql`select * from blog.topics where id = ${id}`;
  if (!topic) return NextResponse.json({ error: "not found" }, { status: 404 });
  const spec = topic.spec as TopicSpec;
  const [rows, posts, names, segment] = await Promise.all([
    bsql`select d.*, p.channel as parent_channel from blog.drafts d left join blog.drafts p on p.id = d.parent_id where d.topic_id = ${id} order by d.channel, d.version`,
    library({ excludeTopic: id }),
    forbidden(),
    // 이 주제의 구간(시장 × 단계) 최근 7일 매일 측정 언급률. 측정 DB가 안 되면 빼고 그린다
    spec.market && spec.stage ? segmentRate(spec.market, spec.stage).catch((e) => { console.error(e); return null; }) : null,
  ]);
  // 저장된 checks는 생성 시점 기준이라 낡을 수 있다. 표시용은 항상 다시 계산한다 (블로그 링크는 같은 언어 글 기준)
  const urls = (lang: string) => posts.filter((p) => p.lang === lang).map((p) => p.url);
  const drafts = rows.map((d) => ({
    ...d,
    checks: d.body_md ? checkDraft(d.body_md, d.channel, (topic.spec as TopicSpec).keywords, urls(deriveLang(d.channel as Channel, (d.parent_channel ?? d.channel) as Channel)), names, d.inblog) : d.checks,
  }));
  return NextResponse.json({ topic, drafts, posts, segment, inblog_api: inblogEnabled() });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = await parseId(ctx);
  if (!id) return bad("bad id");
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return bad("bad body");
  const { action } = body as { action?: string };
  // 보관: 목록에서 숨긴다. 보관 해제하면 전 상태로 돌아간다
  if (action === "archive") {
    await bsql`update blog.topics set archived_from = status, status = 'archived', updated_at = now() where id = ${id} and status not in ('archived', 'writing')`;
    return NextResponse.json({ ok: true });
  }
  if (action === "unarchive") {
    await bsql`update blog.topics set status = coalesce(archived_from, 'drafted'), archived_from = null, updated_at = now() where id = ${id} and status = 'archived'`;
    return NextResponse.json({ ok: true });
  }
  if (action === "reject") {
    await bsql`update blog.topics set status = 'rejected', updated_at = now() where id = ${id} and status = 'proposed'`;
    return NextResponse.json({ ok: true });
  }
  if (action !== "approve") return NextResponse.json({ error: "bad action" }, { status: 400 });
  // 주제 상태 변경과 초안 행 생성은 한 트랜잭션: 하나라도 실패하면 주제가 writing에 갇히지 않는다
  // 직접 올린 주제는 국문·영문 원본을 함께 만들 수 있다
  const ids = await bsql.begin(async (tx) => {
    const [t] = await tx<{ spec: TopicSpec }[]>`
      update blog.topics set status = 'writing', updated_at = now() where id = ${id} and status = 'proposed' returning spec`;
    if (!t) return null;
    const out: number[] = [];
    for (const c of originalsFor(t.spec)) out.push(await startDraft(id, c, null, null, tx));
    return out;
  });
  if (ids == null) return NextResponse.json({ error: "not in proposed state" }, { status: 409 });
  for (const d of ids) queueDraft(d, req.nextUrl.origin);
  return NextResponse.json({ ok: true, draft_id: ids[0], draft_ids: ids });
}
