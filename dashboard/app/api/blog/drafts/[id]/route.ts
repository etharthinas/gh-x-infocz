import { after, NextRequest, NextResponse } from "next/server";
import { checkDraft, fixFeedback } from "@/lib/blog/check";
import type { Keyword } from "@/lib/blog/keywords";
import { bsql } from "@/lib/blog/db";
import { queueDraft, retrace, startDraft } from "@/lib/blog/run";
import type { Channel } from "@/lib/blog/types";

export const maxDuration = 300;

type Body =
  | { action: "revise"; feedback: string }
  | { action: "approve" }
  | { action: "derive"; channel: Channel }
  | { action: "retry" }
  | { action: "fix" }
  | { action: "trace" };

const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status });
const isUnique = (e: unknown) => (e as { code?: string })?.code === "23505";

// 같은 (topic, channel, version)을 동시에 만들면 unique 위반 → 이미 진행 중
async function start(origin: string, ...a: Parameters<typeof startDraft>) {
  try {
    const draftId = await startDraft(...a);
    queueDraft(draftId, origin);
    return NextResponse.json({ ok: true, draft_id: draftId });
  } catch (e) {
    if (isUnique(e)) return bad("already in progress", 409);
    throw e;
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return bad("bad id");
  if (!req.headers.get("content-type")?.includes("application/json")) return bad("content-type must be application/json");
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || typeof body !== "object") return bad("bad body");
  const [d] = await bsql<{ topic_id: number; channel: Channel; status: string; body_md: string | null; keywords: Keyword[] | null }[]>`
    select d.topic_id, d.channel, d.status, d.body_md, t.spec->'keywords' as keywords
    from blog.drafts d join blog.topics t on t.id = d.topic_id where d.id = ${id}`;
  if (!d) return bad("not found", 404);

  switch (body.action) {
    case "approve":
      if (d.status !== "ready") return bad("draft not ready", 409);
      const [ok] = await bsql`update blog.drafts set status = 'approved', updated_at = now() where id = ${id} and status = 'ready' returning id`;
      if (!ok) return bad("draft not ready", 409);
      return NextResponse.json({ ok: true });
    case "revise": {
      if (typeof body.feedback !== "string") return bad("feedback required");
      const fb = body.feedback.trim();
      if (!fb || fb.length > 2000) return bad("feedback must be 1-2000 chars");
      if (!["ready", "approved"].includes(d.status)) return bad("draft not ready", 409);
      return start(req.nextUrl.origin, d.topic_id, d.channel, id, fb);
    }
    case "derive":
      // 원본(국문·영문)에서 다른 매체·언어 버전을 만든다. 검토 대기 중인 원본에서도 가능
      if (!["blog_ko", "blog_en", "naver", "linkedin"].includes(body.channel) || body.channel === d.channel) return bad("bad channel");
      if (!["ready", "approved"].includes(d.status) || !["blog_ko", "blog_en"].includes(d.channel))
        return bad("derive needs a finished original", 409);
      return start(req.nextUrl.origin, d.topic_id, body.channel, id, null);
    case "fix": {
      // 점검 실패 항목을 고친 새 버전(revise와 같은 경로, 요청 문구만 자동 생성)
      if (!["ready", "approved"].includes(d.status) || !d.body_md) return bad("draft not ready", 409);
      const checks = checkDraft(d.body_md, d.channel, d.keywords ?? undefined);
      if (checks.every((c) => c.ok)) return bad("no failing checks", 409);
      return start(req.nextUrl.origin, d.topic_id, d.channel, id, fixFeedback(checks));
    }
    case "trace":
      // 가이드 반영 분석만 다시 한다(상태 그대로). 끝나면 trace 열이 채워진다
      if (!["ready", "approved"].includes(d.status) || !d.body_md) return bad("draft not ready", 409);
      after(() => retrace(id));
      return NextResponse.json({ ok: true }, { status: 202 });
    case "retry": {
      // 원자적 선점: 더블클릭 방지. 6분 넘게 writing이면(300초 함수가 중간에 죽음) 재시도 허용
      const [r] = await bsql<{ id: number }[]>`
        update blog.drafts set status = 'writing', error = null, updated_at = now()
        where id = ${id} and (status = 'failed' or (status = 'writing' and updated_at < now() - interval '6 minutes'))
        returning id`;
      if (!r) return bad("only failed or stalled drafts", 409);
      await bsql`update blog.topics set status = 'writing', updated_at = now() where id = ${d.topic_id} and status = 'failed'`;
      queueDraft(id, req.nextUrl.origin);
      return NextResponse.json({ ok: true, draft_id: id });
    }
    default:
      return bad("bad action");
  }
}
