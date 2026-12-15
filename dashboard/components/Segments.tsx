"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSort } from "./Sort";
import { valueLabel } from "@/lib/axes";
import { pct, scopeQuery } from "@/lib/scope";

// 현황의 "구간별": 언급률 변화를 시장 × 단계로 뜯어보고, 구간마다 할 일을 붙인다.
// 떨어진 곳과 언급이 거의 없는 곳은 글을 내게 하고(초안 검토, 주제 고르기, 주제 받기), 오른 곳은 발행한 글의 성과나 오른 질문을 보게 한다.

export type SegRow = { market: string; stage: string; k: number; w: number; w2: number };
export type SegTopic = { id: number; status: string; market: string; stage: string; title: string; published: boolean };

const MARKETS = ["kr_ax", "kr_security", "us_security"], STAGES = ["problem", "tech_name", "tech_detail", "vendor"];
const Z = 1.96; // 95%: 이보다 작은 차이는 우연으로 본다
const LOW = 0.01; // 1% 미만이면 거의 언급되지 않는 구간

type Seg = { market: string; stage: string; now: number; before: number; z: number; line: (number | undefined)[] };
type Kind = "down" | "up" | "low" | "flat";

const sum = (rows: SegRow[]) => rows.reduce((a, r) => ({ k: a.k + r.k, w: a.w + r.w, w2: a.w2 + r.w2 }), { k: 0, w: 0, w2: 0 });

// 가중 비율과 유효 표본 수 (Σw)²/Σw²
function stat(rows: SegRow[]) {
  const t = sum(rows);
  return { p: t.w ? t.k / t.w : 0, n: t.w2 ? (t.w * t.w) / t.w2 : 0 };
}

export function segments(days: (SegRow & { d: string })[], oct: SegRow[], recent: string[], all: string[]): Seg[] {
  const out: Seg[] = [];
  for (const market of MARKETS) for (const stage of STAGES) {
    const mine = days.filter((r) => r.market === market && r.stage === stage);
    if (!mine.length) continue;
    const a = stat(oct.filter((r) => r.market === market && r.stage === stage));
    const b = stat(mine.filter((r) => recent.includes(r.d)));
    const se = Math.sqrt((a.n ? (a.p * (1 - a.p)) / a.n : 0) + (b.n ? (b.p * (1 - b.p)) / b.n : 0));
    const line = all.map((d) => { const r = mine.find((x) => x.d === d); return r && r.w ? r.k / r.w : undefined; });
    out.push({ market, stage, now: b.p, before: a.p, z: se ? (b.p - a.p) / se : 0, line });
  }
  return out;
}

const kindOf = (s: Seg): Kind => (s.z <= -Z ? "down" : s.z >= Z ? "up" : s.now < LOW ? "low" : "flat");
const GROUPS: { kind: Kind; label: string }[] = [
  { kind: "down", label: "떨어진 곳" },
  { kind: "up", label: "오른 곳" },
  { kind: "low", label: "언급 1% 미만" },
  { kind: "flat", label: "그대로" },
];

function Spark({ values }: { values: (number | undefined)[] }) {
  const w = 96, h = 24, max = Math.max(0.05, ...values.map((v) => v ?? 0));
  let d = "", pen = false;
  values.forEach((v, i) => {
    if (v == null) return;
    d += `${pen ? "L" : "M"}${((i / Math.max(1, values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`;
    pen = true;
  });
  return <svg width={w} height={h} className="shrink-0 overflow-visible text-ink-3" aria-hidden><path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

function Todo({ s, kind, topics }: { s: Seg; kind: Kind; topics: SegTopic[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mine = topics.filter((t) => t.market === s.market && t.stage === s.stage);
  const published = mine.filter((t) => t.published);
  const drafts = mine.filter((t) => !t.published && ["drafted", "approved", "writing"].includes(t.status));
  const proposed = mine.filter((t) => t.status === "proposed");

  async function propose() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/blog/topics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ segment: { market: s.market, stage: s.stage } }) });
      if (!r.ok) setErr(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "주제를 받지 못했어요");
      else router.refresh();
    } catch { setErr("네트워크 오류"); }
    setBusy(false);
  }

  // 오른 곳, 그대로: 발행한 글이 있으면 그 성과, 없으면 이 구간 질문
  if (kind === "up" || kind === "flat") {
    if (published.length) return <Link href={`/blog/${published[0].id}`} className={`btn btn-sm ${kind === "up" ? "btn-primary" : "btn-line"}`}>발행한 글 {published.length} 성과</Link>;
    return <Link href={`/prompts?${scopeQuery({ f: { market: [s.market], stage: [s.stage] } })}`} className="btn-text">질문 보기</Link>;
  }
  // 떨어진 곳, 1% 미만: 글을 낸다
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      {err && <span className="text-[12px] text-[var(--bad)]">{err}</span>}
      {drafts.length > 0 && <Link href={`/blog/${drafts[0].id}`} className="btn btn-primary btn-sm">초안 {drafts.length} 검토</Link>}
      {proposed.length > 0 && <Link href="/blog" className="btn btn-line btn-sm">주제 {proposed.length} 고르기</Link>}
      {!drafts.length && !proposed.length && (
        <button onClick={propose} disabled={busy} className="btn btn-line btn-sm">{busy ? "받는 중" : "주제 받기"}</button>
      )}
    </span>
  );
}

export function Segments({ segs, topics }: { segs: Seg[]; topics: SegTopic[] }) {
  // 기본은 묶음 안에서 변화가 큰 순. 머리글을 누르면 묶음은 그대로 두고 묶음 안에서 정렬한다
  const base = [...segs].sort((a, b) => (kindOf(a) === "up" ? b.z - a.z : a.z - b.z));
  const t = useSort(base, { name: (s) => `${valueLabel("market", s.market)} ${valueLabel("stage", s.stage)}`, before: (s) => s.before, now: (s) => s.now, trend: (s) => s.now - s.before });
  const groups = GROUPS.map((g) => ({ ...g, rows: t.rows.filter((s) => kindOf(s) === g.kind) })).filter((g) => g.rows.length);
  return (
    <div className="overflow-x-auto">
      <table className="tbl text-[14px]">
        <thead>
          <tr>
            {t.th("name", "구간")}
            {t.th("before", "10월", "num")}
            {t.th("now", "최근 7일", "num")}
            {t.th("trend", "추세", "hidden md:table-cell", "10월 대비 변화 순")}
            <th className="num">할 일</th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.kind}>
            <tr><td colSpan={5} className="pt-6 text-[13px] font-semibold text-ink-2">{g.label} <span className="ml-1 tabular-nums font-normal text-ink-3">{g.rows.length}</span></td></tr>
            {g.rows.map((s) => (
              <tr key={s.market + s.stage}>
                <td className="whitespace-nowrap font-medium">{valueLabel("market", s.market)} {valueLabel("stage", s.stage)}</td>
                <td className="num text-ink-3">{pct(s.before)}</td>
                <td className={`num font-semibold ${g.kind === "up" ? "text-[var(--good)]" : g.kind === "down" ? "text-[var(--bad)]" : ""}`}>{pct(s.now)}</td>
                <td className="hidden md:table-cell"><Spark values={s.line} /></td>
                <td className="num"><Todo s={s} kind={g.kind} topics={topics} /></td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
