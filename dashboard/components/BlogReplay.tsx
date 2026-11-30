"use client";
import { ArrowCounterClockwise, Pause, Play, SkipForward } from "@phosphor-icons/react";
import Link from "next/link";
import { type CSSProperties, type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AXIS } from "@/lib/axes";
import { measure, RULES } from "@/lib/blog/check";
import { renderMd } from "@/lib/blog/md";
import { host, matchGap, opening, plain, plan, segKey, type Plan, type ReplayData, type Seg } from "@/lib/blog/replay";
import { CHANNEL_LABEL } from "@/lib/blog/types";
import { TYPE } from "./Blog";

// 지난 작성 과정을 저장된 기록만으로 다시 보여 준다. 단계는 재생이 닿을 때 위에서 아래로 열린다.
const MK = AXIS.market.values!, ST = AXIS.stage.values!, TP = AXIS.topic.values!;
const STAGES = ["주제 선정", "리서치", "집필", "점검", "가이드 반영", "매체 변환"];
const SKIP: Record<number, string> = {
  2: "이 초안은 조사 단계가 따로 기록되기 전에 쓰였어요",
  3: "아직 원본 초안이 없어요",
  4: "점검할 본문이 없어요",
  5: "가이드 반영 기록이 없어요",
  6: "다른 매체로 다시 쓴 글이 없어요",
};
const BUSY = /^(read|search|write-|badges)/;
const n0 = (x: number) => x.toLocaleString("ko-KR");
const pct = (x: number) => `${(x * 100).toFixed(x > 0 && x < 0.1 ? 1 : 0)}%`;
const dur = (a: string, b: string) => {
  const s = Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;
};

const mq = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => { const m = matchMedia(mq); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };
const useStill = () => useSyncExternalStore(subscribe, () => matchMedia(mq).matches, () => false);
const stillNow = () => typeof matchMedia !== "undefined" && matchMedia(mq).matches;

type Ctx = { on: (key: string) => boolean; now: (key: string) => boolean; speed: number; still: boolean; ms: (key: string) => number };

