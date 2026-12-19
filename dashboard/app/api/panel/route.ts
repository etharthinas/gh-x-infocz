import { connection, NextRequest, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";

// 설정 > 측정 질문: 매일 측정 패널 목록과 편집 (db/panel.sql). 바뀐 목록은 다음 수집(03:00 KST)부터 돈다
export type PanelRow = {
  query_id: number; query_text: string; market: string; stage: string; language: string;
  source: "select" | "manual"; since: string; until: string | null; weight: number | null; next_day: string; last_in_group: boolean;
};
const MARKETS = ["kr_ax", "kr_security", "us_security"], STAGES = ["problem", "tech_name", "tech_detail", "vendor"];
const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status });

export async function GET() {
  await connection();
  const rows = await bsql<PanelRow[]>`
    select query_id::int as query_id, query_text, market::text, stage::text, language, source, since::text, until::text, weight, last_in_group,
           public.panel_next_day()::text as next_day
    from blog.panel_queries order by created_at desc, query_id`;
  return NextResponse.json(rows);
}

// 사용자에게 보여 줄 DB 오류 문구 (함수가 raise한 한국어 메시지만 그대로)
const msg = (e: unknown) => {
  const m = (e as { message?: string })?.message ?? "";
  return /[가-힣]/.test(m) ? m : "저장하지 못했어요";
};

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as
    { action?: string; query_id?: number; text?: string; market?: string; stage?: string; force?: boolean } | null;
  if (!b) return bad("json required");
  const id = Number(b.query_id);
  try {
    if (b.action === "add" || b.action === "edit") {
      if (typeof b.text !== "string" || !MARKETS.includes(b.market ?? "") || !STAGES.includes(b.stage ?? "")) return bad("text, market, stage required");
      const [r] = b.action === "add"
        ? await bsql<{ id: number }[]>`select blog.panel_add(${b.text}, ${b.market!}, ${b.stage!}) as id`
        : await bsql<{ id: number }[]>`select blog.panel_edit(${id}, ${b.text}, ${b.market!}, ${b.stage!}) as id`;
      return NextResponse.json({ ok: true, query_id: r.id });
    }
    if (b.action === "remove") {
      if (!Number.isSafeInteger(id) || id <= 0) return bad("query_id required");
      // 뽑힌 질문이 그 층의 마지막 하나면 층 전체가 언급률 계산에서 빠진다: 한 번 더 묻는다
      if (!b.force) {
        const [last] = await bsql<{ last: boolean }[]>`select bool_or(last_in_group) as last from blog.panel_queries where query_id = ${id}`;
        if (last?.last) return bad("이 질문을 빼면 같은 종류의 질문이 하나도 남지 않아, 언급률이 그만큼 전체를 덜 대표하게 돼요. 그래도 뺄까요?", 409);
      }
      await bsql`select blog.panel_remove(${id})`;
      return NextResponse.json({ ok: true });
    }
    return bad("unknown action");
  } catch (e) {
    return bad(msg(e), 409);
  }
}
