"use client";
import { useEffect, useState } from "react";

// 업체·출처 로고. 도메인의 파비콘을 바로 받는다. 업체 이름 → 도메인 표는 화면마다 한 번만 받는다(/api/logos).
// 예전에는 로고마다 함수를 불러 한 화면에 수십 번 콜드 스타트가 났다 (2026-12-19, 요청의 87%).
const HOST = /^[a-z0-9.-]+\.[a-z]{2,}$/i;
type Domains = Record<string, string>;
let map: Promise<Domains> | null = null;
const loadMap = (): Promise<Domains> =>
  (map ??= fetch("/api/logos")
    .then((r): Promise<Domains> => (r.ok ? r.json() : Promise.resolve({})))
    .catch((): Domains => { map = null; return {}; }));

const favicon = (d: string) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(d)}&sz=64`;
function initial(text: string) {
  const ch = ([...text.trim()][0] ?? "?").replace(/[<&>"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#e5e7eb"/><text x="16" y="21.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" font-weight="600" fill="#4b5563">${ch}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
const srcFor = (domain: string | undefined, label: string) => (domain && HOST.test(domain) ? favicon(domain) : initial(label));

export function Logo({ name, domain, size = 16, className = "" }: { name?: string; domain?: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string | null>(name ? null : srcFor(domain, domain ?? "?"));
  useEffect(() => {
    if (!name) return;
    let live = true;
    loadMap().then((m) => live && setSrc(srcFor(m[name], name)));
    return () => { live = false; };
  }, [name]);
  const box = `shrink-0 bg-surface-2 object-contain ${className}`;
  // 어두운 화면에서 검은 파비콘이 묻히지 않게 로고 칸은 흰 바탕
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" width={size} height={size} loading="lazy" className={`${box} dark:bg-white`} /> : <span aria-hidden className={`inline-block ${box}`} style={{ width: size, height: size }} />;
}
