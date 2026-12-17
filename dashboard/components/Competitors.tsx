"use client";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CompetitorRow } from "@/app/api/competitors/route";
import { valueLabel } from "@/lib/axes";
import { MARKETS } from "@/lib/brands";
import { num, pct } from "@/lib/scope";
import { EntityLink } from "./EntityLink";
import { useSort } from "./Sort";
import { Seg, Switch } from "./ui";

// 설정 > 경쟁사: 경쟁사를 넣고, 별칭·시장·도메인을 고치고, 추적을 켠다.
// 추적하는 경쟁사는 현황 > 브랜드별 언급률에 늘 보인다. 넣거나 별칭을 더하면 지난 답변에서도 다시 찾는다 (db/competitors.sql)
type Edit = { id: number; aliases: string; markets: string[]; domains: string };
const split = (s: string) => s.split(/[,，]/).map((x) => x.trim()).filter(Boolean);
const mk = (ms: string[]) => MARKETS.filter((m) => ms.includes(m)).map((m) => valueLabel("market", m)).join(", ");

async function call(body: object) {
  const r = await fetch("/api/competitors", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, ...(j as { error?: string; answers?: number }) };
}

// 데이터 새로 고침은 매시 7분에 시작해 2분쯤 걸린다 (pg_cron dash-refresh)
function nextRefresh() {
  const t = new Date();
  const at = new Date(t);
  at.setMinutes(10, 0, 0);
  if (at <= t) at.setHours(at.getHours() + 1);
  return `${at.getHours()}시 10분`;
}

function MarketPick({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="seg shrink-0" role="group" aria-label="시장">
      {MARKETS.map((m) => (
        <button key={m} type="button" aria-pressed={value.includes(m)}
          onClick={() => onChange(value.includes(m) ? value.filter((x) => x !== m) : [...value, m])}>
          {valueLabel("market", m)}
        </button>
      ))}
    </div>
  );
}

