"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AXIS, METRIC } from "@/lib/axes";
import { queryToView, viewToQuery } from "@/lib/view";
import { Chart, type Row } from "./Chart";

type Open = { k: number; btn: HTMLElement; item: Element; i: number; el: HTMLElement; host: HTMLElement; q: string };
let seq = 0;

// html은 renderGuide 출력만 받는다. 근거 버튼을 누르면 항목 아래에 패널을 끼워 넣고 그 안에 차트를 portal로 그린다.
// React는 dangerouslySetInnerHTML 안쪽을 건드리지 않으므로 html이 같은 동안 끼워 넣은 노드가 유지된다
export function GuideEvidence({ html }: { html: string }) {
  const [open, setOpen] = useState<Open[]>([]);
  // 가이드 본문은 Suspense 안에서 늦게 붙으므로 초안 배지(/blog/guide#g-5.1-2)의 앵커를 붙은 뒤 직접 찾아간다. id에 점이 있어 getElementById
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  function onClick(e: React.MouseEvent) {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("button.g-ev");
    if (!btn) return;
    const cur = open.find((o) => o.btn === btn);
    if (cur) {
      cur.el.remove();
      btn.setAttribute("aria-expanded", "false");
      setOpen(open.filter((o) => o !== cur));
      return;
    }
    const item = btn.closest(".g-item") ?? btn.closest("li, p") ?? btn;
    const i = [...item.querySelectorAll("button.g-ev")].indexOf(btn);
    const host = document.createElement("div");
    let el: HTMLElement = host;
    if (item.tagName === "TR") {
      // 표 행은 바로 아래에 전체 폭 행을 하나 더 넣는다
      el = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = item.children.length;
      td.append(host);
      el.append(td);
    }
    // 한 항목에 근거가 여럿이면 누른 순서와 상관없이 버튼 순서대로 놓는다
    const mine = open.filter((o) => o.item === item).sort((a, b) => a.i - b.i);
    const next = mine.find((o) => o.i > i);
    if (next) next.el.before(el);
    else if (item.tagName === "LI") item.append(el);
    else (mine.at(-1)?.el ?? item).after(el);
    btn.setAttribute("aria-expanded", "true");
    setOpen([...open, { k: ++seq, btn, item, i, el, host, q: btn.dataset.q ?? "" }]);
  }

  return (
    <>
      <article className="prose-blog" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
      {open.map((o) => createPortal(<Evidence q={o.q} />, o.host, o.k))}
    </>
  );
}

function Evidence({ q }: { q: string }) {
  const view = queryToView(new URLSearchParams(q));
  const ok = !!METRIC[view.m] && !!AXIS[view.x] && (!view.s || !!AXIS[view.s]);
  const qs = viewToQuery({ m: view.m, x: view.x, s: view.s, f: view.f });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!ok) return;
    const ac = new AbortController();
    fetch(`/api/pivot?${qs}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setRows(d.rows))
      .catch(() => { if (!ac.signal.aborted) setErr(true); });
    return () => ac.abort();
  }, [qs, ok]);

  return (
    <div className="g-panel my-3 rounded-xl border border-line bg-surface p-4 text-[13px] leading-normal text-ink">
      {!ok ? (
        <p className="text-ink-2">근거 링크의 지표나 항목을 찾을 수 없습니다.</p>
      ) : (
        <>
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <p className="text-[14px] font-medium">
              {AXIS[view.x].label}별 {METRIC[view.m].label}
              {view.s ? <span className="text-ink-2">, {AXIS[view.s].label}로 비교</span> : null}
            </p>
            <a href={`/explore?${q}`} className="shrink-0 text-xs text-accent hover:underline">항목별 분석에서 열기</a>
          </div>
          {err ? (
            <p className="text-ink-2">데이터를 불러오지 못했습니다.</p>
          ) : rows ? (
            <Chart rows={rows} view={view} onPick={() => {}} />
          ) : (
            <div className="space-y-2">
              {[90, 70, 50].map((w) => <div key={w} className="skeleton h-5 rounded" style={{ width: `${w}%` }} />)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
