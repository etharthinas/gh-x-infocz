"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";

// est: 측정이 없는 날을 앞뒤 측정일로 보간한 점 (답변 수가 없어 MIN_N 검사를 건너뛴다)
export type Point = { v: number; n: number; est?: boolean };
export type Series = { key: string; label: string; color: string; points: Map<string, Point> };

const H = 260, PAD = { l: 44, r: 16, t: 12, b: 28 };
const MIN_N = 10; // 답변이 이보다 적은 점은 끊어서 그리지 않는다 (수치가 흔들림)
const ok = (p: Point | undefined): p is Point => !!p && (p.est || p.n >= MIN_N);

function niceMax(v: number) {
  if (v <= 0) return 0.01;
  const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1];
  return steps.find((s) => s >= v * 1.1) ?? 1;
}

export type Band = { lo: number; hi: number; mid?: number };

export function LineChart({ dates, series, fmt, dateLabel, band }: { dates: string[]; series: Series[]; fmt: (v: number) => string; dateLabel: (d: string) => string; band?: Band }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId();

  // 그리기 전에 실제 폭을 재서 첫 화면부터 카드 안에 맞춘다
  useLayoutEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const max = niceMax(Math.max(0, ...series.flatMap((s) => [...s.points.values()].filter(ok).map((p) => p.v)), band?.hi ?? 0));
  const iw = w - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (dates.length < 2 ? iw / 2 : (i / (dates.length - 1)) * iw);
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const ticks = [0, max / 4, max / 2, (max * 3) / 4, max];
  const every = Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor(iw / 90))));

  const path = (s: Series) => {
    let d = "", pen = false;
    dates.forEach((dt, i) => {
      const p = s.points.get(dt);
      if (!ok(p)) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  // 첫 계열(인포시즈) 아래 면: 끊기지 않은 구간마다 바닥까지 닫는다
  const area = (s: Series) => {
    let d = "", run: number[] = [];
    const flush = () => {
      if (run.length > 1) d += `M${x(run[0]).toFixed(1)},${y(0)}` + run.map((i) => `L${x(i).toFixed(1)},${y(s.points.get(dates[i])!.v).toFixed(1)}`).join("") + `L${x(run[run.length - 1]).toFixed(1)},${y(0)}Z`;
      run = [];
    };
    dates.forEach((dt, i) => (ok(s.points.get(dt)) ? run.push(i) : flush()));
    flush();
    return d;
  };
  // 첫 계열의 마지막 점에 값을 바로 붙인다 (선택한 기간이 바뀌면 다시 그린다)
  const lastI = series[0] ? dates.findLastIndex((dt) => ok(series[0].points.get(dt)) && !series[0].points.get(dt)!.est) : -1;
  const drawKey = `${dates[0]}-${dates.length}-${Math.round(w / 40)}`;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (dates.length === 0) return;
    const i = dates.length < 2 ? 0 : Math.round(((px - PAD.l) / iw) * (dates.length - 1));
    setHover(Math.min(dates.length - 1, Math.max(0, i)));
  };

  if (!dates.length) return <p className="py-20 text-center text-sm text-ink-3">이 범위에는 데이터가 없어요.</p>;

  const hd = hover != null ? dates[hover] : null;
  const rows = hd ? series.map((s) => ({ s, p: s.points.get(hd) })).filter((r) => r.p).sort((a, b) => b.p!.v - a.p!.v) : [];

  return (
    <div ref={box} className="relative">
      {series.length > 1 && <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-2">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>}
      <svg width={w} height={H} className="block overflow-visible" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray={t ? "2 4" : undefined} />
            <text x={PAD.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-[var(--ink-3)] text-[11px] tabular-nums">{fmt(t)}</text>
          </g>
        ))}
        {band && (
          <g>
            <rect x={PAD.l} width={iw} y={y(band.hi)} height={Math.max(0, y(band.lo) - y(band.hi))} fill="var(--ink-3)" opacity={0.09} rx={4} />
            {band.mid != null && <line x1={PAD.l} x2={w - PAD.r} y1={y(band.mid)} y2={y(band.mid)} stroke="var(--ink-3)" strokeDasharray="4 4" opacity={0.6} />}
          </g>
        )}
        {dates.map((d, i) => (i % every === 0 ? (
          <text key={d} x={x(i)} y={H - 8} textAnchor="middle" className="fill-[var(--ink-3)] text-[11px] tabular-nums">{dateLabel(d)}</text>
        ) : null))}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ih} stroke="var(--ink-3)" strokeWidth={1} />}
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={series[0]?.color} stopOpacity={0.22} />
            <stop offset="1" stopColor={series[0]?.color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {series[0] && <path key={`a${drawKey}`} d={area(series[0])} fill={`url(#${gid})`} className="line-after" />}
        {series.map((s) => (
          <path key={s.key + drawKey} d={path(s)} pathLength={1} fill="none" stroke={s.color} strokeWidth={s === series[0] ? 2.25 : 2} strokeLinejoin="round" strokeLinecap="round" className="line-draw" />
        ))}
        {lastI >= 0 && hover == null && (() => {
          const p = series[0].points.get(dates[lastI])!;
          const cx = x(lastI), cy = y(p.v);
          return (
            <g key={`e${drawKey}`} className="line-after">
              <circle cx={cx} cy={cy} r={4.5} fill={series[0].color} stroke="var(--surface)" strokeWidth={2} />
              <text x={cx - 8} y={cy - 12} textAnchor="end" className="fill-[var(--ink)] text-[12px] font-semibold tabular-nums">{fmt(p.v)}</text>
            </g>
          );
        })()}
        {series.map((s) => dates.map((dt, i) => {
          const p = s.points.get(dt);
          if (!ok(p)) return null;
          const lone = !s.points.get(dates[i - 1]) && !s.points.get(dates[i + 1]);
          return lone || hover === i ? <circle key={s.key + dt} cx={x(i)} cy={y(p.v)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} /> : null;
        }))}
      </svg>
      {hd && rows.length > 0 && (
        <div
          className="pointer-events-none absolute top-8 z-10 min-w-44 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-[0_8px_24px_rgb(20_20_15/0.12)]"
          style={{ left: Math.min(x(hover!) + 12, w - 200) }}
        >
          <p className="mb-1.5 text-ink-3">{dateLabel(hd)}</p>
          {rows.map(({ s, p }) => (
            <p key={s.key} className="flex items-center gap-2 py-0.5">
              <span className="size-2 rounded-full" style={{ background: s.color }} />
              <span className="flex-1 text-ink-2">{s.label}</span>
              <span className={`font-medium tabular-nums ${ok(p) ? "text-ink" : "text-ink-3"}`}>{fmt(p!.v)}</span>
              <span className="w-12 text-right text-ink-3 tabular-nums">{p!.est ? "" : `n=${p!.n}`}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
