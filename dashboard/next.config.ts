import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // 블로그 프롬프트가 런타임에 읽는 가이드·팩트 시트를 함수 번들에 넣는다
  outputFileTracingIncludes: { "/api/blog/**": ["./lib/blog/*.md"], "/blog/guide": ["./lib/blog/*.md"], "/blog/facts": ["./lib/blog/*.md"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
