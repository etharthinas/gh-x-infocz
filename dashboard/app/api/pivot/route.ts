import { NextRequest, NextResponse } from "next/server";
import { AXIS, METRIC } from "@/lib/axes";
import { Q, TABLE, folded, grainOf, metricExpr, parseFilters, run } from "@/lib/db";
import { PW } from "@/lib/panel";

// 차트 한 장: x축 × (선택) 분할 × 지표, 필터 적용. 셀마다 응답 수(n)를 함께 돌려 표본이 작은 셀을 표시한다.
const CACHE = { "Cache-Control": "private, max-age=300" };

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const m = sp.get("m") ?? "mention";
  const x = sp.get("x") ?? "engine";
  const s = sp.get("s") || null;
  if (!METRIC[m] || !AXIS[x] || (s && (!AXIS[s] || s === x))) return NextResponse.json({ error: "bad params" }, { status: 400 });
  const f = parseFilters(sp.get("f"));
  // src=panel: 매일 측정 질문 150개(분석 화면). 없으면 10월 측정(가이드의 근거 차트)
  const panel = sp.get("src") === "panel";

  const grain = grainOf([x, ...(s ? [s] : []), ...Object.keys(f)], m);
  const T = TABLE[grain];
  const q = new Q();
  const where = q.where(f, [], { panel });

  const xs = folded(x, "x", AXIS[x].top, T, where);
  const sAxis = s ? AXIS[s] : null;
  const sLimit = sAxis && (!sAxis.values || Object.keys(sAxis.values).length > 8) ? 7 : undefined; // 계열은 8개까지, 넘치면 '기타'
  const ss = s ? folded(s, "s", sLimit, T, where) : null;
  const ctes = [xs.cte, ss?.cte].filter(Boolean);
  const extra = grain === "c" ? ", is_infocz, position" : "";

  const rate = m === "mention" ? "mentioned" : m === "own" ? "own_cited" : null;
  // 패널의 비율 지표는 질문 가중치로 환산한다 (언급이 잦은 질문을 일부러 많이 뽑았다). 답변 하나를 한 번만 센다
  const pivotSql = panel && rate
    ? `with ${[PW, ...ctes].join(", ")}
      select x, s, (sum(w) filter (where hit) / nullif(sum(w), 0))::float8 as v, count(*)::int as n
      from (select ${xs.expr} as x, ${ss ? ss.expr : "'all'"} as s, response_id, bool_or(${rate}) hit, max(coalesce(pw.w, 1)) w
            from ${T} left join pw using (query_id, batch) ${where} group by 1, 2, 3) t
      group by x, s`
    : `${ctes.length ? `with ${ctes.join(", ")}` : ""}
    select x, s, ${metricExpr(m, grain, !!s)} as v, ${grain === "r" ? "count(*)" : "count(distinct response_id)"}::int as n
    from (select ${xs.expr} as x, ${ss ? ss.expr : "'all'"} as s, response_id, mentioned, own_cited${extra} from ${T} ${where}) t
    group by x, s`;

  const kq = new Q();
  const kWhere = kq.where(f, [], { panel });
  const kGrain = grainOf(Object.keys(f));
  const kpiSql = panel
    ? `with ${PW}, t as (select response_id, bool_or(mentioned) m, bool_or(own_cited) o, count(*) c, max(coalesce(pw.w, 1)) w
         from ${TABLE[kGrain]} left join pw using (query_id, batch) ${kWhere} group by 1)
       select count(*)::int responses, (sum(w) filter (where m) / sum(w))::float8 mention, (sum(w) filter (where o) / sum(w))::float8 own,
              ${kGrain === "c" ? "sum(c)::int" : "null::int"} citations from t`
    : kGrain === "r"
    ? `select count(*)::int responses, avg(mentioned::int)::float8 mention, avg(own_cited::int)::float8 own, null::int citations
       from dash.response_fact ${kWhere}`
    : `select count(distinct response_id)::int responses,
              (count(distinct response_id) filter (where mentioned))::float8 / nullif(count(distinct response_id), 0) mention,
              (count(distinct response_id) filter (where own_cited))::float8 / nullif(count(distinct response_id), 0) own,
              count(*)::int citations
       from dash.citation_fact ${kWhere}`;

  try {
    const [rows, [kpi], [meta]]: Record<string, unknown>[][] = await Promise.all([
      run(pivotSql, q.params),
      run(kpiSql, kq.params),
      run(`select max(executed_at) as last from dash.response_fact${panel ? " where batch like 'panel-%'" : ""}`),
    ]);
    return NextResponse.json({ grain, rows, kpi: { ...kpi, last: meta.last } }, { headers: CACHE });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }
}
