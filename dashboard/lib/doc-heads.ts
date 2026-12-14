export type DocHead = { id: string; text: string; depth: 2 | 3 };

// 마크다운의 ##·### 소제목 (목차용). 서버에서 읽어 넘긴다: 화면에서 DOM을 지켜보면 스트리밍 본문을 놓친다
export function docHeads(md: string): DocHead[] {
  let fence = false;
  const out: DocHead[] = [];
  for (const line of md.split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence;
    const m = !fence && line.match(/^(##|###)\s+(.+?)\s*#*\s*$/);
    if (m) out.push({ id: String(out.length), depth: m[1].length as 2 | 3,
      text: m[2].replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").trim() });
  }
  return out;
}

