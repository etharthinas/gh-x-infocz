// 직접 올리기 요청 본문 검증. 이미지는 브라우저에서 잘라 JPEG base64로 보낸다 (Vercel 본문 4.5MB 한도).
const TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const ORIGINALS = ["blog_ko", "blog_en"] as const;
export const MAX_IMAGES = 20;
const MAX_BASE64 = 4_000_000;

type Img = { media_type: (typeof TYPES)[number]; data: string };
export type Upload = { note: string; images: Img[]; channels: (typeof ORIGINALS)[number][] };

export function parseUpload(b: unknown): Upload | { error: string } {
  if (!b || typeof b !== "object") return { error: "bad body" };
  const { note = "", images = [], channels } = b as Record<string, unknown>;
  if (typeof note !== "string" || note.length > 5000) return { error: "메모는 5,000자 이내" };
  if (!Array.isArray(images) || images.length > MAX_IMAGES) return { error: `이미지는 ${MAX_IMAGES}장 이내` };
  let size = 0;
  for (const im of images) {
    const ok = im && typeof im === "object" && TYPES.includes(im.media_type) && typeof im.data === "string" && /^[A-Za-z0-9+/]+=*$/.test(im.data);
    if (!ok) return { error: "이미지 형식 오류 (jpeg/png/webp base64)" };
    size += im.data.length;
  }
  if (size > MAX_BASE64) return { error: "이미지가 너무 큽니다 (합계 약 3MB 이내)" };
  if (!note.trim() && images.length === 0) return { error: "이미지나 주제 메모 중 하나는 필요합니다" };
  if (!Array.isArray(channels) || channels.length === 0 || !channels.every((c) => ORIGINALS.includes(c)))
    return { error: "국문·영문 중 하나 이상 고르세요" };
  return { note, images: images as Img[], channels: [...new Set(channels)] as Upload["channels"] };
}
