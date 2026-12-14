"""2026-12-10부터 claude.ai가 인용을 대화 JSON에 남기지 않아 빈 Claude 인용을, 검색 결과에서 추정해 채운다.

인용은 거의 다(5,040개 중 5,039개) 그 답변의 검색 결과 안에 있다. 그래서 검색 결과 URL마다 '인용됐을 확률'을 매기고
답변마다 상위 K개를 인용으로 넣는다. 학습은 인용이 제대로 남은 날(12/02~12/09 패널)로 한다.
특징: 검색 순서·결과 안 순위·중복 노출·WebFetch로 열었는지·제목 단어가 답변에 나오는지·도메인 이름 언급·
URL 깊이·PDF·제목 숫자 일치·도메인별 인용 성향(학습 날짜 기준).

넣는 행은 citations.inferred = true로 표시한다. 진짜 인용이 하나라도 있는 답변은 건드리지 않는다.
    python scripts/infer_claude_citations.py                 # 날짜별로 하나씩 빼고 검증 + 채울 양 미리보기
    python scripts/infer_claude_citations.py --write         # 저장 (dash.refresh()까지)
    python scripts/infer_claude_citations.py --undo          # 추정 인용 전부 지우기
"""
from __future__ import annotations

import argparse
import collections
import math
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT)]

from crawler.channels.claude import parse_conversation  # noqa: E402
from crawler.entities import EntityMatcher  # noqa: E402
from crawler.store import Store, strip_nul  # noqa: E402

TRAIN_UNTIL = "panel-2026-12-09"  # 이 날까지는 대화 JSON에 인용이 있었다
FILL_FROM = "2026-12-10"
K = 6  # 인용 있는 답변의 평균 인용 수 (12/02~12/09: 4.8~6.3, 평균 6.1). 검색 결과 수가 늘어도 흔들리지 않게 고정
F = ["rank", "qidx", "nq", "nres", "dup", "fetched", "tover", "tn", "hostmention", "infocz", "depth", "pdf", "numhit",
     "idf", "ntt", "hprior"]
TOK = re.compile(r"[0-9A-Za-z가-힣]{2,}")
OWN = re.compile(r"(^|\.)infocz\.(co\.kr|ai)$")
OWN_LI = re.compile(r"(?i)^https?://([a-z0-9-]+\.)?linkedin\.com/(company/infoczx([/?#]|$)|posts/infoczx_)")


def host(u: str) -> str:
    h = urlsplit(u).netloc.lower()
    return h[4:] if h.startswith("www.") else h


def norm(u: str) -> str:
    return (host(u) + urlsplit(u).path.rstrip("/")).lower()


def toks(s: str | None) -> set[str]:
    return {t.lower() for t in TOK.findall(s or "")}


def features(rid: int, batch: str, text: str | None, conv: dict, cits: list[str]) -> list[dict]:
    msgs = [m for m in conv.get("chat_messages") or [] if m.get("sender") == "assistant"]
    blocks = (msgs[-1].get("content") or []) if msgs else []
    fetched = {norm((b.get("input") or {}).get("url", "")) for b in blocks
               if b.get("type") == "tool_use" and b.get("name") in ("WebFetch", "web_fetch")}
    net = parse_conversation(conv)
    text = text or net["text"] or ""
    ttok, tl = toks(text), text.lower()
    sr = net["search_results"]
    qs = list(dict.fromkeys(r["query"] for r in sr))
    truth = {norm(u) for u in cits}
    seen: dict[str, dict] = {}
    for i, r in enumerate(sr):
        k = norm(r["url"])
        if k in seen:
            seen[k]["dup"] += 1
            continue
        tt = toks(r["title"]) - {"com", "www", "http", "https"}
        h = host(r["url"])
        base = h.split(".")[-2] if "." in h else h
        seen[k] = dict(
            rid=rid, batch=batch, url=r["url"], title=r["title"], query=r["query"], host=h,
            rank=sum(1 for x in sr[:i] if x["query"] == r["query"]), qidx=qs.index(r["query"]), nq=len(qs), nres=len(sr),
            dup=0, fetched=int(k in fetched), tover=len(tt & ttok) / max(1, len(tt)), tn=len(tt & ttok),
            hostmention=int(len(base) >= 4 and base in tl),
            infocz=int(bool(OWN.search(h) or OWN_LI.match(r["url"]))),
            depth=len([p for p in urlsplit(r["url"]).path.split("/") if p]), pdf=int(r["url"].lower().endswith(".pdf")),
            numhit=len(set(re.findall(r"\d{2,}", r["title"] or "")) & set(re.findall(r"\d{2,}", text))),
            ttoks=tt & ttok, ntt=len(tt), y=int(k in truth))
    return list(seen.values())


def host_prior(train: pd.DataFrame, target: pd.DataFrame, a: float) -> pd.Series:
    g = train.groupby("host").y.agg(["sum", "count"])
    return target.host.map((g["sum"] + 5 * a) / (g["count"] + 5)).fillna(a)


