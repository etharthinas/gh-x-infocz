import { NextRequest, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";
import { queueDraft } from "@/lib/blog/run";

// 조사 단계가 끝난 초안의 집필 단계를 새 함수 호출로 시작한다. 인증은 proxy.ts(x-blog-internal).
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const id = Number((body as { id?: unknown } | null)?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  // 원자적 선점: 같은 초안에 대한 중복 호출은 하나만 통과(updated_at 갱신으로 stale 판정도 늦춘다)
  const [d] = await bsql`update blog.drafts set updated_at = now()
    where id = ${id} and status = 'writing' and notes is not null and parent_id is null returning id`;
  if (!d) return NextResponse.json({ error: "not waiting for write step" }, { status: 409 });
  queueDraft(id, req.nextUrl.origin);
  return NextResponse.json({ ok: true }, { status: 202 });
}
