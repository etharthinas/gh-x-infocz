// blog.infocz.ai(인블로그) 설정. 인블로그에 실제로 있는 카테고리(태그)와 작성자 id (2026-12-17 기준).
// 카테고리 후보는 여기 있는 이름에서만 고른다. 바뀌면 이 파일만 고친다
export const INBLOG_TAGS: Record<string, string> = {
  Insight: "33076",
  News: "33078",
  Culture: "33569",
  FDE: "35929",
};

export const INBLOG_AUTHORS: Record<string, string> = {
  "인포시즈(INFOCZ)": "998c7a9d-bbee-428c-96c7-cb88ab5533f0",
  "유혜진 | Brand Manager": "ddaaddea-0055-4c4e-b906-e271a69f1b1d",
  "오솔 | Brand Lead": "e4566d7c-aead-4fcc-99b8-271dd11b2ad4",
  dhlim: "edac81b3-4545-4f02-857e-acd23cc4b120",
};
export const INBLOG_DEFAULT_AUTHOR = "인포시즈(INFOCZ)";

export const INBLOG_API = "https://inblog.ai/api/v1";
export const INBLOG_SITE = "https://blog.infocz.ai";
