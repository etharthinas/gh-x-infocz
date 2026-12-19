"use client";
import { useEffect, useRef, useState } from "react";

// 큰 숫자가 처음 나타날 때 0에서 올라간다 ("2.5%", "1,050개", "2.1번째"처럼 앞뒤 글자와 소수 자릿수는 그대로).
// 숫자가 바뀌면 이전 값에서 이어 간다. 움직임 줄이기 설정이면 바로 보인다.
const NUM = /^([^\d-]*)(-?[\d,]*\.?\d+)([^]*)$/;

export function CountUp({ text, ms = 700 }: { text: string; ms?: number }) {
  const hit = NUM.exec(text);
  const m = hit && !/\d/.test(hit[3]) ? hit : null; // 숫자가 하나일 때만 ("12/19 04:23" 같은 날짜는 그대로)
  const target = m ? Number(m[2].replace(/,/g, "")) : NaN;
  const [shown, setShown] = useState<number | null>(null);
  const from = useRef(0);
  useEffect(() => {
    if (!m || Number.isNaN(target) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms), e = 1 - (1 - k) ** 3;
      setShown(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else { from.current = target; setShown(null); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = target; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  if (!m || shown == null) return <>{text}</>;
  const dec = (m[2].split(".")[1] ?? "").length, comma = m[2].includes(",");
  const v = comma ? shown.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : shown.toFixed(dec);
  return <>{m[1]}{v}{m[3]}</>;
}
