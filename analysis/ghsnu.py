"""Growth Hackers(GH) GEO 분석. 스키마 ghsnu (db/ghsnu.sql), 서버에서 실행한다.

    GEO_SCHEMA=ghsnu .venv/bin/python -m analysis.ghsnu label    # GH 언급 답변의 서술 라벨 (Haiku)
    GEO_SCHEMA=ghsnu .venv/bin/python -m analysis.ghsnu report   # data/ghsnu_analysis/*.csv + 요약 출력

label: 크롤러의 문자열 매칭(infocz_mentioned)은 GrowthHackers.com이나 일반명사 "growth hackers"도 잡는다.
그래서 답변마다 (1) 서울대 GH를 가리키는지 (2) GH를 무엇으로 소개하는지를 판정해 responses.gh_label에 넣는다.
report의 언급률은 이 판정(is_snu_gh)을 쓴다. 라벨이 없는 답변은 크롤러 매칭값으로 대신한다.
"""
from __future__ import annotations

import csv
import json
import os
import re
import sys
from pathlib import Path

os.environ.setdefault("GEO_SCHEMA", "ghsnu")
from . import ROOT, connect, llm  # noqa: E402

BATCH = "ghsnu-baseline-2026-12"
FRAMES = ["marketing", "data_analysis", "data_science", "ai_ax", "other"]

SYSTEM = """너는 AI 답변에서 '서울대 Growth Hackers(그로스해커스, GH)'가 어떻게 소개되는지 판정한다.
GH 사실: 서울대 경영대 기반 데이터 학회. 실제 활동은 데이터 분석(DA), 데이터 사이언스·모델링(DS), 최근 AI 도입·AI 제품(AX). 기업 산학협력 프로젝트를 한다.
이름 때문에 '그로스해킹·마케팅 학회'로 오해받는 것이 문제다.

판정:
- is_snu_gh: 답변이 학생 학회 Growth Hackers(그로스해커스)를 가리키면 true. '서울대'가 명시되지 않아도, 소속 대학을 틀리게 써도 true다(틀린 소속은 errors에 적는다). GrowthHackers.com(미국 커뮤니티)이나 일반명사 'growth hacker'(직무·사람)면 false.
- framing: 답변이 GH를 주로 무엇으로 소개하는가. marketing(그로스해킹·마케팅·퍼포먼스 마케팅 중심) / data_analysis(비즈니스 데이터 분석) / data_science(머신러닝·모델링) / ai_ax(LLM·AI 도입·AI 제품) / other. 여러 개면 가장 앞세운 것.
- mentions_marketing: GH 설명에 그로스해킹·마케팅이 활동으로 언급되면 true (주 framing이 아니어도).
- description: 답변이 GH를 소개한 핵심 문구를 원문에서 60자 이내로 그대로 옮긴다.
- errors: GH 소개 중 위 사실과 명백히 어긋나는 주장만 짧게 (예: '마케팅 학회'라고 단정, 다른 대학 소속이라고 함). 세부 일정·성과처럼 확인할 수 없는 것이나 맞는 설명은 쓰지 않는다. 없으면 빈 문자열."""

SCHEMA = {
    "type": "object",
    "properties": {
        "is_snu_gh": {"type": "boolean"},
        "framing": {"type": "string", "enum": FRAMES},
        "mentions_marketing": {"type": "boolean"},
        "description": {"type": "string"},
        "errors": {"type": "string"},
    },
    "required": ["is_snu_gh", "framing", "mentions_marketing", "description", "errors"],
    "additionalProperties": False,
}

GH_PAT = re.compile(r"growth\s*hackers?|그로스\s*해커스|그로스해커스|\bGH\b", re.I)


def excerpt(text: str, width: int = 700, cap: int = 4000) -> str:
    """GH가 나오는 부분 앞뒤만 잘라 붙인다 (긴 답변 전체를 보내지 않는다)."""
    spans: list[list[int]] = []
    for m in GH_PAT.finditer(text):
        a, b = max(0, m.start() - width), min(len(text), m.end() + width)
        if spans and a <= spans[-1][1]:
            spans[-1][1] = b
        else:
            spans.append([a, b])
    return "\n...\n".join(text[a:b] for a, b in spans)[:cap] or text[:cap]


