import Link from "next/link";
import { domainHref, entityHref, logoSrc } from "@/lib/links";

// 업체·출처 이름은 어디서든 이 링크로 쓴다: 로고(글자 크기) + 이름 → 개별 페이지
export function EntityLink({ name, self, className = "" }: { name: string; self?: boolean; className?: string }) {
  return (
    <Link href={entityHref(name)} title={name} className={`inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle hover:underline ${self ? "font-semibold text-accent dark:text-link" : "text-ink"} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoSrc({ name })} alt="" width={16} height={16} loading="lazy" className="size-4 shrink-0 rounded-[4px] bg-surface-2 object-contain" />
      <span className="truncate">{name}</span>
    </Link>
  );
}

export function DomainLink({ domain, className = "" }: { domain: string; className?: string }) {
  return (
    <Link href={domainHref(domain)} title={domain} className={`inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle text-ink hover:underline ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoSrc({ domain })} alt="" width={16} height={16} loading="lazy" className="size-4 shrink-0 rounded-[4px] bg-surface-2 object-contain" />
      <span className="truncate">{domain}</span>
    </Link>
  );
}
