"use client";
import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { LinkBreak, LinkSimple, ListBullets, ListNumbers, Table, TextB, TextHOne, TextHTwo } from "@phosphor-icons/react";
import { docExtensions } from "@/lib/blog/doc-schema";
import { docToMd, mdToDoc, type PMNode } from "@/lib/blog/doc-md";

// 작성 가이드·팩트 시트를 문서 모양 그대로 고치는 편집기. 저장되는 것은 마크다운이고,
// 고치지 않은 부분은 원래 마크다운 글자 그대로 돌아간다(lib/blog/doc-md.ts). GuideEditor가 필요할 때만 불러온다
export default function DocEditor({ markdown, onSave, onDone }: { markdown: string; onSave: (md: string) => Promise<void>; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const closed = useRef(false); // Esc 뒤에 따라오는 blur는 저장하지 않는다
  const [state, setState] = useState<"" | "saving" | string>("");
  const editor = useEditor({
    extensions: docExtensions,
    content: mdToDoc(markdown),
    immediatelyRender: false,
    autofocus: "start",
    editorProps: { attributes: { class: "prose-blog doc-edit", "aria-label": "문서 편집" } },
    onUpdate: () => setState((s) => (s && s !== "saving" ? "" : s)),
  });

  const toMd = (ed: Editor) => docToMd(ed.getJSON() as PMNode, { norm: (n) => ed.schema.nodeFromJSON(n).toJSON() as PMNode, original: markdown });

  async function commit() {
    if (!editor || busy.current || closed.current) return;
    const md = toMd(editor);
    if (md.trim() === markdown.trim()) return onDone();
    if (!md.trim()) { setState("비어 있으면 저장하지 않아요"); return; }
    busy.current = true; setState("saving");
    try { await onSave(md); closed.current = true; onDone(); } catch (e) { setState(e instanceof Error ? e.message : "저장하지 못했어요"); }
    busy.current = false;
  }
  const commitRef = useRef(commit);
  useEffect(() => { commitRef.current = commit; });

  return (
    <div
      ref={box}
      className="my-6"
      onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node | null)) commitRef.current(); }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); commitRef.current(); }
        if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); closed.current = true; onDone(); }
      }}
    >
      {editor ? <Toolbar editor={editor} state={state} /> : <div className="h-12" />}
      <EditorContent editor={editor} className="border-b border-line pb-2" />
    </div>
  );
}

const tool = "grid size-8 place-items-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink";
const on = "grid size-8 place-items-center rounded-md bg-surface-2 text-ink";
const text = "rounded-md px-2 py-1 text-[13px] text-ink-2 hover:bg-surface-2 hover:text-ink";
// 누를 때 편집기 포커스를 뺏지 않는다(뺏기면 blur로 저장된다)
const keep = (e: React.MouseEvent) => e.preventDefault();

function Toolbar({ editor, state }: { editor: Editor; state: string }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      h2: ed.isActive("heading", { level: 2 }),
      h3: ed.isActive("heading", { level: 3 }),
      bold: ed.isActive("bold"),
      ul: ed.isActive("bulletList"),
      ol: ed.isActive("orderedList"),
      link: ed.isActive("link"),
      href: (ed.getAttributes("link").href as string | undefined) ?? "",
      table: ed.isActive("table"),
    }),
  });
  const [url, setUrl] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (url !== null) input.current?.focus(); }, [url !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = () => editor.chain().focus();
  function applyLink() {
    const href = url?.trim() ?? "";
    setUrl(null);
    if (!href) return void c().run();
    if (editor.state.selection.empty && !editor.isActive("link")) c().insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run();
    else c().extendMarkRange("link").setLink({ href }).run();
  }

  return (
    <div className="sticky top-0 z-[2] -mx-2 mb-4 flex min-h-12 flex-wrap items-center gap-0.5 border-b border-line bg-canvas px-2 py-2">
      {url === null ? (
        <>
          <button type="button" title="소제목" aria-pressed={s.h2} onMouseDown={keep} onClick={() => c().toggleHeading({ level: 2 }).run()} className={s.h2 ? on : tool}><TextHOne size={17} /></button>
          <button type="button" title="작은 소제목" aria-pressed={s.h3} onMouseDown={keep} onClick={() => c().toggleHeading({ level: 3 }).run()} className={s.h3 ? on : tool}><TextHTwo size={17} /></button>
          <span className="mx-1 h-4 w-px bg-line" />
          <button type="button" title="굵게 (⌘B)" aria-pressed={s.bold} onMouseDown={keep} onClick={() => c().toggleBold().run()} className={s.bold ? on : tool}><TextB size={17} /></button>
          <button type="button" title="링크" aria-pressed={s.link} onMouseDown={keep} onClick={() => setUrl(s.href)} className={s.link ? on : tool}><LinkSimple size={17} /></button>
          <span className="mx-1 h-4 w-px bg-line" />
          <button type="button" title="목록" aria-pressed={s.ul} onMouseDown={keep} onClick={() => c().toggleBulletList().run()} className={s.ul ? on : tool}><ListBullets size={17} /></button>
          <button type="button" title="번호 목록" aria-pressed={s.ol} onMouseDown={keep} onClick={() => c().toggleOrderedList().run()} className={s.ol ? on : tool}><ListNumbers size={17} /></button>
          {s.table ? (
            <>
              <span className="mx-1 h-4 w-px bg-line" />
              <button type="button" onMouseDown={keep} onClick={() => c().addRowAfter().run()} className={text}>행 추가</button>
              <button type="button" onMouseDown={keep} onClick={() => c().addColumnAfter().run()} className={text}>열 추가</button>
              <button type="button" onMouseDown={keep} onClick={() => c().deleteRow().run()} className={text}>행 빼기</button>
              <button type="button" onMouseDown={keep} onClick={() => c().deleteColumn().run()} className={text}>열 빼기</button>
            </>
          ) : (
            <button type="button" title="표" onMouseDown={keep} onClick={() => c().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()} className={tool}><Table size={17} /></button>
          )}
        </>
      ) : (
        <>
          <input
            ref={input}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); applyLink(); }
              if (e.key === "Escape") { e.preventDefault(); setUrl(null); c().run(); }
            }}
            placeholder="링크 주소"
            aria-label="링크 주소"
            className="h-8 min-w-0 flex-1 rounded-md bg-surface-2 px-3 text-[14px] text-ink outline-none placeholder:text-ink-3"
          />
          {s.link && (
            <button type="button" title="링크 빼기" onMouseDown={keep} onClick={() => { setUrl(null); c().extendMarkRange("link").unsetLink().run(); }} className={tool}><LinkBreak size={17} /></button>
          )}
        </>
      )}
      <span className={`ml-auto pl-3 text-[12px] ${state && state !== "saving" ? "text-red-600 dark:text-red-400" : "text-ink-3"}`}>
        {state === "saving" ? "저장 중" : state || "밖을 누르면 저장, Esc로 취소"}
      </span>
    </div>
  );
}
