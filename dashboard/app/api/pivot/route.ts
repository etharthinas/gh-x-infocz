import { NextRequest, NextResponse } from "next/server";
import { AXIS, METRIC } from "@/lib/axes";
import { Q, TABLE, folded, grainOf, metricExpr, parseFilters, run } from "@/lib/db";

// 차트 한 장: x축 × (선택) 분할 × 지표, 필터 적용. 셀마다 응답 수(n)를 함께 돌려 표본이 작은 셀을 표시한다.
const CACHE = { "Cache-Control": "private, max-age=300" };

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const m = sp.get("m") ?? "mention";
  const x = sp.get("x") ?? "engine";
  const s = sp.get("s") || null;
  if (!METRIC[m] || !AXIS[x] || (s && (!AXIS[s] || s === x))) return NextResponse.json({ error: "bad params" }, { status: 400 });
  const f = parseFilters(sp.get("f"));

  const grain = grainOf([x, ...(s ? [s] : []), ...Object.keys(f)], m);
  const T = TABLE[grain];
  const q = new Q();
  const where = q.where(f);

  const xs = folded(x, "x", AXIS[x].top, T, where);
  const sAxis = s ? AXIS[s] : null;
  const sLimit = sAxis && (!sAxis.values || Object.keys(sAxis.values).length > 8) ? 7 : undefined; // 계열은 8개까지, 넘치면 '기타'
  const ss = s ? folded(s, "s", sLimit, T, where) : null;
  const ctes = [xs.cte, ss?.cte].filter(Boolean);
  const extra = grain === "c" ? ", is_infocz, position" : "";

  const pivotSql = `${ctes.length ? `with ${ctes.join(", ")}` : ""}
    select x, s, ${metricExpr(m, grain, !!s)} as v, ${grain === "r" ? "count(*)" : "count(distinct response_id)"}::int as n
    from (select ${xs.expr} as x, ${ss ? ss.expr : "'all'"} as s, response_id, mentioned, own_cited${extra} from ${T} ${where}) t
    group by x, s`;

  const kq = new Q();
  const kWhere = kq.where(f);
  const kGrain = grainOf(Object.keys(f));
  const kpiSql = kGrain === "r"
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
      run("select max(executed_at) as last from dash.response_fact"),
    ]);
    return NextResponse.json({ grain, rows, kpi: { ...kpi, last: meta.last } }, { headers: CACHE });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }
}
