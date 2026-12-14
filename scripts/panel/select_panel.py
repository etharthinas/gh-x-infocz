"""Pick a small tracking panel of seed queries that reproduces the full-set GEO metrics.

Method
- Strata: market x awareness_stage x visibility (hit = infocz mentioned or cited at least once in the selection half).
- Allocation: Neyman (n_h ~ N_h * S_h of per-query infocz visibility), floor of MIN_PER per non-empty stratum.
- Within a stratum: one query per template (competitor-swap variants count once); best of K random draws by
  loss on the selection half (odd runs): infocz mention/citation rate per engine x market + competitor share-of-voice
  per market + axis coverage.
- Estimate = stratified weighted mean (weight N_h / n_h), so oversampled hit strata do not inflate rates.
- Validation on the holdout half (even runs) vs plain proportional stratified-random panels of the same size.
"""
import sys
from collections import Counter

import numpy as np
import pandas as pd

rng = np.random.default_rng(20261202)
SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 100
K = int(__import__("os").environ.get("K", 3000))
MIN_PER = 3
d = pd.read_csv(sys.argv[2] if len(sys.argv) > 2 else "qfeat2.csv")
d["comps"] = d["comps"].fillna("")
ENG = sorted(d.engine.unique())
MKT = sorted(d.market.unique())

meta = d.drop_duplicates("id").set_index("id")[["market", "industry", "stage", "anchor", "constraint", "template", "text"]]
meta["template"] = meta["template"].fillna(pd.Series(meta.index.astype(str), index=meta.index))


def table(half):
    x = d[d.half == half]
    piv = lambda col: x.pivot_table(index="id", columns="engine", values=col, aggfunc="sum").reindex(meta.index).fillna(0)
    n, ment, cited = piv("n"), piv("ment"), piv("cited")
    comps = {i: Counter() for i in meta.index}
    for i, s in zip(x.id, x.comps):
        comps[i].update(c for c in s.replace(";", "|").split("|") if c)
    return n, ment, cited, comps


SEL, HOLD = table(1), table(0)  # odd runs select, even runs validate


def strata(tab):
    n, ment, cited, _ = tab
    vis = (ment.sum(1) + cited.sum(1)) / n.sum(1).clip(lower=1)
    key = meta.market + "|" + meta.stage + "|" + np.where(vis > 0, "hit", "none")
    return key, vis


KEY, VIS = strata(SEL)
N_h = KEY.value_counts()


def allocate(size):
    s = VIS.groupby(KEY).std().fillna(0) + 0.02  # small floor so zero-variance strata still get queries
    raw = N_h * s
    alloc = np.maximum(MIN_PER, np.round(raw / raw.sum() * size)).astype(int)
    alloc = np.minimum(alloc, N_h)
    while alloc.sum() > size:  # trim the largest allocations back to the budget
        i = (alloc - MIN_PER).idxmax(); alloc[i] -= 1
    return alloc


def metrics(ids, tab, weighted=True):
    n, ment, cited, comps = tab
    w = (N_h / pd.Series(ids).map(KEY).value_counts()).reindex(KEY[ids]).values if weighted else np.ones(len(ids))
    w = pd.Series(w, index=ids)
    out = {}
    for m in MKT:
        sub = [i for i in ids if meta.market[i] == m]
        ww = w[sub]
        for e in ENG:
            den = (n.loc[sub, e] * ww).sum()
            out[("ment", m, e)] = (ment.loc[sub, e] * ww).sum() / den if den else 0
            out[("cite", m, e)] = (cited.loc[sub, e] * ww).sum() / den if den else 0
        sov = Counter()
        for i in sub:
            for k, v in comps[i].items():
                sov[k] += v * ww[i]
        tot = sum(sov.values()) or 1
        out[("sov", m)] = {k: v / tot for k, v in sov.items()}
    return out


def loss(est, truth):
    rate = [abs(est[k] - truth[k]) / (truth[k] + 0.005) for k in truth if k[0] in ("ment", "cite")]
    sov = []
    for m in MKT:
        t, e = truth[("sov", m)], est[("sov", m)]
        top = sorted(t, key=t.get, reverse=True)[:15]
        sov.append(sum(abs(t[k] - e.get(k, 0)) for k in top))
    return float(np.mean(rate)) + 2 * float(np.mean(sov))


def coverage_penalty(ids):
    pen = 0
    for m in MKT:
        sub = meta.loc[[i for i in ids if meta.market[i] == m]]
        for ax in ("industry", "anchor", "constraint"):
            pen += meta.loc[meta.market == m, ax].nunique() - sub[ax].nunique()
    return pen * 0.05


def draw(alloc):
    ids = []
    for h, k in alloc.items():
        pool = meta.loc[KEY[KEY == h].index].sample(frac=1, random_state=int(rng.integers(1e9)))
        pick = pool.drop_duplicates("template").head(k)  # one query per template
        if len(pick) < k:
            pick = pd.concat([pick, pool.drop(pick.index).head(k - len(pick))])
        ids += list(pick.index)
    return ids


def random_panel(size):
    """Baseline: proportional stratified random over market x stage, no visibility info, unweighted."""
    cell = meta.market + "|" + meta.stage
    ids = []
    for c, g in meta.groupby(cell):
        ids += list(g.sample(max(1, round(len(g) / len(meta) * size)), random_state=int(rng.integers(1e9))).index)
    return ids


ALL = list(meta.index)
T_SEL, T_HOLD = metrics(ALL, SEL), metrics(ALL, HOLD)
alloc = allocate(SIZE)
print(f"noise floor (all 1601 queries, odd vs even runs): {loss(T_SEL, T_HOLD):.3f}")
best, best_l = None, 1e9
for _ in range(K):
    ids = draw(alloc)
    l = loss(metrics(ids, SEL), T_SEL) + coverage_penalty(ids)
    if l < best_l:
        best, best_l = ids, l

hold_best = loss(metrics(best, HOLD), T_HOLD)
base = [loss(metrics(r, HOLD, weighted=False), T_HOLD) for r in (random_panel(SIZE) for _ in range(200))]
# also: same strata + weights, no optimisation (isolates the effect of best-of-K)
strat = [loss(metrics(r, HOLD), T_HOLD) for r in (draw(alloc) for _ in range(200))]
print(f"size={len(best)} selection-loss={best_l:.3f} holdout-loss={hold_best:.3f} "
      f"| stratified+weighted random median={np.median(strat):.3f} | plain random median={np.median(base):.3f} "
      f"(p10={np.percentile(base,10):.3f})")

if "--write" in sys.argv:
    full = metrics(ALL, HOLD); est = metrics(best, HOLD)
    rows = [{"metric": k[0], "market": k[1], "engine": k[2], "full": round(full[k], 4), "panel": round(est[k], 4)}
            for k in full if k[0] != "sov"]
    pd.DataFrame(rows).to_csv(f"panel{SIZE}_check.csv", index=False)
    out = meta.loc[best].assign(stratum=KEY[best], weight=(N_h / pd.Series(best).map(KEY).value_counts()).reindex(KEY[best]).values,
                                vis_sel=VIS[best].round(3))
    out.sort_values(["market", "stage", "stratum"]).to_csv(f"panel{SIZE}.csv")
    print(alloc.to_string())
