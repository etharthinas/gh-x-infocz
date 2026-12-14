"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

const btn = "rounded-lg px-3 py-1.5 text-[13px] ring-1 ring-line disabled:opacity-40";

export function GuideEditor({ kind = "guide", body, note, at, children }: { kind?: "guide" | "facts"; body: string; note: string | null; at: string | null; children: ReactNode }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(body);
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/blog/guide", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, body_md: text, note: memo }) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "저장 실패");
      setEditing(false); setMemo(""); router.refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : "저장 실패"); }
    setBusy(false);
  }

  if (editing) return (
    <div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
        className="h-[70vh] w-full rounded-lg bg-transparent p-3 font-mono text-[13px] leading-relaxed ring-1 ring-line" />
      <input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={200} placeholder="변경 메모 (선택)"
        className="mt-3 w-full rounded-lg bg-transparent px-3 py-2 text-[14px] ring-1 ring-line" />
      {err && <p role="alert" className="mt-2 text-red-600 dark:text-red-400">{err}</p>}
      <div className="mt-3 flex gap-2">
        <button disabled={busy || !text.trim()} onClick={save} className={btn}>저장</button>
        <button disabled={busy} onClick={() => { setEditing(false); setText(body); setErr(""); }} className={btn}>취소</button>
      </div>
    </div>
  );

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3 text-[13px] text-ink-2">
        <span>{at ? `마지막 수정 ${new Date(at).toLocaleString("ko-KR")}${note ? ` · ${note}` : ""}` : `기본 ${kind === "facts" ? "팩트 시트" : "가이드"} (아직 수정 이력 없음)`}</span>
        <button onClick={() => { setText(body); setEditing(true); }} className={btn}>수정</button>
      </div>
      {children}
    </div>
  );
}
