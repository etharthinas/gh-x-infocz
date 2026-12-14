"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

// 마크다운을 ## 소제목 단위로 나눈다 (코드 블록 안 ## 는 제외). 화면의 h2 순서와 같다
function sections(md: string) {
  const lines = md.split("\n");
  const starts: number[] = [];
  let fence = false;
  lines.forEach((l, i) => {
    if (/^\s*```/.test(l)) fence = !fence;
    if (!fence && /^##\s/.test(l)) starts.push(i);
  });
  const range = (i: number) => [starts[i], starts[i + 1] ?? lines.length] as const;
  return {
    count: starts.length,
    get: (i: number) => { const [s, e] = range(i); return lines.slice(s, e).join("\n").trimEnd(); },
    put: (i: number, text: string) => {
      const [s, e] = range(i);
      const parts: string[] = [];
      if (s > 0) parts.push(lines.slice(0, s).join("\n"));
      parts.push(text.trimEnd() + (e < lines.length ? "\n" : ""));
      if (e < lines.length) parts.push(lines.slice(e).join("\n"));
      return parts.join("\n");
    },
  };
}

type Open = { i: number; host: HTMLElement; hidden: HTMLElement[] };

// 작성 가이드·팩트 시트. 소제목에 올리면 "수정"이 보이고, 누르면 그 자리에서 그 부분만 고친다.
// 저장 버튼은 없다: 밖을 누르거나 ⌘S로 저장, Esc로 취소. 저장할 때마다 새 버전이 쌓인다
export function GuideEditor({ kind = "guide", body, note, at, children }: { kind?: "guide" | "facts"; body: string; note: string | null; at: string | null; children: ReactNode }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [whole, setWhole] = useState(false);
  const doc = sections(body);

  // 본문이 바뀔 때마다 h2에 수정 버튼을 붙인다. 소제목 수가 마크다운과 다르면 붙이지 않는다(전체 수정만)
  useEffect(() => {
    const hs = [...(box.current?.querySelectorAll<HTMLElement>("h2") ?? [])];
    if (hs.length !== sections(body).count) return;
    hs.forEach((h, i) => {
      if (h.querySelector(".g-edit")) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "g-edit"; b.dataset.i = String(i); b.textContent = "수정";
      h.append(b);
    });
  }, [body]);

  // 닫으면 숨긴 본문을 되돌리고 편집 칸을 뗀다
  useEffect(() => {
    if (!open) return;
    return () => { open.host.remove(); open.hidden.forEach((n) => { n.style.display = ""; }); };
  }, [open]);

  function onClick(e: React.MouseEvent) {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button.g-edit");
    if (!b || open) return;
    const h = b.closest("h2") as HTMLElement;
    const hidden: HTMLElement[] = [h];
    for (let n = h.nextElementSibling as HTMLElement | null; n && n.tagName !== "H2"; n = n.nextElementSibling as HTMLElement | null) hidden.push(n);
    const host = document.createElement("div");
    h.before(host);
    hidden.forEach((n) => { n.style.display = "none"; });
    setOpen({ i: Number(b.dataset.i), host, hidden });
  }

  async function save(text: string, memo: string) {
    const r = await fetch("/api/blog/guide", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, body_md: text, note: memo }) });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "저장하지 못했어요");
    router.refresh();
  }

  const head = (i: number) => doc.get(i).split("\n")[0].replace(/^##\s+/, "").trim();

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3 text-[13px] text-ink-2">
        <span>{at ? `마지막 수정 ${new Date(at).toLocaleString("ko-KR")}${note ? `, ${note}` : ""}` : "아직 고친 적 없음"}</span>
        {!whole && <button onClick={() => { setOpen(null); setWhole(true); }} className="btn-text">전체 수정</button>}
      </div>
      {whole ? (
        <Editor text={body} tall onDone={() => setWhole(false)} onSave={(t) => save(t, "전체 수정")} />
      ) : (
        <div ref={box} onClick={onClick}>{children}</div>
      )}
      {open && createPortal(
        <Editor key={open.i} text={doc.get(open.i)} onDone={() => setOpen(null)} onSave={(t) => save(doc.put(open.i, t), `${head(open.i)} 수정`)} />,
        open.host,
      )}
    </div>
  );
}

function Editor({ text, tall, onSave, onDone }: { text: string; tall?: boolean; onSave: (t: string) => Promise<void>; onDone: () => void }) {
  const [v, setV] = useState(text);
  const [state, setState] = useState<"" | "saving" | string>("");
  const ta = useRef<HTMLTextAreaElement>(null);
  const busy = useRef(false);
  const closed = useRef(false); // Esc 뒤에 따라오는 blur는 저장하지 않는다

  // 내용만큼 늘어난다 (전체 수정은 화면 높이 안에서 스크롤)
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    if (!tall) { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; }
  }, [v, tall]);
  useEffect(() => { ta.current?.focus(); }, []);

  async function commit() {
    if (busy.current || closed.current) return;
    if (v.trim() === text.trim()) return onDone();
    if (!v.trim()) { setState("비어 있으면 저장하지 않아요"); return; }
    busy.current = true; setState("saving");
    try { await onSave(v); onDone(); } catch (e) { setState(e instanceof Error ? e.message : "저장하지 못했어요"); }
    busy.current = false;
  }

  return (
    <div className="my-4">
      <textarea ref={ta} value={v} spellCheck={false}
        onChange={(e) => { setV(e.target.value); if (state && state !== "saving") setState(""); }}
        onBlur={commit}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); commit(); }
          if (e.key === "Escape") { e.preventDefault(); closed.current = true; onDone(); }
        }}
        className={`w-full resize-none rounded-lg bg-surface-2 p-3 font-mono text-[13px] leading-relaxed outline-none focus:ring-1 focus:ring-ink-3 ${tall ? "h-[70vh] resize-y" : "overflow-hidden"}`} />
      <p className={`mt-1.5 text-[12px] ${state && state !== "saving" ? "text-red-600 dark:text-red-400" : "text-ink-3"}`}>
        {state === "saving" ? "저장 중" : state || "밖을 누르거나 ⌘S로 저장, Esc로 취소"}
      </p>
    </div>
  );
}