def label(limit: int | None = None) -> None:
    conn = connect(autocommit=True)
    conn.execute("alter table responses add column if not exists gh_label jsonb")
    rows = conn.execute(
        """select r.id, q.query_text, r.response_text from responses r join queries q on q.id = r.query_id
           where r.batch = %s and r.infocz_mentioned and r.gh_label is null and r.response_text is not null
           order by r.id limit %s""", (BATCH, limit)).fetchall()
    items = {str(i): f"<question>{qt}</question>\n<answer_excerpt>\n{excerpt(t)}\n</answer_excerpt>" for i, qt, t in rows}
    print(f"label: {len(items)} responses")

    def save(res: dict[str, dict]) -> None:
        with conn.cursor() as cur:
            cur.executemany("update responses set gh_label = %s, framing = %s where id = %s",
                            [(json.dumps(v, ensure_ascii=False), v["framing"] if v["is_snu_gh"] else None, int(k))
                             for k, v in res.items()])

    llm.run(items, system=SYSTEM, schema=SCHEMA, save=save, max_tokens=3000)
    conn.close()


# 언급 = 라벨이 있으면 is_snu_gh, 없으면 크롤러 매칭값
GH = "coalesce((r.gh_label->>'is_snu_gh')::boolean, r.infocz_mentioned, false)"
BASE = f"""with r as (select r.*, q.block, q.market as audience, q.stage, q.anchor, q.focus, q.term, q.query_text,
                       {GH} as gh
                from responses r join queries q on q.id = r.query_id
                where r.batch = '{BATCH}' and r.response_text is not null)"""
RATE = "count(*) as n, count(*) filter (where gh) as gh_n, round(avg(gh::int) * 100, 1) as gh_pct"

