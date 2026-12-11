"use client";
import { useState } from "react";

type Img = { media_type: "image/jpeg"; data: string };
const W = 1400, H = 1400, MAX = 20;

// 긴 기획안 이미지는 그대로 보내면 Claude가 축소해 글자가 뭉개진다(한 변 8000px 제한도 있음).
// 폭 1400px로 맞춘 뒤 위에서부터 1400px씩 잘라 JPEG로 보낸다.
async function tiles(file: File): Promise<Img[]> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, W / bmp.width);
  const w = Math.round(bmp.width * scale), total = Math.round(bmp.height * scale);
  const out: Img[] = [];
  for (let y = 0; y < total; y += H) {
    const h = Math.min(H, total - y);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, y / scale, bmp.width, h / scale, 0, 0, w, h);
    out.push({ media_type: "image/jpeg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
  }
  bmp.close();
  return out;
}

export function BlogUpload({ onDone }: { onDone: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [ko, setKo] = useState(true);
  const [en, setEn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const images = (await Promise.all(files.map(tiles))).flat();
      if (images.length > MAX) { setErr(`이미지가 잘린 뒤 ${images.length}장입니다. ${MAX}장 이내로 줄여 주세요.`); return; }
      const channels = [ko && "blog_ko", en && "blog_en"].filter(Boolean);
      const r = await fetch("/api/blog/topics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note, images, channels }) });
      if (!r.ok) { setErr(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `실패 (${r.status})`); return; }
      setFiles([]); setNote(""); onDone();
    } catch { setErr("이미지를 읽지 못했거나 네트워크 오류입니다"); }
    finally { setBusy(false); }
  }

  return (
    <details className="mt-6 rounded-2xl border border-line bg-surface p-5">
      <summary className="cursor-pointer text-[14px] font-semibold">자료나 주제를 직접 올려 주제 만들기</summary>
      <form onSubmit={submit} className="mt-4 grid gap-3 text-[13px]">
        <label className="grid gap-1">
          <span className="text-ink-2">이미지 (기획안, 페이지 시안 등 · 여러 장 가능)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        </label>
        <label className="grid gap-1">
          <span className="text-ink-2">주제·메모 (선택)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={5000}
            placeholder="예: GOS 제품 페이지 기획안이야. 그래프 기반 내부자 위협 탐지를 설명하는 글로 써줘"
            className="rounded-lg border border-line bg-surface p-2" />
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-ink-2">원본</span>
          <label className="flex items-center gap-1"><input type="checkbox" checked={ko} onChange={(e) => setKo(e.target.checked)} /> 국문</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={en} onChange={(e) => setEn(e.target.checked)} /> 영문</label>
          <button disabled={busy || (!ko && !en) || (!files.length && !note.trim())}
            className="ml-auto rounded-lg bg-accent px-4 py-2 font-medium text-white disabled:opacity-50">
            {busy ? "자료 읽는 중… (1~2분)" : "주제 만들기"}
          </button>
        </div>
        {err && <p role="alert" className="text-red-600 dark:text-red-400">{err}</p>}
        <p className="text-ink-2">만든 주제는 아래 목록에 &lsquo;제안됨&rsquo;으로 올라옵니다. 승인하면 고른 원본(국문·영문)을 함께 씁니다.</p>
      </form>
    </details>
  );
}
