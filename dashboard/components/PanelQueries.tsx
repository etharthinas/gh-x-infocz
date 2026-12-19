"use client";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PanelRow } from "@/app/api/panel/route";
import { valueLabel } from "@/lib/axes";
import { num } from "@/lib/scope";
import { SortTh } from "./Sort";
import { Seg } from "./ui";

// 설정 > 측정 질문: 매일 Claude에 묻는 질문 목록. 넣고, 문장을 고치고, 뺀다. 바뀐 목록은 다음 수집부터 돈다.
const MARKETS = ["kr_ax", "kr_security", "us_security"] as const;
const STAGES = ["problem", "tech_name", "tech_detail", "vendor"] as const;
type SortKey = "query_text" | "market" | "stage" | "weight" | "since";
const day = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

async function call(body: object) {
  const r = await fetch("/api/panel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, error: (j as { error?: string }).error };
}

function AxisSelect({ axis, value, onChange, values }: { axis: string; value: string; onChange: (v: string) => void; values: readonly string[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="field shrink-0 pr-7">
      {values.map((v) => <option key={v} value={v}>{valueLabel(axis, v)}</option>)}
    </select>
  );
}

export function PanelQueries() {
  const [rows, setRows] = useState<PanelRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [market, setMarket] = useState<string>("kr_ax");
  const [stage, setStage] = useState<string>("problem");
  const [tab, setTab] = useState<"on" | "manual" | "off">("on");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "since", desc: true });
  const [edit, setEdit] = useState<{ id: number; text: string; market: string; stage: string } | null>(null);
  const editBox = useRef<HTMLTableRowElement>(null);

  const load = useCallback(() => fetch("/api/panel").then((r) => r.json()).then(setRows).catch(() => setErr("목록을 불러오지 못했어요")), []);
  useEffect(() => { load(); }, [load]);

  const run = async (body: object, confirmText?: string) => {
    setBusy(true); setErr(null);
    let r = await call(body);
    if (r.status === 409 && confirmText === undefined && r.error?.endsWith("뺄까요?") && window.confirm(r.error)) r = await call({ ...body, force: true });
    setBusy(false);
    if (!r.ok) { if (!r.error?.endsWith("뺄까요?")) setErr(r.error ?? "저장하지 못했어요"); return false; }
    await load();
    return true;
  };

  const add = async () => {
    if (!text.trim() || busy) return;
    if (await run({ action: "add", text, market, stage })) setText("");
  };
  const saveEdit = async () => {
    if (!edit) return;
    const r = rows?.find((x) => x.query_id === edit.id);
    const same = r && r.query_text === edit.text.trim() && r.market === edit.market && r.stage === edit.stage;
    if (!same && edit.text.trim()) await run({ action: "edit", query_id: edit.id, text: edit.text, market: edit.market, stage: edit.stage });
    setEdit(null);
  };

  const next = rows?.[0]?.next_day;
  const on = (r: PanelRow) => !r.until;
  const all = rows ?? [];
  const counts = { on: all.filter(on).length, manual: all.filter((r) => on(r) && r.source === "manual").length, off: all.filter((r) => !on(r)).length };
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    const out = all.filter((r) => (tab === "off" ? !on(r) : on(r) && (tab === "on" || r.source === "manual")) && (!s || r.query_text.toLowerCase().includes(s)));
    const dir = sort.desc ? -1 : 1;
    return out.sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      if (av == null) return bv == null ? 0 : 1;
      if (bv == null) return -1;
      return (typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv), "ko")) * dir;
    });
  }, [all, tab, search, sort]);
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key === "weight" || key === "since" }));

  return (
    <div className="pt-2">
      {next && <p className="text-[13px] text-ink-2">매일 Claude에 묻는 질문 {num(counts.on)}개. 바꾼 내용은 {day(next)} 03:00 수집부터 돌아요.</p>}

      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="mt-6 flex flex-wrap items-center gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="새 질문 (잠재 고객이 AI에 물을 법한 문장)" maxLength={500}
          className="field min-w-[280px] flex-1" />
        <AxisSelect axis="market" value={market} onChange={setMarket} values={MARKETS} />
        <AxisSelect axis="stage" value={stage} onChange={setStage} values={STAGES} />
        <button type="submit" disabled={!text.trim() || busy} className="btn btn-primary">추가</button>
      </form>
      {err && <p role="alert" className="mt-3 text-[13px] text-red-600 dark:text-red-400">{err}</p>}

      <section className="mt-8">
        <div className="flex flex-wrap items-center gap-3 pb-4">
          <Seg label="질문 보기" value={tab} onChange={setTab}
            options={[["on", `측정 중 ${num(counts.on)}`], ["manual", `직접 등록 ${num(counts.manual)}`], ["off", `뺀 질문 ${num(counts.off)}`]]} />
          <label className="field flex min-w-0 flex-1 items-center gap-2">
            <MagnifyingGlass size={14} className="text-ink-3" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="질문 검색" className="w-full bg-transparent outline-none placeholder:text-ink-3" />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="tbl min-w-[860px]">
            <thead>
              <tr>
                <SortTh label="질문" on={sort.key === "query_text" ? sort.desc : null} onClick={() => onSort("query_text")} />
                <SortTh label="시장" on={sort.key === "market" ? sort.desc : null} onClick={() => onSort("market")} />
                <SortTh label="인지 단계" on={sort.key === "stage" ? sort.desc : null} onClick={() => onSort("stage")} />
                <SortTh label="가중치" className="num" title="1,601개 전체 질문 중 이 질문이 대표하는 수. 직접 등록한 질문은 1" on={sort.key === "weight" ? sort.desc : null} onClick={() => onSort("weight")} />
                <SortTh label="시작" className="num" on={sort.key === "since" ? sort.desc : null} onClick={() => onSort("since")} />
                <th className="num" aria-label="할 일" />
              </tr>
            </thead>
            <tbody>
              {!rows && Array.from({ length: 8 }, (_, i) => <tr key={i}><td colSpan={6}><div className="skeleton h-5 rounded" /></td></tr>)}
              {shown.map((r) => edit?.id === r.query_id ? (
                <tr key={r.query_id} ref={editBox}
                  onBlur={(e) => { if (!editBox.current?.contains(e.relatedTarget as Node)) saveEdit(); }}
                  onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); if (e.key === "Enter") { e.preventDefault(); saveEdit(); } }}>
                  <td><input autoFocus value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} maxLength={500} className="field w-full" /></td>
                  <td><AxisSelect axis="market" value={edit.market} onChange={(v) => setEdit({ ...edit, market: v })} values={MARKETS} /></td>
                  <td><AxisSelect axis="stage" value={edit.stage} onChange={(v) => setEdit({ ...edit, stage: v })} values={STAGES} /></td>
                  <td colSpan={3} className="num text-[12px] text-ink-3">고치면 새 질문으로 바뀌어요</td>
                </tr>
              ) : (
                <tr key={r.query_id} className={`group ${on(r) ? "" : "text-ink-3"}`}>
                  <td className="max-w-[460px]">
                    <button type="button" disabled={!on(r) || busy} onClick={() => setEdit({ id: r.query_id, text: r.query_text, market: r.market, stage: r.stage })}
                      className={`-mx-1.5 w-full rounded px-1.5 py-0.5 text-left leading-snug ${on(r) ? "text-ink hover:bg-surface-2" : ""}`}>
                      {r.query_text}
                    </button>
                    {r.source === "manual" && <span className="chip mt-1 inline-block text-[11px] text-ink-3">직접 등록</span>}
                  </td>
                  <td className="whitespace-nowrap text-ink-2">{valueLabel("market", r.market)}</td>
                  <td className="whitespace-nowrap text-ink-2">{valueLabel("stage", r.stage)}</td>
                  <td className="num text-ink-2">{r.weight != null ? r.weight.toFixed(1) : "-"}</td>
                  <td className="num text-ink-3">{r.until ? `${day(r.until)}부터 뺌` : next && r.since >= next ? `${day(r.since)}부터` : day(r.since)}</td>
                  <td className="num">
                    {on(r)
                      ? <button type="button" disabled={busy} onClick={() => run({ action: "remove", query_id: r.query_id })} className="btn-text opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100">빼기</button>
                      : next && r.until && r.until >= next && <button type="button" disabled={busy} onClick={() => run({ action: "add", text: r.query_text, market: r.market, stage: r.stage })} className="btn-text">되돌리기</button>}
                  </td>
                </tr>
              ))}
              {rows && shown.length === 0 && <tr><td colSpan={6} className="py-16 text-center text-sm text-ink-3">해당하는 질문이 없어요.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
