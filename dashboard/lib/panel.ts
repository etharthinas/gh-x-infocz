// 매일 측정 패널과 가중치는 DB에 있다 (db/panel.sql: public.panel_member, dash.panel_w).
// 설정 > 측정 질문에서 질문을 넣고 빼고 고치면, 다음 수집(03:00 KST)부터 반영된다.
// 뽑힌 질문은 층 가중치(층 전체 질문 수 ÷ 그날 층에 든 질문 수)로 1,601개 전체를 대표하고, 직접 등록한 질문은 가중치 1이다.
// 날짜마다 그날 패널의 가중치를 쓰므로 패널이 바뀌어도 추이가 이어진다. 10월 기준(baseline-2026-10)은 지금 패널의 가중치를 받는다.

// SQL 가중치 표 name(query_id, batch, w): with 절에 넣고 (query_id, batch)로 붙인다
export const panelWeights = (name: string) => `${name}(query_id, batch, w) as (select query_id, batch, w from dash.panel_w)`;
export const PW = panelWeights("pw");
// 지금 패널의 질문 (10월 기준선을 같은 질문으로 낼 때)
export const PANEL_IDS = `query_id in (select query_id from dash.panel_w where batch = 'baseline-2026-10')`;
