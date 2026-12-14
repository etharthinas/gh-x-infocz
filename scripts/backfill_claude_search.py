"""claude.ai가 검색 도구 이름을 web_search → WebSearch로 바꾼 뒤(2026-12-10) 빠진 fanout·인용을 raw에서 다시 채운다.

fanout·인용이 하나도 없는 Claude 응답만 대상이다. 기본은 건너뛰고 셀 뿐이고, --write를 줘야 쓴다.
    python scripts/backfill_claude_search.py --since 2026-12-10          # 미리보기
    python scripts/backfill_claude_search.py --since 2026-12-10 --write  # 저장 (응답마다 한 트랜잭션)
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT)]

from crawler.channels.claude import parse_conversation  # noqa: E402
from crawler.entities import EntityMatcher  # noqa: E402
from crawler.store import Store, strip_nul  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--since", required=True, help="이 날짜(KST) 이후 만든 응답")
ap.add_argument("--write", action="store_true")
a = ap.parse_args()

with Store() as store:
    conn = store.conn
    matcher = EntityMatcher(store.load_entities())
    rows = conn.execute(
        """select r.id, r.query_id, r.raw from responses r
           where r.engine = 'claude' and r.created_at >= (%s::timestamp at time zone 'Asia/Seoul')
             and not exists (select 1 from response_fanouts f where f.response_id = r.id)
             and not exists (select 1 from citations c where c.response_id = r.id)
           order by r.id""", (a.since,)).fetchall()
    n_resp = n_fan = n_cit = 0
    for rid, qid, raw in rows:
        tree = ((raw or {}).get("extra") or {}).get("conversation")
        if not tree:
            continue
        net = parse_conversation(tree)
        fanouts = [t for t in (q.strip() for q in net["fanouts"]) if t]
        cits = list({c.url: c for c in net["citations"]}.values())
        if not fanouts and not cits:
            continue
        n_resp += 1; n_fan += len(fanouts); n_cit += len(cits)
        if not a.write:
            continue
        with conn.transaction():
            ids = {}
            for pos, text in enumerate(dict.fromkeys(fanouts), start=1):
                ids[text] = store._upsert_fanout_query(text, parent_id=qid)
                conn.execute("insert into response_fanouts (response_id, query_id, position) values (%s, %s, %s) "
                             "on conflict do nothing", (rid, ids[text], pos))
            for pos, c in enumerate(cits, start=1):
                ent = matcher.entity_for_url(c.url)
                conn.execute("insert into citations (response_id, url, title, position, snippet, fanout_query_id, entity_id) "
                             "values (%s, %s, %s, %s, %s, %s, %s)",
                             (rid, c.url, strip_nul(c.title), pos, None, ids.get(net["url_query"].get(c.url) or ""),
                              ent.id if ent else None))
            # 검색 결과 목록도 raw에 남겨 두면 나중에 '검색됐지만 인용 안 됨' 분석에 쓸 수 있다
            conn.execute("update responses set raw = jsonb_set(raw, '{extra,search_results}', %s::jsonb) where id = %s",
                         (__import__("json").dumps(net["search_results"], ensure_ascii=False), rid))
    print(f"{len(rows)}개 응답 중 {n_resp}개에 fanout {n_fan}개, 인용 {n_cit}개" + (" 저장" if a.write else " (미리보기, --write로 저장)"))
