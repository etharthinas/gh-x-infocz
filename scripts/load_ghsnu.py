"""GH 쿼리·엔티티를 ghsnu 스키마에 넣는다 (멱등: 같은 문장·이름은 갱신).

    .venv/bin/python scripts/load_ghsnu.py <queries.csv> <entities.json>

원본은 ~/work/ghsnu-geo (build_queries.py → queries.csv, entities.json). csv에서 빠진 쿼리는 is_active=false로 돌린다.
"""
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from db import connect  # noqa: E402

qpath, epath = sys.argv[1:3]
rows = list(csv.DictReader(open(qpath, encoding="utf-8-sig")))
ents = json.load(open(epath, encoding="utf-8"))["entities"]

with connect() as c:
    c.execute("set search_path to ghsnu, public")
    for e in ents:
        c.execute("""insert into entities (name, aliases, role, grp, domains, notes) values (%s, %s, %s, %s, %s, %s)
                     on conflict (name) do update set aliases = excluded.aliases, role = excluded.role,
                         grp = excluded.grp, domains = excluded.domains, notes = excluded.notes""",
                  (e["name"], e.get("aliases", []), e["role"], e.get("group"), e.get("domains", []),
                   e.get("note") or (f"collision: {', '.join(e['collision'])}" if e.get("collision") else None)))
    texts = []
    for r in rows:
        texts.append(r["query_text"])
        c.execute("""insert into queries (query_text, origin, block, market, stage, anchor, focus, constraint_type, term)
                     values (%s, %s, %s, %s, nullif(%s, ''), %s, nullif(%s, ''), nullif(%s, ''), nullif(%s, ''))
                     on conflict (query_text, parent_query_id) do update set origin = excluded.origin,
                         block = excluded.block, market = excluded.market, stage = excluded.stage,
                         anchor = excluded.anchor, focus = excluded.focus, constraint_type = excluded.constraint_type,
                         term = excluded.term, is_active = true""",
                  (r["query_text"], r["origin"], r["block"], r["audience"], r["stage"], r["anchor"], r["focus"],
                   r["constraint"], r["term"]))
    off = c.execute("update queries set is_active = false where origin <> 'fanout' and not (query_text = any(%s))",
                    (texts,)).rowcount
    print(c.execute("select origin, block, count(*) from queries where is_active group by 1, 2 order by 1, 2").fetchall(),
          "entities", c.execute("select count(*) from entities").fetchone()[0], "deactivated", off)
