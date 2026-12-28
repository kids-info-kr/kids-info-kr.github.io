#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🐟 노량진 활어 도매시세 데이터 갱신 스크립트

노도시(nodosi.co.kr/price) — 노량진 도매시장 1층 B5 공개 판매가 페이지에서
`활어·선어` 어종(20종)의 모든 규격 시세를 읽어 사이트의
`assets/data/livefish_prices.js` (window.LIVEFISH_PRICES) 로 저장한다.

출처 (공개 페이지 · 인증키 필요 없음)
  https://nodosi.co.kr/price?all=1            — 활어·선어 20종 목록 + 기준일·갱신시각
  https://nodosi.co.kr/price?all=1&open=<id>  — 어종별 규격 행(구분·원산지·규격·가격·전일 대비)

기본 사용:
  python3 scripts/update_livefish_prices.py

다른 사이트 폴더에도 같은 파일을 써 주려면:
  python3 scripts/update_livefish_prices.py --also-site /workspace/kids-info-kr.github.io

수집 규칙:
  · 페이지 구조(품목·구분·원산지·규격·가격·전일 대비)를 그대로 옮기며 지어내는 값은 없다.
  · 구분은 페이지에 적힌 그대로 둔다(자연산 / 양식 / 탈피필렛 / 냉동 …).
  · 단위는 규격이 'EA' 인 행만 EA, 나머지는 kg(페이지 안내: 가격은 [kg/box/망/미]당 단가).
  · 전일 대비(diff)는 ▲ +, ▼ -, — 0 (원). 뱃지 색(up/down/flat)과 글자가 어긋나면 실패한다.
  · 받아 온 내용이 그대로면(generatedAt 실행 시각만 다른 경우) 파일을 건드리지 않고
    'RESULT: unchanged' 를 출력한다. --force 로 강제 기록.
