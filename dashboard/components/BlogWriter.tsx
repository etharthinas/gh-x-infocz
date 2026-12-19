"use client";
import { ArrowLeft, Check as CheckIcon, LinkSimple, ListBullets, Quotes, Table, TextB, TextHOne, TextHTwo, TextItalic, Warning, X } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Check } from "@/lib/blog/check";
import { splitFrontmatter } from "@/lib/blog/check";
import type { Post } from "@/lib/blog/links";
import { renderMd } from "@/lib/blog/md";
import type { Suggestion } from "@/lib/blog/posts";
import { CHANNEL_LABEL, type Channel } from "@/lib/blog/types";

type Draft = { id: number; topic_id: number; channel: Channel; version: number; status: string; body_md: string | null; manual: boolean; published_url: string | null; title: string };
type Save = "saved" | "dirty" | "saving" | "error";

// 마크다운 원문 ↔ 편집 칸: frontmatter는 건드리지 않고 보관, 첫 H1은 제목 칸, 나머지는 본문 칸
function split(md: string) {
  const { meta, body } = splitFrontmatter(md);
  const m = body.match(/^#\s+(.*)\r?\n?/);
  return { meta, title: m ? m[1] : "", text: (m ? body.slice(m[0].length) : body).replace(/^\s*\n/, "") };
}
const join = (meta: string | null, title: string, text: string) => `${meta != null ? `---\n${meta}\n---\n` : ""}# ${title.trim()}\n\n${text.trim()}\n`;

// 블로그 글쓰기 화면: 전체 화면, 왼쪽은 마크다운, 오른쪽은 발행될 모습. 입력이 멈추면 저장한다
export function BlogWriter({ id: first }: { id: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [meta, setMeta] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [save, setSave] = useState<Save>("saved");
  const [panel, setPanel] = useState<"links" | "checks" | "publish" | null>(null);
  const [linkQ, setLinkQ] = useState("");
  // 우클릭 링크 추천: 선택 범위(a~b)와 메뉴 위치. items가 null이면 찾는 중, 문자열이면 오류
  const [menu, setMenu] = useState<{ x: number; y: number; a: number; b: number; items: Suggestion[] | string | null } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pubUrl, setPubUrl] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const idRef = useRef(first);
  const latest = useRef({ meta, title, text });
  useLayoutEffect(() => { latest.current = { meta, title, text }; }, [meta, title, text]);
  const inflight = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    (async () => {
      const r = await fetch(`/api/blog/drafts/${first}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.draft) { setErr(j?.error ?? "초안을 불러오지 못했습니다"); return; }
      const p = split(j.draft.body_md ?? "");
      setDraft(j.draft); setPosts(j.posts); setChecks(j.checks);
      setMeta(p.meta); setTitle(p.title); setText(p.text);
    })();
  }, [first]);

  // 저장: 직접 고친 버전이면 그 자리에, 아니면 서버가 새 버전을 만들고 그 id로 이어 간다
  const flush = useCallback(async (): Promise<boolean> => {
    if (inflight.current) await inflight.current;
    const { meta: m, title: t, text: x } = latest.current;
    const body_md = join(m, t, x);
    const run = (async () => {
      setSave("saving");
      try {
        const r = await fetch(`/api/blog/drafts/${idRef.current}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "edit", body_md }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { setErr(j.error ?? "저장하지 못했습니다"); setSave("error"); return false; }
        if (String(j.draft_id) !== idRef.current) {
          idRef.current = String(j.draft_id);
          window.history.replaceState(null, "", `/blog/write/${idRef.current}`);
          setDraft((d) => d && { ...d, id: j.draft_id, manual: true, published_url: null });
        }
        setChecks(j.checks ?? []);
        setErr(null);
        // 저장하는 사이에 더 고쳤으면 dirty로 남긴다
        setSave(join(latest.current.meta, latest.current.title, latest.current.text) === body_md ? "saved" : "dirty");
        return true;
      } catch { setErr("네트워크 오류"); setSave("error"); return false; }
    })();
    inflight.current = run;
    const ok = await run;
    inflight.current = null;
    return ok;
  }, []);

  useEffect(() => {
    if (save !== "dirty") return;
    const h = setTimeout(flush, 1200);
    return () => clearTimeout(h);
  }, [save, title, text, flush]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (save === "dirty" || save === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [save]);

  // 본문 칸은 내용만큼 늘어난다
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text, draft]);

  const edit = (t: string) => { setText(t); setSave("dirty"); };
  // 선택 영역을 감싸거나 줄 앞에 붙인다
  function wrap(before: string, after = before, placeholder = "") {
    const el = area.current!;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = text.slice(a, b) || placeholder;
    edit(text.slice(0, a) + before + sel + after + text.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + before.length, a + before.length + sel.length); });
  }
  function prefix(p: string) {
    const el = area.current!;
    const a = el.selectionStart;
    const start = text.lastIndexOf("\n", a - 1) + 1;
    const line = text.slice(start).match(/^(#{1,6} |> |- )?/)![0];
    edit(text.slice(0, start) + (line === p ? "" : p) + text.slice(start + line.length));
    requestAnimationFrame(() => { el.focus(); });
  }
  function insert(s: string) {
    const el = area.current!;
    const a = el.selectionStart, b = el.selectionEnd;
    edit(text.slice(0, a) + s + text.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + s.length, a + s.length); });
  }
  function linkPost(p: Post) {
    const el = area.current!;
    const sel = text.slice(el.selectionStart, el.selectionEnd);
    insert(`[${sel || p.title}](${p.url})`);
    setPanel(null); setLinkQ("");
  }

  // 본문에서 글자를 선택하고 우클릭: 선택한 문장과 그 문단으로 링크할 글을 찾는다(벡터 검색). 선택이 없으면 브라우저 기본 메뉴
  async function suggest(e: React.MouseEvent<HTMLTextAreaElement>) {
    const { selectionStart: a, selectionEnd: b } = e.currentTarget;
    if (a === b) return;
    e.preventDefault();
    const s = text.lastIndexOf("\n\n", a), t = text.indexOf("\n\n", b);
    const para = text.slice(s < 0 ? 0 : s + 2, t < 0 ? text.length : t);
    const m = { x: e.clientX, y: e.clientY, a, b };
    setMenu({ ...m, items: null });
    const r = await fetch(`/api/blog/drafts/${idRef.current}/suggest`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ q: `${text.slice(a, b)}\n\n${para}` }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    const items: Suggestion[] | string = r?.ok && Array.isArray(j) ? j : j?.error ?? "추천을 불러오지 못했습니다";
    setMenu((cur) => (cur?.a === a && cur.b === b && cur.x === m.x ? { ...m, items } : cur));
  }
  function pickSuggestion(url: string) {
    const el = area.current!;
    el.setSelectionRange(menu!.a, menu!.b);
    insert(`[${text.slice(menu!.a, menu!.b)}](${url})`);
    setMenu(null);
  }
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!(e.target instanceof Node && menuRef.current?.contains(e.target))) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" || !menuRef.current?.contains(e.target as Node)) setMenu(null); };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); window.removeEventListener("scroll", close, true); };
  }, [menu]);

  async function leave() {
    if (save !== "saved" && !(await flush())) return;
    router.push(draft ? `/blog/${draft.topic_id}` : "/blog");
  }
  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (save !== "saved" && !(await flush())) return;
    const r = await fetch(`/api/blog/drafts/${idRef.current}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "publish", url: pubUrl }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "발행 기록 실패"); return; }
    router.push(`/blog/${draft!.topic_id}`);
  }

  const failed = checks.filter((c) => !c.ok);
  const shown = posts.filter((p) => !linkQ.trim() || (p.title + " " + (p.summary ?? "")).toLowerCase().includes(linkQ.trim().toLowerCase()));
  const tool = "grid size-8 place-items-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink";

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-canvas">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4 md:px-6">
        <button onClick={leave} className="inline-flex items-center gap-1.5 text-[14px] text-ink-2 hover:text-ink"><ArrowLeft size={16} />나가기</button>
        {draft && <span className="hidden text-[13px] text-ink-3 sm:inline">{CHANNEL_LABEL[draft.channel]} v{draft.version}{draft.manual ? ", 직접 수정" : ""}</span>}
        <span className={`text-[13px] ${save === "error" ? "text-red-600 dark:text-red-400" : "text-ink-3"}`}>
          {save === "saving" ? "저장 중" : save === "dirty" ? "" : save === "error" ? "저장 안 됨" : draft ? "저장됨" : ""}
        </span>
        <div className="relative ml-auto flex items-center gap-2">
          <button onClick={() => setPanel(panel === "checks" ? null : "checks")} className={`inline-flex items-center gap-1.5 text-[13px] ${failed.length ? "text-amber-700 dark:text-amber-400" : "text-ink-2"} hover:text-ink`}>
            {failed.length ? <Warning size={15} /> : <CheckIcon size={15} />}점검{failed.length ? ` ${failed.length}개` : ""}
          </button>
          <button onClick={() => setPanel(panel === "publish" ? null : "publish")} disabled={!draft} className="btn btn-primary btn-sm">발행</button>
          {panel === "checks" && (
            <div className="absolute right-0 top-10 z-10 w-[360px] rounded-xl border border-line bg-canvas p-4 text-[13px] shadow-lg">
              <ul className="space-y-1.5">
                {checks.map((c) => <li key={c.key} className={c.ok ? "text-ink-2" : "text-red-600 dark:text-red-400"}>{c.ok ? "✓" : "✕"} {c.label} {c.detail && <span className="text-ink-3">{c.detail}</span>}</li>)}
              </ul>
            </div>
          )}
          {panel === "publish" && (
            <form onSubmit={publish} className="absolute right-0 top-10 z-10 w-[380px] rounded-xl border border-line bg-canvas p-4 text-[13px] shadow-lg">
              <label htmlFor="pub" className="font-medium text-ink">올린 글 주소</label>
              <div className="mt-2 flex gap-2">
                <input id="pub" autoFocus value={pubUrl} onChange={(e) => setPubUrl(e.target.value)} placeholder="https://blog.infocz.ai/…" className="field min-w-0 flex-1" />
                <button disabled={!pubUrl.trim()} className="btn btn-primary">발행</button>
              </div>
            </form>
          )}
        </div>
      </header>
      {err && <p role="alert" className="border-b border-line px-6 py-2 text-[13px] text-red-600 dark:text-red-400">{err}</p>}

      {!draft ? (
        <div className="mx-auto mt-16 w-full max-w-[720px] space-y-4 px-6">{!err && [0, 1, 2].map((i) => <div key={i} className="skeleton h-8 rounded" />)}</div>
      ) : (
        <div className="grid min-h-0 flex-1 lg:grid-cols-2">
          <div className="min-h-0 overflow-y-auto lg:border-r lg:border-line">
            <div className="mx-auto max-w-[720px] px-6 pb-40 pt-10">
              <textarea value={title} onChange={(e) => { setTitle(e.target.value.replace(/\n/g, "")); setSave("dirty"); }} onBlur={() => save === "dirty" && flush()}
                rows={1} placeholder="제목" aria-label="제목"
                className="w-full resize-none bg-transparent text-[32px] font-bold leading-tight tracking-[-0.02em] text-ink outline-none placeholder:text-ink-3 [field-sizing:content]" />
              <div className="sticky top-0 z-[1] -mx-2 mt-4 flex flex-wrap items-center gap-0.5 bg-canvas py-2">
                <button title="소제목" onClick={() => prefix("## ")} className={tool}><TextHOne size={17} /></button>
                <button title="작은 소제목" onClick={() => prefix("### ")} className={tool}><TextHTwo size={17} /></button>
                <span className="mx-1 h-4 w-px bg-line" />
                <button title="굵게" onClick={() => wrap("**", "**", "굵은 글씨")} className={tool}><TextB size={17} /></button>
                <button title="기울임" onClick={() => wrap("_", "_", "기울인 글씨")} className={tool}><TextItalic size={17} /></button>
                <button title="인용" onClick={() => prefix("> ")} className={tool}><Quotes size={17} /></button>
                <button title="목록" onClick={() => prefix("- ")} className={tool}><ListBullets size={17} /></button>
                <button title="표" onClick={() => insert("\n| 항목 | 내용 |\n| --- | --- |\n|  |  |\n")} className={tool}><Table size={17} /></button>
                <button title="링크" onClick={() => wrap("[", "](https://)", "링크 글자")} className={tool}><LinkSimple size={17} /></button>
                <span className="mx-1 h-4 w-px bg-line" />
                <div className="relative">
                  <button onClick={() => setPanel(panel === "links" ? null : "links")} className={`rounded-md px-2 py-1 text-[13px] ${panel === "links" ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>블로그 글 링크 {posts.length}</button>
                  {panel === "links" && (
                    <div className="absolute left-0 top-9 z-10 w-[420px] rounded-xl border border-line bg-canvas p-3 shadow-lg">
                      <div className="flex items-center gap-2">
                        <input autoFocus value={linkQ} onChange={(e) => setLinkQ(e.target.value)} placeholder="글 제목으로 찾기" className="field flex-1" />
                        <button onClick={() => setPanel(null)} aria-label="닫기" className="text-ink-3 hover:text-ink"><X size={16} /></button>
                      </div>
                      <ul className="mt-2 max-h-[320px] overflow-y-auto">
                        {shown.map((p) => (
                          <li key={p.url}>
                            <button onClick={() => linkPost(p)} className="block w-full rounded-md px-2 py-2 text-left hover:bg-surface-2">
                              <span className="block truncate text-[14px] text-ink">{p.title}</span>
                              <span className="block truncate text-[12px] text-ink-3">{p.source === "ours" ? "우리가 쓴 글" : p.category ?? "blog.infocz.ai"}{p.summary ? `, ${p.summary}` : ""}</span>
                            </button>
                          </li>
                        ))}
                        {!shown.length && <li className="px-2 py-3 text-[13px] text-ink-3">맞는 글이 없습니다</li>}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
              <textarea ref={area} value={text} onChange={(e) => edit(e.target.value)} onBlur={() => save === "dirty" && flush()} onContextMenu={suggest}
                placeholder="본문을 마크다운으로 쓰세요" aria-label="본문"
                className="mt-2 block w-full resize-none overflow-hidden bg-transparent text-[16px] leading-[1.8] text-ink outline-none placeholder:text-ink-3" />
            </div>
          </div>
          <div className="hidden min-h-0 overflow-y-auto bg-surface-2/40 lg:block">
            <div className="blog-root mx-auto max-w-[720px] px-8 pb-40 pt-10">
              <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(join(null, title, text)) }} />
            </div>
          </div>
        </div>
      )}
      {menu && (
        <div ref={menuRef} role="menu" aria-label="링크 추천" style={{ left: Math.min(menu.x, window.innerWidth - 436), top: Math.min(menu.y, window.innerHeight - 360) }}
          className="fixed z-20 w-[420px] rounded-xl border border-line bg-canvas p-2 shadow-lg">
          <p className="px-2 pb-1 pt-1 text-[12px] text-ink-3">“{text.slice(menu.a, menu.b).slice(0, 40)}”에 링크할 글</p>
          {menu.items === null ? (
            <div className="space-y-2 p-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-10 rounded" />)}</div>
          ) : typeof menu.items === "string" ? (
            <p role="alert" className="px-2 py-3 text-[13px] text-red-600 dark:text-red-400">{menu.items}</p>
          ) : !menu.items.length ? (
            <p className="px-2 py-3 text-[13px] text-ink-3">비슷한 글이 없습니다</p>
          ) : (
            <ul className="max-h-[320px] overflow-y-auto">
              {menu.items.map((s) => (
                <li key={s.url}>
                  <button role="menuitem" onClick={() => pickSuggestion(s.url)} className="block w-full rounded-md px-2 py-2 text-left hover:bg-surface-2">
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{s.title}</span>
                      {text.includes(s.url) && <span className="shrink-0 text-[11px] text-ink-3">이미 링크함</span>}
                      <span className="shrink-0 text-[11px] tabular-nums text-ink-3" title="선택한 문장과 가장 가까운 문단의 유사도">{s.score.toFixed(2)}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[12px] text-ink-3">{s.chunk.replace(/^#+ /gm, "")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
