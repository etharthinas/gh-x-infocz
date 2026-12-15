"use client";
import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { useMemo, useState, type ReactNode } from "react";

export type SortVal = string | number | boolean | null | undefined;
type State = { key: string; desc: boolean } | null;

const blank = (v: SortVal) => v == null || v === "" || (typeof v === "number" && Number.isNaN(v));

// 표 정렬: 머리글을 누르면 그 칸으로, 한 번 더 누르면 반대로. 숫자는 큰 것부터, 글자는 가나다순부터 시작한다.
// 빈 값은 방향과 상관없이 늘 뒤로. pin에 걸린 행(인포시즈)은 늘 맨 위
export function useSort<T>(rows: T[], get: Record<string, (r: T) => SortVal>, init: State = null, pin?: (r: T) => boolean) {
  const [s, setS] = useState<State>(init);
  const sorted = useMemo(() => {
    if (!s || !get[s.key]) return rows;
    const f = get[s.key], dir = s.desc ? -1 : 1;
    return rows.map((r, i) => ({ r, i, v: f(r) })).sort((a, b) => {
      if (pin) { const pa = pin(a.r), pb = pin(b.r); if (pa !== pb) return pa ? -1 : 1; }
      if (blank(a.v) || blank(b.v)) return blank(a.v) === blank(b.v) ? a.i - b.i : blank(a.v) ? 1 : -1;
      const c = typeof a.v === "string" && typeof b.v === "string" ? a.v.localeCompare(b.v, "ko") : Number(a.v) - Number(b.v);
      return c * dir || a.i - b.i;
    }).map((x) => x.r);
    // get은 매 렌더 새 객체라 키만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, s, pin]);
  const click = (key: string) => setS((cur) => {
    if (cur?.key === key) return { key, desc: !cur.desc };
    const sample = rows.map(get[key]).find((v) => !blank(v));
    return { key, desc: typeof sample !== "string" };
  });
  const th = (key: string, label: ReactNode, className = "", title?: string) => (
    <SortTh key={key} label={label} on={s?.key === key ? s.desc : null} onClick={() => click(key)} className={className} title={title} />
  );
  return { rows: sorted, th, sort: s };
}

export function SortTh({ label, on, onClick, className = "", title }: { label: ReactNode; on: boolean | null; onClick: () => void; className?: string; title?: string }) {
  // 숫자 칸은 글자가 오른쪽 끝에 붙고 정렬 표시는 왼쪽에 (머리글이 숫자 끝과 맞는다). .tbl th > button이 칸 폭을 채운다
  const num = /\bnum\b/.test(className);
  const caret = <span className="inline-block w-[11px] shrink-0">{on != null && (on ? <CaretDown size={11} weight="bold" /> : <CaretUp size={11} weight="bold" />)}</span>;
  return (
    <th className={className} title={title} aria-sort={on == null ? undefined : on ? "descending" : "ascending"}>
      <button type="button" onClick={onClick} className={`hover:text-ink ${on != null ? "font-medium text-ink" : ""}`}>
        {num && caret}<span>{label}</span>{!num && caret}
      </button>
    </th>
  );
}

// 서버에서 그리는 표용: 칸마다 정렬 값(v)과 보일 내용(c)을 받는다
export type Cell = { v: SortVal; c: ReactNode; className?: string };
export function SortTable({ head, rows, colgroup, className = "tbl" }: {
  head: { label: ReactNode; className?: string }[];
  rows: { key: string; cells: Cell[]; className?: string }[];
  colgroup?: ReactNode;
  className?: string;
}) {
  const get = Object.fromEntries(head.map((_, i) => [String(i), (r: (typeof rows)[number]) => r.cells[i]?.v]));
  const t = useSort(rows, get);
  return (
    <table className={className}>
      {colgroup}
      <thead><tr>{head.map((h, i) => t.th(String(i), h.label, h.className))}</tr></thead>
      <tbody>
        {t.rows.map((r) => (
          <tr key={r.key} className={r.className}>{r.cells.map((c, i) => <td key={i} className={c.className}>{c.c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}