"""
import argparse
import datetime
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path

BASE_URL = "https://nodosi.co.kr/price"
LIST_URL = BASE_URL + "?all=1"
OPEN_URL = BASE_URL + "?all=1&open=%s"
UA = "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
HEADER = "/* 자동 생성: scripts/update_livefish_prices.py — 노도시(nodosi.co.kr/price) · 노량진 도매시장 1층 B5 공개 판매가 */"
SOURCE = "노도시(노량진 도매시장 1층 B5)"
SOURCE_URL = BASE_URL
OFFICIAL_NAME = "노량진수산시장 공식 경락시세"
OFFICIAL_URL = "https://www.susansijang.co.kr/nsis/mim/info/mim9030"


def site_root_default() -> Path:
    return Path(__file__).resolve().parents[1]


def http_get(url: str, timeout: int = 30) -> str:
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA,
                "Accept": "text/html,application/xhtml+xml",
                "Accept-Language": "ko-KR,ko;q=0.9",
            })
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            last_err = e
            time.sleep(2 * (attempt + 1))
    raise SystemExit("요청 실패: %s (%s)" % (url, last_err))


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", str(s or "")).replace("\xa0", " ").strip()


def parse_page_meta(html: str):
    """기준일(YYYY-MM-DD)과 갱신시각(HH:MM)을 읽는다."""
    basis = ""
    m = re.search(r'<input[^>]*type="date"[^>]*name="date"[^>]*value="(\d{4}-\d{2}-\d{2})"', html)
    if not m:
        m = re.search(r'<input[^>]*name="date"[^>]*value="(\d{4}-\d{2}-\d{2})"', html)
    if m:
        basis = m.group(1)
    tm = ""
    m = re.search(r"(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2})\s*갱신", html)
    if m:
        tm = "%s:%s" % (m.group(4), m.group(5))
        if not basis:
            basis = "%s-%s-%s" % (m.group(1), m.group(2), m.group(3))
        # 갱신 줄의 날짜와 기준일이 다르면(자정 전후 등) 갱신 줄 날짜를 믿는다.
    if not basis:
        raise SystemExit("기준일을 찾지 못했습니다 (노도시 페이지 형식이 바뀌었을 수 있음).")
    return basis, tm


def parse_change(cls: str, text: str) -> int:
    t = clean(text)
    m = re.match(r"^(▲|▼|—|-|–)\s*([\d,]+)$", t)
    if not m:
        raise ValueError("전일 대비 형식 오류: %r" % text)
    mark, amt_s = m.group(1), m.group(2)
    amt = int(amt_s.replace(",", ""))
    if mark == "▲":
        if "up" not in cls:
            raise ValueError("전일 대비 뱃지 불일치: %s %r" % (cls, text))
        return amt
    if mark == "▼":
        if "down" not in cls:
            raise ValueError("전일 대비 뱃지 불일치: %s %r" % (cls, text))
        return -amt
    if amt != 0:
        raise ValueError("전일 대비 0 이 아닌 '—': %r" % text)
    return 0


def parse_price(text: str) -> int:
    s = clean(text).replace(",", "")
    if not re.match(r"^\d+$", s):
        raise ValueError("가격 형식 오류: %r" % text)
    p = int(s)
    if p <= 0:
        raise ValueError("가격이 0 이하: %r" % text)
    return p


def unit_for_spec(spec: str) -> str:
    return "EA" if clean(spec).upper() == "EA" else "kg"


ANCHOR_RE = re.compile(
    r'<a\s+[^>]*?href="https://nodosi\.co\.kr/price\?(?:all=1&amp;)?open=(g\d+)#\1"[^>]*?\bid="\1"[^>]*>[\s\S]*?</a>',
)


def parse_species(html: str):
    """목록 페이지의 어종 대표 행을 읽는다(어종 id·이름·규격 수·대표 규격 행)."""
    out = []
    for m in ANCHOR_RE.finditer(html):
        block = m.group(0)
        gid = m.group(1)
        nm = re.search(r'<span class="nd-h5">([^<]+)</span>', block)
        if not nm:
            continue
        name = clean(nm.group(1))
        cnt = re.search(r"규격\s*(\d+)", block)
        spec_n = int(cnt.group(1)) if cnt else 1
        kind = re.search(r'data-label="구분"[^>]*>([^<]+)</span>', block)
        origin = re.search(r'data-label="원산지"[^>]*>([^<]+)</span>', block)
        spec = re.search(r'data-label="규격"[^>]*>([^<]+)</span>', block)
        price = re.search(r'data-label="가격"[^>]*>([^<]+)</span>', block)
        badge = re.search(r'data-label="전일 대비">\s*<span class="nd-badge\s+(nd-badge--\w+)">\s*([^<]+?)\s*</span>', block)
        if not (kind and origin and spec and price and badge):
            raise SystemExit("어종 대표 행 파싱 실패: %s" % name)
        out.append({
            "id": gid,
            "name": name,
            "specCount": spec_n,
            "rep": {
                "id": gid,
                "name": name,
                "kind": clean(kind.group(1)),
                "origin": clean(origin.group(1)),
                "spec": clean(spec.group(1)),
                "unit": unit_for_spec(spec.group(1)),
                "price": parse_price(price.group(1)),
                "diff": parse_change(badge.group(1), badge.group(2)),
            },
        })
    if not out:
        raise SystemExit("활어·선어 목록을 찾지 못했습니다 (노도시 페이지 형식이 바뀌었을 수 있음).")
    return out


def parse_spec_rows(html: str, species_name: str):
    """어종 상세(open) 페이지의 규격 행들을 읽는다."""
    rows = []
    parts = re.split(r'<div class="nd-tr nd-tr--sub', html)
    for part in parts[1:]:
        block = part.split('<div class="nd-tr', 1)[0]
        nm = re.search(r'<span class="nd-tr__indent nd-sub"[^>]*>([^<]+)</span>', block)
        kind = re.search(r'<span class="nd-sub-sm" data-label="구분">([^<]+)</span>', block)
        origin = re.search(r'<span class="nd-sub-sm" data-label="원산지">([^<]+)</span>', block)
        spec = re.search(r'data-label="규격"[^>]*>([^<]+)</span>', block)
        price = re.search(r'data-label="가격"[^>]*>([^<]+)</span>', block)
        badge = re.search(r'data-label="전일 대비">\s*<span class="nd-badge\s+(nd-badge--\w+)">\s*([^<]+?)\s*</span>', block)
        if not (nm and kind and origin and spec and price and badge):
            continue
        name = clean(nm.group(1))
        if species_name and name != species_name:
            continue
        rows.append({
            "name": name,
            "kind": clean(kind.group(1)),
            "origin": clean(origin.group(1)),
            "spec": clean(spec.group(1)),
            "unit": unit_for_spec(spec.group(1)),
            "price": parse_price(price.group(1)),
            "diff": parse_change(badge.group(1), badge.group(2)),
        })
    return rows


def fetch_all(delay: float, quiet: bool, refresh_log=None):
    list_html = http_get(LIST_URL)
    basis, tm = parse_page_meta(list_html)
    species = parse_species(list_html)
    if not quiet:
        print("목록: 활어·선어 %d종 · 기준일 %s %s 갱신" % (len(species), basis, tm or "(시각 없음)"))
    items = []
    for i, sp in enumerate(species):
        if i > 0 and delay > 0:
            time.sleep(delay)
        url = OPEN_URL % sp["id"]
        try:
            html = http_get(url)
            rows = parse_spec_rows(html, sp["name"])
        except SystemExit:
            rows = []
        if not rows or len(rows) < sp["specCount"]:
            # 상세 행을 못 읽으면 목록의 대표 행만이라도 그대로 싣는다(지어내지 않음).
            if not quiet:
                print("  ! %s: 상세 규격 %d/%d행만 읽음 → %s" % (
                    sp["name"], len(rows), sp["specCount"],
                    "대표 행으로 대체" if not rows else "읽은 행만 사용"))
            if not rows:
                rows = [dict(sp["rep"])]
        for r in rows:
            r.pop("id", None)
            r["id"] = sp["id"]
        items.extend(rows)
        if refresh_log is not None:
            refresh_log.append((sp["name"], len(rows)))
    # 검증 — 빈 값·중복·비정상 가격이 있으면 저장하지 않는다.
    seen = set()
    for it in items:
        for k in ("name", "kind", "origin", "spec", "unit"):
            if not it.get(k):
                raise SystemExit("빈 값이 있습니다: %r" % (it,))
        if not (isinstance(it["price"], int) and it["price"] > 0):
            raise SystemExit("가격이 이상합니다: %r" % (it,))
        if not (isinstance(it["diff"], int) and abs(it["diff"]) < it["price"] * 10):
            raise SystemExit("전일 대비가 이상합니다: %r" % (it,))
        key = (it["name"], it["kind"], it["origin"], it["spec"])
        if key in seen:
            raise SystemExit("같은 규격이 중복되었습니다: %r" % (key,))
        seen.add(key)
    return {
        "updatedAt": basis,
        "updatedTime": tm,
        "speciesCount": len({it["name"] for it in items}),
        "items": items,
    }


def build_js(payload) -> str:
    out = [HEADER, "window.LIVEFISH_PRICES = {"]
    for k in ("updatedAt", "updatedTime", "generatedAt", "source", "sourceUrl",
              "officialName", "officialUrl", "speciesCount"):
        out.append("  %s: %s," % (json.dumps(k), json.dumps(payload[k], ensure_ascii=False)))
    out.append("  items: [")
    for it in payload["items"]:
        out.append("    " + json.dumps(it, ensure_ascii=False, separators=(",", ":")) + ",")
    out.append("  ]")
    out.append("};")
    out.append("")
    return "\n".join(out)


def strip_generated_at(js: str) -> str:
    return re.sub(r'^\s*"generatedAt": .*$', "", js, flags=re.M)


def main():
    ap = argparse.ArgumentParser(description="노량진 활어 도매시세 데이터 갱신 (노도시 nodosi.co.kr/price)")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/livefish_prices.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 결과를 복사할 다른 사이트 폴더 (예: /workspace/kids-info-kr.github.io)")
    ap.add_argument("--delay", type=float, default=0.7, help="어종 상세 요청 사이 간격 초 (기본 0.7)")
    ap.add_argument("--force", action="store_true",
                    help="내용이 그대로여도 파일을 다시 쓴다(기본: 바뀐 게 없으면 건드리지 않음)")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else site_root_default()
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "livefish_prices.js"

    data = fetch_all(args.delay, args.quiet)
    kst = datetime.timezone(datetime.timedelta(hours=9))
    now = datetime.datetime.now(kst)
    payload = {
        "updatedAt": data["updatedAt"],
        "updatedTime": data["updatedTime"],
        "generatedAt": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": SOURCE,
        "sourceUrl": SOURCE_URL,
        "officialName": OFFICIAL_NAME,
        "officialUrl": OFFICIAL_URL,
        "speciesCount": data["speciesCount"],
        "items": data["items"],
    }
    js = build_js(payload)

    if not args.quiet:
        kinds = Counter(it["kind"] for it in payload["items"])
        diffs = Counter("up" if it["diff"] > 0 else ("down" if it["diff"] < 0 else "flat") for it in payload["items"])
        print("어종 %d종 → 규격 %d건 · 기준일 %s %s 갱신" % (
            payload["speciesCount"], len(payload["items"]), payload["updatedAt"], payload["updatedTime"]))
        print("  구분: " + " · ".join("%s %d" % kv for kv in kinds.items()))
        print("  전일 대비: ▲%d ▼%d —%d" % (diffs.get("up", 0), diffs.get("down", 0), diffs.get("flat", 0)))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "livefish_prices.js")
    written = 0
    for t in targets:
        old = t.read_text(encoding="utf-8") if t.is_file() else None
        if old is not None and not args.force and strip_generated_at(old) == strip_generated_at(js):
            if not args.quiet:
                print("변경 없음(건너뜀):", t)
            continue
        t.parent.mkdir(parents=True, exist_ok=True)
        tmp = t.with_suffix(".js.tmp")
        tmp.write_text(js, encoding="utf-8")
        tmp.replace(t)
        written += 1
        if not args.quiet:
            print("저장:", t, "(%d bytes)" % t.stat().st_size)
    if not args.quiet:
        if written:
            print("RESULT: updated (%d files)" % written)
        else:
            print("RESULT: unchanged")


if __name__ == "__main__":
    main()
