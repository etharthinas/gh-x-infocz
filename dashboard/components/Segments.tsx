"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { valueLabel } from "@/lib/axes";
import { pct, scopeQuery } from "@/lib/scope";

// 현황의 "구간별": 언급률 변화를 시장 × 단계 표로 보여 주고, 칸을 누르면 그 구간의 할 일을 연다.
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
// 칸 색은 상태 하나만 말한다. 연한 바탕 + 진한 글씨, 숫자 색은 오르내림에만. 상태 이름도 칸 안에 같이 쓴다(색만으로 구분하지 않게)
const KINDS: Record<Kind, { label: string; cell: string; swatch: string; rate: string }> = {
  down: { label: "떨어진 곳", cell: "seg-down", swatch: "seg-down", rate: "text-[var(--bad)]" },
  up: { label: "오른 곳", cell: "seg-up", swatch: "seg-up", rate: "text-[var(--good)]" },
  low: { label: "언급 1% 미만", cell: "seg-low", swatch: "seg-low", rate: "" },
  flat: { label: "그대로", cell: "seg-flat", swatch: "seg-flat", rate: "" },
};
const ORDER: Kind[] = ["down", "up", "low", "flat"];

function Spark({ values }: { values: (number | undefined)[] }) {
  const w = 120, h = 28, max = Math.max(0.05, ...values.map((v) => v ?? 0));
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

const name = (s: { market: string; stage: string }) => `${valueLabel("market", s.market)} ${valueLabel("stage", s.stage)}`;
const pp = (d: number) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${(Math.abs(d) * 100).toFixed(1)}%p`;

// 시장 × 인지 단계 표. 칸은 상태 색 + 최근 7일 언급률, 누르면 아래에 그 구간의 숫자와 할 일이 열린다
export function Segments({ segs, topics }: { segs: Seg[]; topics: SegTopic[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const at = (m: string, st: string) => segs.find((s) => s.market === m && s.stage === st);
  const sel = segs.find((s) => s.market + s.stage === open);
  const count = (k: Kind) => segs.filter((s) => kindOf(s) === k).length;
  const toggle = (key: string) => setOpen((o) => (o === key ? null : key));

  return (
    <div onKeyDown={(e) => { if (e.key === "Escape") setOpen(null); }}>
      <div role="table" aria-label="시장, 인지 단계별 최근 7일 언급률" className="grid grid-cols-[56px_repeat(4,minmax(0,1fr))] gap-1 sm:gap-1.5 md:grid-cols-[112px_repeat(4,minmax(0,1fr))]">
        <div role="row" className="contents">
          <span role="columnheader" aria-label="시장" />
          {STAGES.map((st) => <span key={st} role="columnheader" className="px-2 pb-1 text-[12px] text-ink-3 sm:px-3">{valueLabel("stage", st)}</span>)}
        </div>
        {MARKETS.map((m) => (
          <div key={m} role="row" className="contents">
            <span role="rowheader" className="self-center text-[12px] font-medium text-ink-2 sm:text-[13px]">{valueLabel("market", m)}</span>
            {STAGES.map((st) => {
              const s = at(m, st);
              if (!s) return <span key={st} role="cell" className="grid h-16 place-items-center rounded-lg text-[13px] text-ink-3 ring-1 ring-inset ring-line">-</span>;
              const k = KINDS[kindOf(s)], key = m + st, on = open === key;
              return (
                <span key={st} role="cell" className="min-w-0">
                  <button type="button" onClick={() => toggle(key)} aria-expanded={on} aria-controls="seg-detail"
                    aria-label={`${name(s)} 최근 7일 ${pct(s.now)}, ${k.label}`}
                    className={`seg-cell ${k.cell} flex h-16 w-full flex-col items-start justify-center gap-1 rounded-lg px-2 text-left sm:px-3 ${on ? "seg-on" : ""}`}>
                    <span className={`text-[14px] font-semibold leading-none tabular-nums sm:text-[17px] ${k.rate}`}>{pct(s.now)}</span>
                    <span className="hidden max-w-full truncate text-[12px] leading-none text-ink-2 sm:block">{k.label}</span>
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-ink-2 md:pl-[118px]" aria-label="범례">
        {ORDER.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={`seg-swatch ${KINDS[k].swatch} size-3 rounded-[3px] ring-1 ring-inset ring-line`} />
            {KINDS[k].label}<span className="tabular-nums text-ink-3">{count(k)}</span>
          </li>
        ))}
      </ul>

      <div id="seg-detail" aria-live="polite">
        {sel && <Detail key={open} s={sel} topics={topics} />}
      </div>
    </div>
  );
}

function Detail({ s, topics }: { s: Seg; topics: SegTopic[] }) {
  const kind = kindOf(s), k = KINDS[kind];
  return (
    <div className="fade-in mt-6 flex flex-wrap items-center gap-x-10 gap-y-4 border-t border-line pt-6">
      <div className="min-w-[160px]">
        <p className="text-[15px] font-semibold">{name(s)}</p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-ink-2"><span aria-hidden className={`seg-swatch ${k.swatch} size-2.5 rounded-[3px] ring-1 ring-inset ring-line`} />{k.label}</p>
      </div>
      <dl className="flex gap-8 text-[12px] text-ink-3">
        <div><dt>베이스라인</dt><dd className="mt-1 text-[17px] font-medium tabular-nums text-ink-2">{pct(s.before)}</dd></div>
        <div><dt>최근 7일</dt><dd className={`mt-1 text-[17px] font-semibold tabular-nums ${k.rate || "text-ink"}`}>{pct(s.now)}</dd></div>
        <div><dt>변화</dt><dd className={`mt-1 text-[17px] font-medium tabular-nums ${k.rate || "text-ink-2"}`}>{pp(s.now - s.before)}</dd></div>
      </dl>
      <Spark values={s.line} />
      <div className="ml-auto"><Todo s={s} kind={kind} topics={topics} /></div>
    </div>
  );
}