def fit(tr: pd.DataFrame) -> HistGradientBoostingClassifier:
    tr = tr.copy()
    a = tr.y.mean()
    for b in tr.batch.unique():  # 도메인 성향은 그 날을 뺀 나머지로 매긴다 (자기 답 새는 것 방지)
        m = tr.batch == b
        tr.loc[m, "hprior"] = host_prior(tr[~m], tr[m], a)
    return HistGradientBoostingClassifier(max_iter=300, learning_rate=0.05, random_state=0).fit(tr[F], tr.y)


def predict(model, tr: pd.DataFrame, te: pd.DataFrame) -> pd.DataFrame:
    te = te.copy()
    te["hprior"] = host_prior(tr, te, tr.y.mean())
    te["p"] = model.predict_proba(te[F])[:, 1]
    top = te.sort_values("p", ascending=False).groupby("rid").head(K).index
    te["s"] = 0
    te.loc[top, "s"] = 1
    return te


def validate(L: pd.DataFrame) -> None:
    rows = []
    for b in sorted(L.batch.unique()):
        tr, te = L[L.batch != b], L[L.batch == b]
        te = predict(fit(tr), tr, te)
        own = te[te.infocz == 1].groupby("rid")
        t = te[te.y == 1].host.value_counts(normalize=True)
        e = te[te.s == 1].host.value_counts(normalize=True)
        top = t.index[:15]
        tp = ((te.s == 1) & (te.y == 1)).sum()
        rows.append(dict(day=b[-5:], answers=te.rid.nunique(), cites=te.y.sum(), est=te.s.sum(),
                         precision=round(tp / te.s.sum(), 2), recall=round(tp / te.y.sum(), 2),
                         own_answers=own.y.max().sum(), own_est=own.s.max().sum(),
                         top15_domain_gap=round(sum(abs(t[k] - e.get(k, 0)) for k in top), 3)))
    df = pd.DataFrame(rows)
    print("날짜 하나씩 빼고 학습 → 그 날 맞히기 (own = 자사 인용 답변 수, top15_domain_gap = 상위 15개 도메인 비율 차이 합)")
    print(df.to_string(index=False))
    s = df.sum(numeric_only=True)
    print(f"합계: 인용 {s.cites} → 추정 {s.est}, 자사 인용 답변 {s.own_answers} → {s.own_est}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--undo", action="store_true")
    a = ap.parse_args()
    with Store() as store:
        conn = store.conn
        if a.undo:
            n = conn.execute("delete from citations where inferred").rowcount
            conn.commit()
            conn.execute("set statement_timeout = 0; select dash.refresh()")
            print(f"추정 인용 {n}개 지움")
            return
        rows = conn.execute(
            """select r.id, r.batch, r.response_text, r.raw->'extra'->'conversation',
                      coalesce((select array_agg(c.url) from citations c where c.response_id = r.id and not c.inferred), '{}')
               from responses r where r.engine = 'claude' and r.batch like 'panel-%%'
                 and r.raw->'extra'->'conversation' is not null order by r.id""").fetchall()
        U = pd.DataFrame([f for rid, b, t, conv, cits in rows for f in features(rid, b, t, conv, cits)])
        n_cit = {rid: len(cits) for rid, _, _, _, cits in rows}
        df = collections.Counter(t for ts in U.ttoks for t in ts)
        U["idf"] = U.ttoks.map(lambda ts: sum(math.log(len(U) / (1 + df[t])) for t in ts))
        L = U[U.batch <= TRAIN_UNTIL]
        validate(L)

        created = dict(conn.execute("select id, (created_at at time zone 'Asia/Seoul')::date::text from responses "
                                    "where engine = 'claude' and batch like 'panel-%%'").fetchall())
        T = U[U.rid.map(lambda r: created[r] >= FILL_FROM and n_cit[r] == 0)]
        T = predict(fit(L), L, T)
        pick = T[T.s == 1].sort_values(["rid", "p"], ascending=[True, False])
        summ = pick.groupby("batch").agg(answers=("rid", "nunique"), cites=("url", "size"),
                                         own_answers=("infocz", lambda s: s.groupby(pick.loc[s.index, "rid"]).max().sum()))
        print("\n채울 양 (인용이 하나도 없는 답변만)")
        print(summ.to_string())
        if not a.write:
            print("미리보기. --write로 저장")
            return
        matcher = EntityMatcher(store.load_entities())
        with conn.transaction():
            for rid, g in pick.groupby("rid"):
                qids = {}
                for q in g["query"].dropna().unique():
                    hit = conn.execute("select f.query_id from response_fanouts f join queries q on q.id = f.query_id "
                                       "where f.response_id = %s and q.query_text = %s", (rid, q)).fetchone()
                    qids[q] = hit[0] if hit else None
                for pos, r in enumerate(g.itertuples(), start=1):
                    ent = matcher.entity_for_url(r.url)
                    conn.execute(
                        "insert into citations (response_id, url, title, position, fanout_query_id, entity_id, inferred) "
                        "values (%s, %s, %s, %s, %s, %s, true) on conflict (response_id, url) do nothing",
                        (rid, r.url, strip_nul(r.title), pos, qids.get(r.query), ent.id if ent else None))
        conn.execute("set statement_timeout = 0")
        conn.execute("select dash.refresh()")
        conn.commit()
        print(f"추정 인용 {len(pick)}개 저장, dash.refresh() 완료")


if __name__ == "__main__":
    main()
