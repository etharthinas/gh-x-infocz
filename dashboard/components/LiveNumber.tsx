import type { ReactNode } from "react";

/**
 * 데이터에서 그때그때 세거나 계산하는 숫자 (GH admin의 LiveNumber와 같다: apps/frontend/src/components/ui/live-number.tsx).
 * 고정된 글자와 구분되게 옅은 점선 밑줄만 준다. 정해진 문구 안의 숫자(예: '150개 질문', '최근 7일')에는 쓰지 않는다.
 * <data> 요소라 주변 span 규칙에 걸리지 않는다. children이 있으면 그 글자(이미 서식을 입힌 값)를 그대로 감싼다.
 */
export function LiveNumber({ value, unit = "", title = "지금 데이터 기준", children }: { value?: number; unit?: string; title?: string; children?: ReactNode }) {
  return (
    <data className="live-number" title={title}>
      {children ?? `${(value ?? 0).toLocaleString("ko-KR")}${unit}`}
    </data>
  );
}