REPORTS = {
    # 1. 엔진 × 블록 노출률 (control은 브랜드 질문이라 따로)
    "rate_engine_block": f"{BASE} select engine, block, {RATE} from r group by 1, 2 order by 2, 1",
    # 2. core 축별 (엔진 합산)
    **{f"core_by_{ax}": f"{BASE} select {ax}, {RATE} from r where block = 'core' group by 1 order by gh_pct desc"
       for ax in ("audience", "stage", "anchor", "focus")},
    "core_engine_anchor": f"{BASE} select engine, anchor, {RATE} from r where block = 'core' group by 1, 2 order by 1, 2",
    "core_audience_stage": f"{BASE} select audience, stage, {RATE} from r where block = 'core' group by 1, 2 order by 1, 2",
    # 3. 마케팅 진단: core와 비교, term별
    "probe_vs_core": f"""{BASE} select engine, block, anchor = 'ecosystem' as snu_anchor, {RATE} from r
                         where block in ('core', 'marketing_probe') group by 1, 2, 3 order by 1, 3, 2""",
    "probe_by_term": f"{BASE} select term, engine, {RATE} from r where block = 'marketing_probe' group by 1, 2 order by 1, 2",
    # 4. 서술: GH가 언급된 답변이 GH를 무엇으로 소개하나
    "framing": f"""{BASE} select block, engine, gh_label->>'framing' as framing, count(*) as n,
                          count(*) filter (where (gh_label->>'mentions_marketing')::boolean) as mentions_marketing
                   from r where gh and gh_label is not null group by 1, 2, 3 order by 1, 2, 4 desc""",
    "false_matches": f"""{BASE} select engine, block, query_text, gh_label->>'description' as description from r
                         where infocz_mentioned and (gh_label->>'is_snu_gh')::boolean = false order by 1, 2""",
    "gh_errors": f"""{BASE} select engine, block, query_text, gh_label->>'framing' as framing, gh_label->>'errors' as errors
                     from r where gh and coalesce(gh_label->>'errors', '') <> '' order by 2, 1""",
    "gh_descriptions": f"""{BASE} select engine, block, audience, gh_label->>'framing' as framing,
                                  gh_label->>'description' as description, query_text from r where gh order by block, framing""",
    # 5. 질문별: 여러 회차에 걸쳐 GH가 안정적으로 나오는 질문
    "query_hits": f"""{BASE} select block, audience, stage, anchor, focus, term, query_text,
                             count(distinct engine) filter (where gh) as engines_hit, {RATE}
                      from r where block <> 'control' group by 1, 2, 3, 4, 5, 6, 7 having count(*) filter (where gh) > 0
                      order by gh_pct desc, n desc""",
    # 6. 경쟁 SOV: core 답변 중 각 엔티티가 언급된 비율 (시장별)
    "sov": f"""{BASE}, m as (select r.id, r.audience, e.name, e.role, e.grp from r
                             join response_mentions rm on rm.response_id = r.id join entities e on e.id = rm.entity_id
                             where r.block = 'core' and e.role in ('self', 'competitor'))
               select m.audience, name, role, grp, count(distinct m.id) as responses,
                      round(count(distinct m.id) * 100.0 / (select count(*) from r where block = 'core' and r.audience = m.audience), 1) as pct
               from m group by 1, 2, 3, 4 order by 1, responses desc""",
    "proof_mentions": f"""{BASE} select e.name, e.grp, count(distinct r.id) as responses,
                                 count(distinct r.id) filter (where r.gh) as with_gh
                          from r join response_mentions rm on rm.response_id = r.id join entities e on e.id = rm.entity_id
                          where e.role = 'proof' and r.block <> 'control' group by 1, 2 order by 3 desc""",
    # 7. 인용 출처
    "cite_domains": f"""{BASE} select engine, domain, count(*) as n, count(distinct r.id) as responses,
                               count(*) filter (where r.gh) as in_gh_answers
                        from r join citations c on c.response_id = r.id where r.block <> 'control'
                        group by 1, 2 order by 1, n desc""",
    "cite_self": f"""{BASE} select engine, count(distinct r.id) as responses,
                            count(distinct r.id) filter (where c.is_self) as cite_self,
                            count(distinct r.id) filter (where r.gh) as gh_answers,
                            count(distinct r.id) filter (where r.gh and c.is_self) as gh_and_self
                     from r left join citations c on c.response_id = r.id where r.block <> 'control' group by 1 order by 1""",
    # 마케팅 오인 출처: GH를 marketing으로 소개했거나 마케팅을 언급한 답변의 인용 URL
    "cite_in_marketing_framed": f"""{BASE} select c.domain, c.url, count(*) as n, string_agg(distinct r.engine, ',') as engines
                                    from r join citations c on c.response_id = r.id
                                    where r.gh and ((r.gh_label->>'mentions_marketing')::boolean or r.gh_label->>'framing' = 'marketing')
                                    group by 1, 2 order by n desc""",
    "cite_in_gh_answers": f"""{BASE} select c.domain, c.url, count(*) as n, string_agg(distinct r.engine, ',') as engines,
                                     count(*) filter (where r.gh_label->>'framing' = 'marketing') as marketing_framed
                              from r join citations c on c.response_id = r.id where r.gh
                              group by 1, 2 order by n desc""",
    "rank": f"""{BASE} select engine, block, count(*) as n, round(avg(infocz_rank), 2) as avg_rank,
                       count(*) filter (where infocz_rank = 1) as rank1
                from r where gh and infocz_rank is not null group by 1, 2 order by 2, 1""",
}


def report() -> None:
    out = ROOT / "data" / "ghsnu_analysis"
    out.mkdir(parents=True, exist_ok=True)
    conn = connect(autocommit=True)
    for name, sql in REPORTS.items():
        cur = conn.execute(sql)
        rows = cur.fetchall()
        with (out / f"{name}.csv").open("w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow([d.name for d in cur.description])
            w.writerows(rows)
        print(f"report: {name}: {len(rows)} rows")
    conn.close()


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "report"
    if cmd == "label":
        label(int(sys.argv[2]) if len(sys.argv) > 2 else None)
    else:
        report()
