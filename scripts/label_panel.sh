#!/usr/bin/env bash
# 매일 측정(panel) 답변의 감정·입장·업체 라벨링. 크롤링(03:00 KST, 약 1시간 20분)이 끝난 뒤 돈다.
# 이미 라벨된 답변은 건너뛰므로 여러 번 돌려도 된다. 오늘과 어제 회차를 함께 본다 (늦게 끝난 날 보충).
# cron (Oracle VM, 시계가 KST): 30 6 * * * 와 30 12 * * *
cd "$(dirname "$0")/.." || exit 1
for d in "$(TZ=Asia/Seoul date -d yesterday +%F)" "$(TZ=Asia/Seoul date +%F)"; do
    echo "== $(date -u +%FT%TZ) panel-$d"
    .venv/bin/python -u -m analysis label-responses --batch "panel-$d"
done
