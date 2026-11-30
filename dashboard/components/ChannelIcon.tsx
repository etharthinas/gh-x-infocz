// 매체 로고: 네이버(초록 N), LinkedIn(파란 in). 블로그 원본은 표시하지 않는다
export function ChannelIcon({ channel, size = 14 }: { channel: string; size?: number }) {
  if (channel === "naver")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label="네이버" role="img" className="inline-block shrink-0 align-[-2px]">
        <rect width="16" height="16" rx="3" fill="#03C75A" />
        <path d="M9.6 4.2v4.1L6.6 4.2H4.2v7.6h2.2V7.7l3 4.1h2.4V4.2z" fill="#fff" />
      </svg>
    );
  if (channel === "linkedin")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label="LinkedIn" role="img" className="inline-block shrink-0 align-[-2px]">
        <rect width="16" height="16" rx="3" fill="#0A66C2" />
        <path d="M4.1 6.3h1.8v5.9H4.1zM5 3.5a1 1 0 1 1 0 2.1 1 1 0 0 1 0-2.1zM7 6.3h1.7v.8c.3-.5.9-1 1.9-1 1.9 0 2.2 1.2 2.2 2.8v3.3H11V9.3c0-.7 0-1.6-1-1.6s-1.1.8-1.1 1.6v2.9H7z" fill="#fff" />
      </svg>
    );
  return null;
}
