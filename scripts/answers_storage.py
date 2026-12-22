"""베이스라인 답변 본문을 Supabase Storage로 옮긴다 (DB 무료 한도 500MB, 2026-12-23).

  python scripts/answers_storage.py dump DIR     DB → DIR/<id//100>.json.gz ({id: 본문}), 행마다 md5 대조
  python scripts/answers_storage.py upload DIR   DIR → 비공개 버킷 answers. 이미 있는 파일은 덮어쓰지 않는다
  python scripts/answers_storage.py verify DIR   버킷에서 다시 받아 DIR과 바이트 비교
  python scripts/answers_storage.py clear DIR    DIR의 본문과 md5가 같은 행만 response_text = '' 로 비운다

''는 '본문이 Storage에 있음'이라는 뜻이다. null(답변 없음)과 달라서 dash.response_fact의 집계는 그대로다.
매일 측정(panel-*) 본문은 DB에 둔다. 키: .env의 SUPABASE_SECRET_KEY. 용량 회수는 clear 뒤 vacuum full responses.
"""
import gzip
import hashlib
import json
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

from dotenv import dotenv_values

from db import ROOT, connect

BUCKET = "answers"
STEP = 2000
WHERE = "batch not like 'panel-%%' and response_text <> ''"


def md5(text: str) -> str:
    return hashlib.md5(text.encode()).hexdigest()


def read(path: Path) -> dict[int, str]:
    return {int(k): v for k, v in json.loads(gzip.decompress(path.read_bytes())).items()}


def dump(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    conn = connect(autocommit=True)
    (top,) = conn.execute("select max(id) from responses").fetchone()
    n = 0
    for start in range(0, top + 1, STEP):
        shards: dict[int, dict[int, str]] = {}
        for i, text, digest in conn.execute(
                f"select id, response_text, md5(response_text) from responses where id >= %s and id < %s and {WHERE}",
                (start, start + STEP)):
            if md5(text) != digest:
                raise SystemExit(f"md5 불일치: {i}")
            shards.setdefault(i // 100, {})[i] = text
            n += 1
        for k, rows in shards.items():
            data = json.dumps(rows, ensure_ascii=False).encode()
            (out / f"{k}.json.gz").write_bytes(gzip.compress(data, 9, mtime=0))
    print(f"답변 {n}개, 파일 {len(list(out.glob('*.json.gz')))}개")


def api(method: str, path: str, body: bytes | None = None, ctype: str = "application/json") -> bytes:
    env = dotenv_values(ROOT / ".env")
    key = env["SUPABASE_SECRET_KEY"]
    ref = urlparse(env["connection_string"]).hostname.split(".")[1]
    req = urllib.request.Request(f"https://{ref}.supabase.co/storage/v1/{path}", data=body, method=method, headers={
        "apikey": key, "Authorization": f"Bearer {key}", "Content-Type": ctype})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def each(src: Path, fn) -> None:
    files = sorted(src.glob("*.json.gz"))
    with ThreadPoolExecutor(4) as ex:
        bad = [name for name, ok in zip([f.name for f in files], ex.map(fn, files)) if not ok]
    print(f"파일 {len(files)}개, 실패 {len(bad)}개 {bad[:5]}")
    if bad:
        raise SystemExit(1)


def upload(src: Path) -> None:
    if BUCKET not in [b["name"] for b in json.loads(api("GET", "bucket"))]:
        api("POST", "bucket", json.dumps({"id": BUCKET, "name": BUCKET, "public": False}).encode())

    def put(f: Path) -> bool:
        try:
            api("POST", f"object/{BUCKET}/{f.name}", f.read_bytes(), "application/gzip")
        except urllib.error.HTTPError:  # 이미 있으면 내용이 같을 때만 통과
            return same(f)
        return True
    each(src, put)


def same(f: Path) -> bool:
    try:
        return api("GET", f"object/authenticated/{BUCKET}/{f.name}") == f.read_bytes()
    except urllib.error.HTTPError:
        return False


def clear(src: Path) -> None:
    each(src, same)  # 버킷에 온전히 있을 때만 비운다
    conn = connect(autocommit=True)
    files, n = sorted(src.glob("*.json.gz")), 0
    for k in range(0, len(files), 20):
        rows = {i: md5(t) for f in files[k:k + 20] for i, t in read(f).items()}
        n += conn.execute(
            f"""update responses r set response_text = '' from unnest(%s::bigint[], %s::text[]) x(id, digest)
                where r.id = x.id and md5(r.response_text) = x.digest and {WHERE}""",
            (list(rows), list(rows.values()))).rowcount
    print(f"비운 답변 {n}개")


if __name__ == "__main__":
    {"dump": dump, "upload": upload, "verify": lambda d: each(d, same), "clear": clear}[sys.argv[1]](Path(sys.argv[2]))