export function Competitors() {
  const [rows, setRows] = useState<CompetitorRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", aliases: "", markets: [] as string[], domains: "" });
  const [tab, setTab] = useState<"all" | "tracked">("all");
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<Edit | null>(null);
  const editBox = useRef<HTMLTableRowElement>(null);

  const load = useCallback(() => fetch("/api/competitors").then((r) => r.json()).then(setRows).catch(() => setErr("목록을 불러오지 못했어요")), []);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    if (!form.name.trim() || busy) return;
    if (!form.markets.length) { setErr("시장을 하나 이상 골라 주세요"); return; }
    setBusy(true); setErr(null); setNote(null);
    const r = await call({ action: "add", name: form.name, aliases: split(form.aliases), markets: form.markets, domains: split(form.domains) });
    setBusy(false);
    if (!r.ok) { setErr(r.error ?? "저장하지 못했어요"); return; }
    setNote(`${form.name.trim()}: 매일 측정 답변 ${num(r.answers ?? 0)}개에서 찾았어요`);
    setForm({ name: "", aliases: "", markets: [], domains: "" });
    await load();
  };

  const saveEdit = async () => {
    if (!edit) return;
    const r0 = rows?.find((x) => x.id === edit.id);
    setEdit(null);
    if (!r0) return;
    const aliases = split(edit.aliases), domains = split(edit.domains);
    const same = aliases.join("\n") === r0.aliases.join("\n") && domains.join("\n") === r0.domains.join("\n")
      && [...edit.markets].sort().join() === [...r0.markets].sort().join();
    if (same) return;
    if (!edit.markets.length) { setErr("시장을 하나 이상 골라 주세요"); return; }
    setBusy(true); setErr(null); setNote(null);
    const r = await call({ action: "edit", id: edit.id, aliases, markets: edit.markets, domains });
    setBusy(false);
    if (!r.ok) setErr(r.error ?? "저장하지 못했어요");
    else if (r.answers != null) setNote(`${r0.name}: 매일 측정 답변 ${num(r.answers)}개에서 찾았어요`);
    await load();
  };

  const track = async (row: CompetitorRow, on: boolean) => {
    setRows((rs) => rs?.map((x) => (x.id === row.id ? { ...x, tracked: on } : x)) ?? rs);
    const r = await call({ action: "track", id: row.id, on });
    if (!r.ok) { setErr(r.error ?? "저장하지 못했어요"); await load(); }
  };

  const all = useMemo(() => rows ?? [], [rows]);
  const tracked = all.filter((r) => r.tracked).length;
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return all.filter((r) => (tab === "all" || r.tracked) && (!s || [r.name, ...r.aliases, ...r.domains].some((x) => x.toLowerCase().includes(s))));
  }, [all, tab, search]);
  const t = useSort(shown, {
    name: (r) => r.name, aliases: (r) => r.aliases.join(", "), markets: (r) => mk(r.markets), domains: (r) => r.domains[0],
    rate: (r) => r.rate, tracked: (r) => r.tracked,
  });
  const open = (r: CompetitorRow) => !busy && setEdit({ id: r.id, aliases: r.aliases.join(", "), markets: r.markets, domains: r.domains.join(", ") });

  return (
    <div className="pt-2">
      {rows && <p className="text-[13px] text-ink-2">추적하는 경쟁사는 현황 브랜드별 언급률에 늘 보여요. 새로 넣거나 고친 이름은 {nextRefresh()}쯤 모든 화면에 반영돼요.</p>}

      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="mt-6 flex flex-wrap items-center gap-2">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="경쟁사 이름" maxLength={100} className="field w-[180px]" />
        <input value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} placeholder="별칭 (쉼표로 구분)" className="field min-w-[200px] flex-1" />
        <MarketPick value={form.markets} onChange={(markets) => setForm({ ...form, markets })} />
        <input value={form.domains} onChange={(e) => setForm({ ...form, domains: e.target.value })} placeholder="홈페이지 도메인" className="field w-[180px]" />
        <button type="submit" disabled={!form.name.trim() || busy} className="btn btn-primary">{busy ? "찾는 중" : "추가"}</button>
      </form>
      {err && <p role="alert" className="mt-3 text-[13px] text-red-600 dark:text-red-400">{err}</p>}
      {note && !err && <p className="mt-3 text-[13px] text-ink-2">{note}</p>}

      <section className="mt-8">
        <div className="flex flex-wrap items-center gap-3 pb-4">
          <Seg label="경쟁사 보기" value={tab} onChange={setTab} options={[["all", `전체 ${num(all.length)}`], ["tracked", `추적 ${num(tracked)}`]]} />
          <label className="field flex min-w-0 flex-1 items-center gap-2">
            <MagnifyingGlass size={14} className="text-ink-3" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="경쟁사 검색" className="w-full bg-transparent outline-none placeholder:text-ink-3" />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="tbl min-w-[900px]">
            <colgroup><col className="w-[220px]" /><col /><col className="w-[200px]" /><col className="w-[180px]" /><col className="w-[120px]" /><col className="w-[64px]" /></colgroup>
            <thead>
              <tr>
                {t.th("name", "경쟁사")}
                {t.th("aliases", "별칭")}
                {t.th("markets", "시장")}
                {t.th("domains", "도메인")}
                {t.th("rate", "최근 7일 언급률", "num", "매일 측정 최근 7일, 가중 언급률")}
                {t.th("tracked", "추적")}
              </tr>
            </thead>
            <tbody>
              {!rows && Array.from({ length: 8 }, (_, i) => <tr key={i}><td colSpan={6}><div className="skeleton h-5 rounded" /></td></tr>)}
              {t.rows.map((r) => edit?.id === r.id ? (
                <tr key={r.id} ref={editBox}
                  onBlur={(e) => { if (!editBox.current?.contains(e.relatedTarget as Node)) saveEdit(); }}
                  onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); if (e.key === "Enter") { e.preventDefault(); saveEdit(); } }}>
                  <td className="max-w-0"><EntityLink name={r.name} /></td>
                  <td><input autoFocus value={edit.aliases} onChange={(e) => setEdit({ ...edit, aliases: e.target.value })} placeholder="쉼표로 구분" className="field w-full" /></td>
                  <td><MarketPick value={edit.markets} onChange={(markets) => setEdit({ ...edit, markets })} /></td>
                  <td><input value={edit.domains} onChange={(e) => setEdit({ ...edit, domains: e.target.value })} placeholder="example.com" className="field w-full" /></td>
                  <td className="num text-ink-2">{pct(r.rate)}</td>
                  <td />
                </tr>
              ) : (
                <tr key={r.id}>
                  <td className="max-w-0"><EntityLink name={r.name} /></td>
                  <td className="max-w-0">
                    <button type="button" onClick={() => open(r)} className="-mx-1.5 block w-full truncate rounded px-1.5 py-0.5 text-left text-ink-2 hover:bg-surface-2">
                      {r.aliases.join(", ") || <span className="text-ink-3">-</span>}
                    </button>
                  </td>
                  <td>
                    <button type="button" onClick={() => open(r)} className="-mx-1.5 w-full whitespace-nowrap rounded px-1.5 py-0.5 text-left text-ink-2 hover:bg-surface-2">{mk(r.markets) || "-"}</button>
                  </td>
                  <td className="max-w-0">
                    <button type="button" onClick={() => open(r)} className="-mx-1.5 block w-full truncate rounded px-1.5 py-0.5 text-left text-ink-2 hover:bg-surface-2">
                      {r.domains.join(", ") || <span className="text-ink-3">-</span>}
                    </button>
                  </td>
                  <td className="num">{pct(r.rate)}</td>
                  <td><Switch on={r.tracked} onChange={(on) => track(r, on)} label={`${r.name} 추적`} /></td>
                </tr>
              ))}
              {rows && shown.length === 0 && <tr><td colSpan={6} className="py-16 text-center text-sm text-ink-3">해당하는 경쟁사가 없어요.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