export function BlogReplay({ data }: { data: ReplayData }) {
  const p = useMemo(() => plan(data), [data]);
  const { beats } = p;
  const still = useStill();
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(true);
  const kk = still ? beats.length : k;
  const done = kk >= beats.length;
  const cur = beats[Math.min(kk, beats.length - 1)];
  const idx = useMemo(() => new Map(beats.map((b, i) => [b.key, i])), [beats]);

  useEffect(() => {
    if (!playing || still || k >= beats.length) return;
    const t = setTimeout(() => setK(k + 1), beats[k].ms / speed);
    return () => clearTimeout(t);
  }, [playing, k, speed, still, beats]);

  // 진행 따라가기: 비트가 가리키는 곳으로 내려간다. 직접 스크롤하면 멈춘다
  const focus = done ? null : cur.focus;
  useEffect(() => {
    if (!follow || !focus || still) return;
    document.getElementById(focus)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focus, follow, still]);
  useEffect(() => {
    const off = () => setFollow(false);
    window.addEventListener("wheel", off, { passive: true });
    window.addEventListener("touchmove", off, { passive: true });
    return () => { window.removeEventListener("wheel", off); window.removeEventListener("touchmove", off); };
  }, []);

  const ctx: Ctx = {
    on: (key) => { const i = idx.get(key); return i !== undefined && i <= kk; },
    now: (key) => !done && cur.key === key,
    ms: (key) => (beats[idx.get(key) ?? -1]?.ms ?? 0) / speed,
    speed, still: still || done, // 끝으로 건너뛰면 타자 효과 없이 최종 상태
  };
  const has = new Set(beats.map((b) => b.stage));
  const stageNow = done ? 7 : cur.stage;
  const state = (n: number) => (!has.has(n) ? "skip" : stageNow > n ? "done" : stageNow === n ? "now" : "wait");
  const jump = (n: number) => { const i = beats.findIndex((b) => b.stage === n); if (i < 0) return; setK(i); setPlaying(true); setFollow(true); };
  const restart = () => { setK(0); setPlaying(true); setFollow(true); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const s = data.topic.spec;
  const root = p.root;

  return (
    <div className="rp">
      <Link href={`/blog/${data.topic.id}`} className="text-[14px] text-[var(--b-muted)] hover:text-[var(--b-title)]">← 주제로</Link>
      <header className="mt-5">
        <p className="text-[13px] font-medium text-accent">작성 과정 다시 보기</p>
        <h1 className="mt-1 text-[22px] font-semibold leading-snug tracking-tight text-[var(--b-title)] md:text-[26px]">{s.title}</h1>
        <p className="mt-2 text-[13px] text-ink-3">
          저장된 기록으로 다시 그려요. 모델을 새로 부르지 않아요.
          {root && root.status !== "writing" && <> 원본 작성에 실제로 {dur(root.created_at, root.updated_at)} 걸렸어요.</>}
        </p>
      </header>

      <div className="sticky top-[69px] z-10 -mx-4 mt-5 border-b border-line bg-surface/95 px-4 pb-3 pt-3 backdrop-blur md:top-0 md:-mx-6 md:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ol className="flex min-w-0 flex-1 gap-1" aria-label="단계">
            {STAGES.map((label, j) => {
              const st = state(j + 1);
              return (
                <li key={label} className="min-w-0 flex-1">
                  <button onClick={() => jump(j + 1)} disabled={st === "skip"} aria-current={st === "now" ? "step" : undefined}
                    className={`flex w-full items-center gap-1.5 border-t-2 pt-1.5 text-left text-[12px] transition-colors ${st === "now" ? "border-accent text-ink" : st === "done" ? "border-[color-mix(in_oklab,var(--accent)_45%,var(--line))] text-ink-2" : "border-line text-ink-3"} disabled:cursor-default disabled:opacity-50`}>
                    <span className="tabular-nums">{j + 1}</span>
                    <span className={`hidden truncate sm:inline ${st === "now" ? "font-medium" : ""}`}>{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {!still && (
            <div className="flex items-center gap-1" role="group" aria-label="재생">
              <IconBtn label="처음부터" onClick={restart}><ArrowCounterClockwise size={15} /></IconBtn>
              <IconBtn label={playing && !done ? "일시정지" : "재생"} primary onClick={() => (done ? restart() : setPlaying(!playing))}>
                {playing && !done ? <Pause size={15} weight="fill" /> : <Play size={15} weight="fill" />}
              </IconBtn>
              <IconBtn label="끝으로" onClick={() => setK(beats.length)}><SkipForward size={15} /></IconBtn>
              <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />
              {[1, 2, 4].map((x) => (
                <button key={x} onClick={() => setSpeed(x)} aria-pressed={speed === x}
                  className={`h-7 rounded-md px-1.5 text-[12px] tabular-nums ${speed === x ? "bg-surface-2 font-semibold text-ink" : "text-ink-3 hover:text-ink"}`}>{x}×</button>
              ))}
            </div>
          )}
        </div>
        <div className="mt-2 flex min-h-[22px] items-center gap-2">
          <p key={cur.key + done} aria-live="polite" className="rp-in min-w-0 flex-1 truncate text-[14px] text-ink md:text-[15px]">
            {done && !still ? "끝났어요. 단계를 눌러 다시 볼 수 있어요" : cur.cap}
            {!done && BUSY.test(cur.key) && <Dots />}
          </p>
          {!follow && !done && <button onClick={() => setFollow(true)} className="shrink-0 rounded-md px-2 py-0.5 text-[12px] text-accent ring-1 ring-line">진행 따라가기</button>}
        </div>
        <div className="absolute inset-x-0 bottom-[-1px] h-[2px] origin-left bg-accent transition-transform duration-500" style={{ transform: `scaleX(${kk / beats.length})` }} />
      </div>

      <Stage n={1} title="주제 선정" state={state(1)} jump={jump}
        note={data.segs.length ? `질문군 ${data.segs.length}개 → 빈자리 ${data.gaps.length}곳 → 주제 ${data.batch.length}개` : `주제 ${data.batch.length}개`}>
        <Geo d={data} c={ctx} />
      </Stage>
      <Stage n={2} title="리서치" state={state(2)} jump={jump}
        note={root?.notes ? `웹 검색 · 출처 ${root.sources.length}곳 · 메모 ${p.notes.reduce((a, x) => a + x.items.length, 0)}줄` : ""}>
        <Research p={p} c={ctx} question={s.question} />
      </Stage>
      <Stage n={3} title="집필" state={state(3)} jump={jump} note={root?.body_md ? `${CHANNEL_LABEL[root.channel]} · 소제목 ${p.secs.length - 1}개 · 블록 ${p.blocks.length}개` : ""}>
        <Writing p={p} c={ctx} />
      </Stage>
      <Stage n={4} title="점검" state={state(4)} jump={jump} note={p.checks.length ? `${p.checks.filter((x) => x.ok).length}/${p.checks.length} 통과 · 확인 필요 ${p.flags.length}곳` : ""}>
        <Checks p={p} c={ctx} />
      </Stage>
      <Stage n={5} title="가이드 반영" state={state(5)} jump={jump} note={p.trace ? `가이드 항목 ${p.trace.items.length}개 · 블록 ${p.trace.blocks.length}개에 표시` : ""}>
        <Guide p={p} c={ctx} />
      </Stage>
      <Stage n={6} title="매체 변환" state={state(6)} jump={jump} note={p.children.length ? p.children.map((x) => CHANNEL_LABEL[x.channel]).join(" · ") : ""} last>
        <Media p={p} c={ctx} topicId={data.topic.id} title={s.title} />
      </Stage>
    </div>
  );
}

function IconBtn({ label, primary, onClick, children }: { label: string; primary?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label}
      className={`grid h-7 w-7 place-items-center rounded-md ${primary ? "bg-[var(--b-cta)] text-[var(--b-cta-ink)]" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>{children}</button>
  );
}

function Dots() {
  return <span className="rp-dots ml-1" aria-hidden="true"><i /><i /><i /></span>;
}

function Stage({ n, title, note, state, jump, last, children }: { n: number; title: string; note: string; state: string; jump: (n: number) => void; last?: boolean; children: ReactNode }) {
  return (
    <section id={`rp-s${n}`} aria-label={`${n}단계 ${title}`} className="rp-anchor grid grid-cols-[24px_minmax(0,1fr)] gap-x-3 pt-10 md:grid-cols-[28px_minmax(0,1fr)] md:gap-x-5">
      <div className="flex flex-col items-center" aria-hidden="true">
        <span className={`grid h-6 w-6 place-items-center rounded-full text-[12px] font-semibold tabular-nums transition-colors md:h-7 md:w-7 ${state === "now" ? "bg-accent text-white" : state === "done" ? "bg-accent-soft text-accent" : "bg-surface-2 text-ink-3"}`}>{state === "done" ? "✓" : n}</span>
        {!last && <i className={`mt-2 w-px flex-1 ${state === "done" ? "bg-accent/40" : "bg-line"}`} />}
      </div>
      <div className="min-w-0 pb-2">
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className={`text-[18px] font-semibold md:text-[20px] ${state === "wait" || state === "skip" ? "text-ink-3" : "text-[var(--b-title)]"}`}>{title}</h2>
          {note && state !== "wait" && state !== "skip" && <span className="text-[13px] text-ink-3">{note}</span>}
          {state !== "skip" && state !== "now" && <button onClick={() => jump(n)} className="ml-auto text-[12px] text-ink-3 hover:text-accent">여기부터 재생</button>}
        </header>
        <div className="mt-4">
          {state === "skip" ? <p className="text-[13px] text-ink-3">{SKIP[n] ?? "기록이 없어요"}</p>
            : state === "wait" ? <div className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-3">앞 단계가 끝나면 여기서 이어져요</div>
            : children}
        </div>
      </div>
    </section>
  );
}

/** FLIP: 뒤 단계로 넘어온 조각이 앞 단계의 제자리에서 날아온다 */
function useFlyIn(ref: RefObject<HTMLElement | null>, fromId: string | null, delay: number) {
  useLayoutEffect(() => {
    const el = ref.current, from = fromId ? document.getElementById(fromId) : null;
    if (!el || stillNow()) return;
    const ease = "cubic-bezier(0.16, 1, 0.3, 1)";
    if (!from) { el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay, easing: ease, fill: "backwards" }); return; }
    const a = el.getBoundingClientRect(), f = from.getBoundingClientRect();
    el.animate([
      { transform: `translate(${f.left - a.left}px, ${f.top - a.top}px) scale(${Math.min(1.5, f.width / a.width)}, ${Math.min(1.5, f.height / a.height)})`, opacity: 0.15 },
      { opacity: 1, offset: 0.35 },
      { transform: "none", opacity: 1 },
    ], { duration: 820, delay, easing: ease, fill: "backwards" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function Typed({ text, ms, delay = 0, still }: { text: string; ms: number; delay?: number; still: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (still) return;
    let iv = 0;
    const t = window.setTimeout(() => {
      const step = Math.max(1, Math.ceil(text.length / Math.max(1, ms / 30)));
      setN(0);
      iv = window.setInterval(() => setN((x) => { if (x + step >= text.length) { clearInterval(iv); return text.length; } return x + step; }), 30);
    }, delay);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [text, ms, delay, still]);
  if (still) return <>{text}</>;
  return <>{text.slice(0, n)}{n > 0 && n < text.length && <span className="rp-caret" />}</>;
}

const delay = (ms: number): CSSProperties => ({ animationDelay: `${Math.round(ms)}ms` });

/* 1단계: GEO 지도 → 빈자리 15곳 → Claude가 고른 주제 */
function Geo({ d, c }: { d: ReplayData; c: Ctx }) {
  const rank = new Map(d.gaps.map((g, i) => [segKey(g), i]));
  const mine = matchGap(d.topic.spec, d.gaps);
  const from = (spec: ReplayData["topic"]["spec"]) => { const g = matchGap(spec, d.gaps); return g ? `rp-seg-${segKey(g)}` : null; };
  const markets = Object.keys(MK).filter((m) => d.segs.some((x) => x.market === m));
  const maxRate = Math.max(0.01, ...d.segs.map((x) => x.mention_rate));
  const scan = c.on("scan"), top = c.on("top"), pick = c.on("pick");
  const g0 = d.gaps[0];
  const tile = (x: Seg, j: number) => {
    const key = segKey(x), r = rank.get(key);
    const tint = x.mention_rate === 0 ? 0 : 16 + Math.min(1, x.mention_rate / maxRate) * 62;
    const isMine = pick && mine && segKey(mine) === key;
    return (
      <div key={key} id={`rp-seg-${key}`} title={`${MK[x.market]} · ${ST[x.stage]} · ${TP[x.topic] ?? x.topic}\n답변 ${n0(x.responses)}건 · 인포시즈 언급률 ${pct(x.mention_rate)}`}
        className={`rp-tile rp-in ${top && r === undefined ? "dim" : ""} ${top && r !== undefined ? "hot" : ""} ${isMine ? "mine rp-pulse" : ""} ${pick && !isMine ? "dim" : ""}`}
        style={{ flexGrow: x.responses, flexBasis: `${38 + Math.sqrt(x.responses) * 2}px`, background: `color-mix(in oklab, var(--accent) ${tint}%, var(--surface-2))`, color: tint > 48 ? "#fff" : undefined, ...delay(j * 7) }}>
        <span className="truncate">{TP[x.topic] ?? x.topic}</span>
        {x.responses >= 400 && <span className="shrink-0 tabular-nums opacity-70">{n0(x.responses)}</span>}
        {scan && r !== undefined && <i className="rp-rank rp-pop" style={delay(r * (c.ms("scan") * 0.75) / d.gaps.length)}>{r + 1}</i>}
      </div>
    );
  };
  let j = 0;
  return (
    <div>
      {d.segs.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-ink-3">
            <span className="flex items-center gap-1.5">칸 크기 = 답변 수</span>
            <span className="flex items-center gap-1.5">색 = 인포시즈 언급률
              <span className="inline-block h-2.5 w-16 rounded-sm" style={{ background: "linear-gradient(90deg, var(--surface-2), var(--accent))" }} />
              <span className="tabular-nums">0 → {pct(maxRate)}</span>
            </span>
            {scan && <span className="rp-in flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--rp-gap)]" />빈자리 순위</span>}
          </div>
          {scan && g0 && (
            <p className="rp-in mt-3 rounded-lg bg-[var(--rp-gap-soft)] px-3 py-2 text-[13px] text-ink">
              <b className="font-semibold">빈자리 점수 = 답변 수 × (1 − 언급률)</b>
              <span className="ml-2 text-ink-2">1위 {MK[g0.market]} · {ST[g0.stage]} · {TP[g0.topic]}: {n0(g0.responses)} × (1 − {pct(g0.mention_rate)}) = {n0(Math.round(g0.responses * (1 - g0.mention_rate)))}</span>
            </p>
          )}
          <div className="mt-4 space-y-5">
            {markets.map((m) => (
              <div key={m}>
                <h3 className="mb-2 text-[13px] font-semibold text-ink">{MK[m]}</h3>
                <div className="grid grid-cols-2 gap-x-3 gap-y-3 md:grid-cols-4">
                  {Object.keys(ST).map((st) => (
                    <div key={st} className="min-w-0">
                      <p className="mb-1 text-[11px] text-ink-3">{ST[st]}</p>
                      <div className="flex flex-wrap gap-1">
                        {d.segs.filter((x) => x.market === m && x.stage === st).sort((a, b) => b.responses - a.responses).map((x) => tile(x, j++))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {top && d.gaps.length > 0 && (
        <div id="rp-tray" className={`rp-anchor relative mt-6 overflow-hidden rounded-xl border border-line bg-canvas p-4 ${c.now("read") ? "rp-reading" : ""}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-ink">Claude에게 넘긴 빈자리 {d.gaps.length}곳</h3>
            <span className="text-[12px] text-ink-3">+ 대표 질의 4개 · 인용 도메인 5개씩 · 작성 가이드</span>
          </div>
          <ol className="mt-3 flex flex-wrap gap-1.5">
            {d.gaps.map((g, i) => <GapChip key={segKey(g)} g={g} i={i} />)}
          </ol>
          {c.on("read") && (
            <div className="mt-4 grid gap-1.5 text-[13px] text-ink-2">
              {d.gaps.slice(0, 4).map((g, i) => g.sample_queries?.[0] && (
                <p key={i} className="rp-in truncate" style={delay(i * c.ms("read") / 5)}>
                  <span className="mr-2 text-[11px] text-ink-3">{i + 1}위 질의</span>“{g.sample_queries[0]}”
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {c.on("propose") && (
        <div id="rp-topics" className="rp-anchor mt-6">
          <h3 className="text-[14px] font-semibold text-ink">Claude가 제안한 주제 {d.batch.length}개</h3>
          <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {d.batch.map((t, i) => <TopicCard key={t.id} t={t} i={i} from={from(t.spec)} mine={t.id === d.topic.id} pick={pick} />)}
          </ol>
        </div>
      )}

      {pick && (
        <div id="rp-why" className="rp-anchor rp-in mt-4 rounded-xl border border-accent/40 bg-accent-soft/50 p-4">
          <p className="text-[12px] font-medium text-accent">이 주제를 고른 이유</p>
          <p className="mt-1 text-[15px] leading-relaxed text-ink"><Typed text={d.topic.spec.rationale} ms={c.ms("pick") * 0.6} still={c.still} /></p>
          <div className="mt-3 grid gap-3 text-[13px] md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="rp-in" style={delay(c.ms("pick") * 0.4)}>
              <p className="text-[12px] text-ink-3">근거가 된 실제 질의</p>
              <ul className="mt-1 space-y-0.5 text-ink-2">{d.topic.spec.queries.map((q) => <li key={q}>“{q}”</li>)}</ul>
            </div>
            <div className="rp-in text-ink-2" style={delay(c.ms("pick") * 0.55)}>
              <p className="text-[12px] text-ink-3">글 유형 · 노리는 엔진</p>
              <p className="mt-1">{TYPE[d.topic.spec.type]} · {d.topic.spec.engines.join(", ")}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function GapChip({ g, i }: { g: Seg; i: number }) {
  const ref = useRef<HTMLLIElement>(null);
  useFlyIn(ref, `rp-seg-${segKey(g)}`, i * 70);
  return (
    <li ref={ref} id={`rp-gap-${i}`} className="flex items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[12px] ring-1 ring-[var(--rp-gap)]/40">
      <b className="tabular-nums text-[var(--rp-gap)]">{i + 1}</b>
      <span className="text-ink">{TP[g.topic] ?? g.topic}</span>
      <span className="text-ink-3">{MK[g.market]} · {ST[g.stage]}</span>
    </li>
  );
}

function TopicCard({ t, i, from, mine, pick }: { t: ReplayData["batch"][number]; i: number; from: string | null; mine: boolean; pick: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  useFlyIn(ref, from, i * 180);
  return (
    <li ref={ref} className={`rounded-lg border p-3 transition-[opacity,border-color,box-shadow] duration-500 ${pick && mine ? "border-accent bg-surface shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line bg-surface"} ${pick && !mine ? "opacity-40" : ""}`}>
      <p className="flex flex-wrap gap-1 text-[11px] text-ink-3">
        <span>{MK[t.spec.market]}</span>·<span>{ST[t.spec.stage]}</span>
        {pick && mine && <span className="ml-auto rounded bg-accent px-1.5 font-medium text-white">이 글</span>}
      </p>
      <p className="mt-1.5 text-[13px] font-medium leading-snug text-ink">{t.spec.title}</p>
    </li>
  );
}

/* 2단계: 웹 검색 결과가 쌓이고 조사 메모가 써진다 */
function Research({ p, c, question }: { p: Plan; c: Ctx; question: string }) {
  const src = p.root?.sources ?? [];
  const per = (c.ms("sources") * 0.8) / Math.max(1, src.length);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px]">
          <p className="text-[11px] text-ink-3">답할 질문</p>
          <p className="mt-0.5 text-ink">{c.now("search") ? <Typed text={question} ms={c.ms("search") * 0.7} still={c.still} /> : question}</p>
        </div>
        {c.on("sources") && (
          <ol className="mt-3 space-y-1.5">
            {src.map((x, i) => (
              <li key={x.url} className="rp-in flex min-w-0 items-center gap-2 rounded-md bg-canvas px-2 py-1.5 text-[12px]" style={delay(i * per)}>
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-surface-2 text-[10px] font-semibold uppercase text-ink-2">{host(x.url)[0]}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{host(x.url)}</span>
                  <span className="block truncate text-ink-3">{x.title && x.title !== x.url ? x.title : x.url.replace(/^https?:\/\/[^/]+/, "") || "/"}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="min-w-0 rounded-xl border border-line bg-surface p-4">
        <p className="text-[12px] font-medium text-ink-3">조사 메모</p>
        {!p.notes.some((_, i) => c.on(`note-${i}`)) && <p className="mt-3 text-[13px] text-ink-3">검색 결과를 읽는 중이에요</p>}
        {p.notes.map((s, i) => {
          if (!c.on(`note-${i}`)) return null;
          const live = c.now(`note-${i}`), per = (c.ms(`note-${i}`) * 0.85) / s.items.length;
          return (
            <div key={i} className="rp-in mt-3">
              {s.title && <h3 className="text-[14px] font-semibold text-ink">{s.title}</h3>}
              <ul className="mt-1.5 space-y-1.5">
                {s.items.map((x, j) => (
                  <li key={j} className={`${live ? "rp-in" : ""} relative pl-3 text-[13px] leading-relaxed text-ink-2 before:absolute before:left-0 before:top-[0.6em] before:h-1 before:w-1 before:rounded-full before:bg-ink-3`} style={live ? delay(j * per) : undefined}>
                    {live ? <Typed text={x.text} ms={per * 0.9} delay={j * per} still={c.still} /> : x.text}
                    {x.urls.map((u) => <span key={u} className={`${live ? "rp-in" : ""} ml-1.5 inline-block rounded bg-accent-soft px-1.5 align-[1px] text-[11px] text-accent`} style={live ? delay(j * per + per * 0.9) : undefined}>{host(u)}</span>)}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function useTween(target: number, ms: number) {
  const [v, setV] = useState(target);
  const at = useRef(target);
  useEffect(() => {
    const a = at.current, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const f = ms <= 0 ? 1 : Math.min(1, (t - t0) / ms);
      at.current = a + (target - a) * f;
      setV(at.current);
      if (f < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return Math.round(v);
}

/* 3단계: 개요 뼈대 → 절마다 본문이 채워진다 */
function Writing({ p, c }: { p: Plan; c: Ctx }) {
  const paper = useRef<HTMLDivElement>(null);
  const root = p.root!;
  const w = p.secs.reduce((a, _, i) => (c.on(`write-${i}`) ? i : a), -1);
  const total = p.blocks.join("").length || 1;
  const written = w < 0 ? 0 : p.blocks.slice(0, p.secs[w].to).join("").length;
  const r = RULES[root.channel];
  const size = useTween(Math.round((p.size * written) / total), c.still ? 0 : Math.max(300, c.ms(`write-${w}`) * 0.8));
  const unit = r.unit === "words" ? "단어" : "자";
  const scale = r.max * 1.15;

  useEffect(() => {
    const box = paper.current, el = box?.querySelector<HTMLElement>(`[data-sec="${Math.max(0, w)}"]`);
    if (box && el && !c.still) box.scrollTo({ top: el.offsetTop - 16, behavior: "smooth" });
  }, [w, c.still]);

  return (
    <div className="rounded-xl border border-line bg-canvas">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 text-[12px]">
        <span className="font-medium text-ink">{CHANNEL_LABEL[root.channel]} 초안</span>
        <span className="text-ink-3">조사 메모와 작성 가이드를 보고 Opus가 써요</span>
        <span className="ml-auto flex min-w-[220px] flex-1 items-center gap-2 sm:max-w-[320px]">
          <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
            <span className="absolute inset-y-0 bg-[var(--rp-ok)]/20" style={{ left: `${(r.min / scale) * 100}%`, width: `${((r.max - r.min) / scale) * 100}%` }} />
            <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.min(100, (size / scale) * 100)}%` }} />
          </span>
          <span className="shrink-0 tabular-nums text-ink-2"><b className="font-semibold text-ink">{n0(size)}</b>{unit} · 기준 {n0(r.min)}~{n0(r.max)}</span>
        </span>
      </div>
      <div ref={paper} id="rp-paper" className="rp-paper relative max-h-[520px] overflow-y-auto bg-surface px-5 py-5 md:max-h-[560px] md:px-10">
        {!c.on("outline") && <p className="text-[13px] text-ink-3">개요를 기다리는 중</p>}
        {c.on("outline") && p.secs.map((s, i) => {
          const blocks = p.blocks.slice(s.from, s.to);
          if (i <= w) {
            const live = c.now(`write-${i}`), per = (c.ms(`write-${i}`) * 0.85) / blocks.length;
            return (
              <div key={i} data-sec={i}>
                {blocks.map((b, j) => <div key={j} className={`prose-blog rp-block ${live ? "rp-wipe" : ""}`} style={live ? delay(j * per) : undefined} dangerouslySetInnerHTML={{ __html: renderMd(b) }} />)}
                {live && <span className="rp-caret" />}
              </div>
            );
          }
          return (
            <div key={i} data-sec={i} className="rp-in mb-6" style={c.now("outline") ? delay(i * c.ms("outline") * 0.7 / p.secs.length) : undefined}>
              <p className={`font-semibold text-ink-3 ${i === 0 ? "text-[18px]" : "text-[15px]"}`}>{i === 0 ? plain(p.blocks[0]) : s.title}</p>
              <div className="mt-2 space-y-1.5">
                {[92, 100, 74].slice(0, i === 0 ? 2 : 3).map((x, j) => <div key={j} className="skeleton h-2 rounded" style={{ width: `${x}%` }} />)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* 4단계: 자동 점검, 한 번의 자동 수정, [확인 필요] 표시 */
function Checks({ p, c }: { p: Plan; c: Ctx }) {
  const per = (c.ms("checks") * 0.8) / Math.max(1, p.checks.length);
  const live = c.now("checks");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <ul className="space-y-1.5">
        {p.checks.map((x, i) => (
          <li key={x.key} className={`${live ? "rp-in" : ""} flex items-start gap-2.5 rounded-md bg-canvas px-3 py-2 text-[13px]`} style={live ? delay(i * per) : undefined}>
            <span className={`${live ? "rp-pop" : ""} mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${x.ok ? "bg-[var(--rp-ok)]" : "bg-[var(--rp-bad)]"}`} style={live ? delay(i * per + 120) : undefined}>{x.ok ? "✓" : "✕"}</span>
            <span className="min-w-0">
              <span className="font-medium text-ink">{x.label}</span>
              {x.detail && <span className="block truncate text-[12px] text-ink-3">{x.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="space-y-3">
        <div className={`rounded-lg border px-3 py-2.5 text-[13px] ${p.root?.fixed ? "border-[var(--rp-gap)]/50" : "border-line"}`}>
          <p className="font-medium text-ink">자동 수정</p>
          <p className="mt-0.5 text-ink-2">{p.root?.fixed
            ? (c.on("fix") ? <span className="rp-in inline-block">점검에 걸린 항목만 고쳐 달라고 한 번 다시 썼어요. 위 결과는 고친 뒤 기준이에요.</span> : "점검 결과를 보는 중")
            : "처음 쓴 본문이 점검을 통과해서 고치지 않았어요."}</p>
        </div>
        {c.on("flags") && (
          <div className="rp-in rounded-lg border border-line px-3 py-2.5 text-[13px]">
            <p className="font-medium text-ink">확인 필요 {p.flags.length}곳</p>
            <p className="mt-0.5 text-[12px] text-ink-3">팩트 시트에 없는 사실은 지어내지 않고 이렇게 표시해 사람에게 넘겨요</p>
            <ol className="mt-2 space-y-1">
              {p.flags.map((f, i) => (
                <li key={i} className={c.now("flags") ? "rp-in" : ""} style={c.now("flags") ? delay(250 + i * 220) : undefined}>
                  <mark className="verify-flag text-[12px]">{f}</mark>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}

const KIND: [RegExp, string][] = [[/^# /, "제목"], [/^## /, "소제목"], [/^#{3,} /, "작은 제목"], [/^\|/, "표"], [/^([-*] |\d+\. )/, "목록"], [/^>/, "인용"], [/^---/, "구분선"]];
const kindOf = (b: string) => KIND.find(([re]) => re.test(b))?.[1] ?? "문단";

/* 5단계: 블록마다 따른 가이드 항목 배지가 날아와 붙는다 */
function Guide({ p, c }: { p: Plan; c: Ctx }) {
  const t = p.trace!;
  const by = new Map(t.blocks.map((b) => [b.i, b]));
  const count = new Map<string, number>();
  for (const b of t.blocks) for (const id of b.ids) count.set(id, (count.get(id) ?? 0) + 1);
  const items = [...t.items].sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0));
  const top = new Set(items.slice(0, 3).map((x) => x.id));
  const sum = c.on("summary");
  const per = (c.ms("badges") * 0.8) / Math.max(1, p.blocks.length);
  return (
    <div>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((x) => (
          <li key={x.id} id={`rp-gi-${x.id}`} title={plain(x.text)}
            className={`flex max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-[12px] ring-1 transition-opacity duration-500 ${sum && !top.has(x.id) ? "opacity-40" : ""} ${sum && top.has(x.id) ? "bg-accent-soft ring-accent/50" : "bg-surface ring-line"}`}>
            <b className="tabular-nums text-accent">{x.id}</b>
            <span className="hidden max-w-[16em] truncate text-ink-2 sm:inline">{plain(x.text)}</span>
            {sum && <span className="rp-pop tabular-nums text-ink-3">×{count.get(x.id)}</span>}
          </li>
        ))}
      </ul>
      <ol className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
        {p.blocks.map((b, i) => {
          const tb = by.get(i);
          return (
            <li key={i} className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-x-2 gap-y-1 border-b border-line px-3 py-1.5 last:border-b-0 sm:grid-cols-[60px_minmax(0,1fr)_auto]" title={tb?.why}>
              <span className="text-[11px] text-ink-3">{kindOf(b)}</span>
              <span className={`truncate text-[12px] ${/^#/.test(b) ? "font-semibold text-ink" : "text-ink-2"}`}>{plain(b)}</span>
              <span className="col-start-2 flex flex-wrap gap-1 sm:col-start-3 sm:justify-end">
                {tb?.ids.map((id) => <Badge key={id} id={id} hot={sum && top.has(id)} delay={i * per} />)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Badge({ id, hot, delay: d }: { id: string; hot: boolean; delay: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFlyIn(ref, `rp-gi-${id}`, d);
  return <span ref={ref} className={`rounded px-1.5 py-px text-[11px] font-medium tabular-nums ${hot ? "bg-accent text-white" : "bg-accent-soft text-accent"}`}>{id}</span>;
}

/* 6단계: 원본에서 매체별 글이 갈라져 나온다 */
function Media({ p, c, topicId, title }: { p: Plan; c: Ctx; topicId: string; title: string }) {
  const root = p.root!;
  const unitOf = (ch: typeof root.channel) => (RULES[ch].unit === "words" ? "단어" : "자");
  return (
    <div>
      <div id="rp-origin" className="rounded-lg border border-line bg-canvas px-4 py-3">
        <p className="text-[11px] text-ink-3">원본 · {CHANNEL_LABEL[root.channel]} · {n0(p.size)}{unitOf(root.channel)}</p>
        <p className="mt-0.5 text-[14px] font-medium text-ink">{title}</p>
      </div>
      <div className="mx-auto h-5 w-px bg-line" aria-hidden="true" />
      {c.on("fan") && (
        <ol className="grid gap-3 md:grid-cols-3">
          {p.children.map((x, i) => <MediaCard key={x.id} i={i} channel={CHANNEL_LABEL[x.channel]} size={`${n0(measure(x.body_md!, x.channel).size)}${unitOf(x.channel)}`} text={opening(x.body_md!)} />)}
        </ol>
      )}
      <p className="mt-3 text-[12px] text-ink-3">
        매체마다 분량·말투 기준이 달라 원본을 바탕으로 Sonnet이 다시 써요.{" "}
        {p.revisions > 0 && `원본에는 이후 수정 버전 ${p.revisions}개가 더 있어요. 재생은 첫 버전 기준이에요. `}
        <Link href={`/blog/${topicId}`} className="text-accent underline underline-offset-2">글 전체 보기</Link>
      </p>
    </div>
  );
}

function MediaCard({ i, channel, size, text }: { i: number; channel: string; size: string; text: string }) {
  const ref = useRef<HTMLLIElement>(null);
  useFlyIn(ref, "rp-origin", i * 260);
  return (
    <li ref={ref} className="rounded-xl border border-line bg-surface p-4">
      <p className="flex items-center justify-between text-[12px]"><span className="font-semibold text-ink">{channel}</span><span className="tabular-nums text-ink-3">{size}</span></p>
      <p className="mt-2 line-clamp-5 text-[13px] leading-relaxed text-ink-2">{text}</p>
    </li>
  );
}
