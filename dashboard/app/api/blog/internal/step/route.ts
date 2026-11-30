import { NextRequest, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";
import { queueDraft } from "@/lib/blog/run";

// 작성 중인 초안의 다음 단계(집필·자동 수정·가이드 추적)를 새 함수 호출로 시작한다. 인증은 proxy.ts(x-blog-internal).
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const id = Number((body as { id?: unknown } | null)?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  // writing인 초안만 받는다(updated_at 갱신으로 stale 판정도 늦춘다). 중복 호출을 막지는 않는다:
  // 단계별 저장이 각자 전제 조건(body_md is null, not fixed, status = 'writing')으로 가드한다
  const [d] = await bsql`update blog.drafts set updated_at = now()
    where id = ${id} and status = 'writing' returning id`;
  if (!d) return NextResponse.json({ error: "not writing" }, { status: 409 });
  queueDraft(id, req.nextUrl.origin);
  return NextResponse.json({ ok: true }, { status: 202 });
}
