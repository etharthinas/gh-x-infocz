import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";

// 작성 가이드·팩트 시트 편집기의 문서 구조. 마크다운으로 되돌릴 수 있는 것만 둔다(밑줄 없음).
// 편집기(components/DocEditor.tsx)와 왕복 테스트(doc-md.test.ts)가 같은 목록을 쓴다
export const docExtensions = [
  StarterKit.configure({
    underline: false,
    trailingNode: false,
    link: { openOnClick: false, autolink: false, linkOnPaste: true, HTMLAttributes: { target: null, rel: null } },
  }),
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
];
