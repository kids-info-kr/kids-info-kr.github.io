#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🐟 오늘의 수산·장보기 시세 데이터 갱신 스크립트

공공데이터포털 15156063 — 한국농수산식품유통공사_최근일자 도,소매가격정보 조회 (KAMIS)
  https://apis.data.go.kr/B552845/recent/price
결과를 사이트의 `assets/data/market_prices.js` (window.MARKET_PRICES) 로 저장한다.

기본 사용:
  python3 scripts/update_market_prices.py

다른 사이트 폴더에도 같은 파일을 써 주려면:
  python3 scripts/update_market_prices.py --also-site /workspace/kids-info-kr.github.io

서비스 키(serviceKey)는 아래 순서로 찾고 **값은 절대 출력·저장하지 않는다**:
  1. --key 인자
  2. 환경변수 DATA_GO_KR_KEY
  3. --key-file 파일 (KEY = "..." 파이썬 파일 또는 키 한 줄짜리 텍스트 파일)
  4. 워크스페이스의 기존 수집 스크립트 (public-data-work/*.py 의 KEY = "...")
  5. 사이트 폴더의 .data_go_kr_key 텍스트 파일

수집 규칙:
  · 소매(se_cd 01) + 도매(중도매, se_cd 02) 모두 받는다.
  · 부류(ctgry_nm)를 사이트 칩 5종으로 묶는다:
      수산물 · 축산물 · 과일 · 채소 · 곡물·특용(식량작물 + 특용작물)
    단, KAMIS가 채소류(200)로 넣는 딸기·수박·멜론·참외는 소비자 기준으로 🍎 과일로 옮긴다(NAME_CAT_OVERRIDE).
    토마토·방울토마토·오이·파프리카 같은 과채류는 채소로 둔다.
  · 최신 조사일(exmn_ymd 최댓값) 기준 최근 `--window-days`(기본 90)일 안에 조사된 행만 싣는다.
    (1997~2022년에 멈춘 옛 조사 행을 '오늘 가격'으로 보여 주지 않기 위해서다.)
  · 90일 밖이어도 **같은 해에 마지막 조사된 '지난 시즌' 품목**(예: 12월의 9월 복숭아·체리·참외,
    4월 햇양파·7월 봄배추·봄무)은 `season: true` 로 함께 싣는다. 화면에서는
    '지난 시즌 · M/D 조사' 배지로 오늘 가격과 구분해 보여 준다. 작년 이전에 멈춘 단종·구버전 품목은 계속 뺀다.
  · KAMIS 축산물(500)은 남아 있는 최근 조사가 2017~2022년 구데이터뿐이라 0행이 된다.
    화면의 🥩 축산물 칩은 축산물품질평가원 자료(livestock_prices.js, update_livestock_prices.py)와 연결돼 있다.
  · 비교값(1일 전·1주일 전·1개월 전·1년 전)은 같은 단위 가격(*_prc)을 쓴다.
"""
import argparse
import datetime
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE_URL = "https://apis.data.go.kr/B552845/recent/price"
ROWS_PER_PAGE = 1000
UA = "KidsInfo-mkmarket/1.0 (+https://kids-info-kr.github.io/)"
HEADER = "/* 자동 생성: scripts/update_market_prices.py — 공공데이터포털 15156063 (한국농수산식품유통공사 최근일자 도,소매가격정보) */"

# ctgry_cd → (그룹 id, 칩 라벨, 이모지).  식량작물(100) + 특용작물(300)은 '곡물·특용' 하나로 묶는다.
CATEGORY_GROUPS = [
    ("fish", "수산물", "🐟", {"600"}),
    ("meat", "축산물", "🥩", {"500"}),
    ("fruit", "과일", "🍎", {"400"}),
    ("veg", "채소", "🥬", {"200"}),
    ("grain", "곡물·특용", "🌾", {"100", "300"}),
]
CAT_BY_CD = {}
for _cid, _label, _emoji, _codes in CATEGORY_GROUPS:
    for _c in _codes:
        CAT_BY_CD[_c] = _cid

# KAMIS 원본 부류(채소류 200)와 소비자 감각이 다른 품목만 🍎 과일로 옮긴다(2026-12-29).
# 딸기·수박·멜론·참외 → 과일 / 토마토·방울토마토·오이·호박·파프리카 등은 채소 유지
NAME_CAT_OVERRIDE = {"딸기": "fruit", "수박": "fruit", "멜론": "fruit", "참외": "fruit"}

SE_MAP = {"01": "retail", "02": "wholesale"}


def site_root_default() -> Path:
    return Path(__file__).resolve().parents[1]


def workspace_root(site: Path) -> Path:
    # /workspace/parenting-info-site → /workspace
    return site.parent


def parse_key_from_text(text: str):
    m = re.search(r'^\s*KEY\s*=\s*["\']([^"\']+)["\']', text, re.M)
    if m:
        return m.group(1).strip()
    for line in text.splitlines():
        s = line.strip()
        if s and not s.startswith("#") and "=" not in s:
            return s
    return None


def load_key(key_arg, key_file, site: Path):
    if key_arg:
        return key_arg.strip()
    env = os.environ.get("DATA_GO_KR_KEY") or os.environ.get("DATA_GO_KR_SERVICE_KEY")
    if env:
        return env.strip()
    candidates = []
    if key_file:
        candidates.append(Path(key_file))
    ws = workspace_root(site)
    candidates += [
        site / ".data_go_kr_key",
        ws / "public-data-work" / "tourapi" / "fetch_festival_details.py",
        ws / "public-data-work" / "nmc_hours" / "fetch_nmc.py",
        Path.home() / ".config" / "data_go_kr_key",
    ]
    for c in candidates:
        try:
            if c.is_file():
                k = parse_key_from_text(c.read_text(encoding="utf-8"))
                if k:
                    return k
        except Exception:
            continue
    raise SystemExit(
        "data.go.kr 서비스 키를 찾지 못했습니다. DATA_GO_KR_KEY 환경변수나 --key-file 로 지정해 주세요.")


def call_api(key: str):
    """전체 행을 페이지네이션으로 받아 온다. 키가 섞인 오류 문구는 지운다."""
    items = []
    page = 1
    total = None
    while True:
        q = {
            "serviceKey": key,
            "pageNo": str(page),
            "numOfRows": str(ROWS_PER_PAGE),
            "returnType": "JSON",
        }
        url = BASE_URL + "?" + urllib.parse.urlencode(q, safe="")
        body = None
        last_err = None
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
                with urllib.request.urlopen(req, timeout=60) as r:
                    body = r.read().decode("utf-8", "replace")
                break
            except Exception as e:  # noqa: BLE001
                last_err = e
                time.sleep(2 * (attempt + 1))
        if body is None:
            raise SystemExit("API 호출 실패: %s" % str(last_err).replace(key, "<KEY>"))
        try:
            data = json.loads(body)
        except Exception:
            raise SystemExit("JSON 이 아닌 응답: %s" % body[:300].replace(key, "<KEY>"))
        resp = data.get("response") or {}
        header = resp.get("header") or {}
        code = str(header.get("resultCode", ""))
        msg = str(header.get("resultMsg", "")).replace(key, "<KEY>")
        if code not in ("0", "00"):
            raise SystemExit("API 오류 resultCode=%s resultMsg=%s" % (code, msg))
        b = resp.get("body") or {}
        if total is None:
            total = int(b.get("totalCount") or 0)
        its = (b.get("items") or {}).get("item") or []
        if isinstance(its, dict):
            its = [its]
        items.extend(its)
        if not its or len(items) >= total:
            break
        page += 1
        if page > 50:
            break
    return items, total or len(items)


def num(v):
    if v is None:
        return None
    s = str(v).strip()
    if s in ("", "-", "null", "None"):
        return None
    try:
        f = float(s)
    except ValueError:
        return None
    if f <= 0:
        return None
    return int(round(f))


def ymd_iso(s: str) -> str:
    s = str(s or "").strip()
    if len(s) == 8 and s.isdigit():
        return "%s-%s-%s" % (s[:4], s[4:6], s[6:])
    return s


def transform(rows, window_days: int):
    parsed = []
    for r in rows:
        ymd = str(r.get("exmn_ymd") or "").strip()
        if len(ymd) != 8 or not ymd.isdigit():
            continue
        nm = str(r.get("item_nm") or "").strip()
        cat = NAME_CAT_OVERRIDE.get(nm) or CAT_BY_CD.get(str(r.get("ctgry_cd") or "").strip())
        se = SE_MAP.get(str(r.get("se_cd") or "").strip())
        price = num(r.get("exmn_dd_prc"))
        if not cat or not se or price is None:
            continue
        parsed.append((r, ymd, cat, se, price))
    if not parsed:
        raise SystemExit("유효한 가격 행이 없습니다.")
    latest_ymd = max(p[1] for p in parsed)
    ld = datetime.date(int(latest_ymd[:4]), int(latest_ymd[4:6]), int(latest_ymd[6:]))
    cutoff = (ld - datetime.timedelta(days=window_days)).strftime("%Y%m%d")
    latest_year = latest_ymd[:4]

    items = []
    season_rows = 0
    for r, ymd, cat, se, price in parsed:
        is_season = False
        if ymd < cutoff:
            # 90일 밖: 같은 해에 마지막 조사된 '지난 시즌' 품목만 season 으로 살린다.
            # 작년 이전에 멈춘 단종·구버전 품목(1997~2025 등)은 뺀다.
            if ymd[:4] != latest_year:
                continue
            is_season = True
        unit = str(r.get("unit") or "").strip()
        us = str(r.get("unit_sz") or "").strip()
        try:
            unit_size = int(us) if us.isdigit() else us
        except ValueError:
            unit_size = us
        it = {
            "se": se,
            "cat": cat,
            "ctgry": str(r.get("ctgry_nm") or "").strip(),
            "name": str(r.get("item_nm") or "").strip(),
            "variety": str(r.get("vrty_nm") or "").strip(),
            "grade": str(r.get("grd_nm") or "").strip(),
            "unit": unit,
            "unitSize": unit_size,
            "price": price,
            "kgPrice": num(r.get("exmn_dd_cnvs_prc")),
            "d1": num(r.get("dd1_bfr_prc")),
            "w1": num(r.get("ww1_bfr_prc")),
            "m1": num(r.get("mm1_bfr_prc")),
            "y1": num(r.get("yy1_bfr_prc")),
            "date": ymd_iso(ymd),
        }
        if is_season:
            it["season"] = True
            season_rows += 1
        items.append(it)
    items.sort(key=lambda x: (x["se"], x["cat"], x["name"], x["variety"], x["grade"]))
    return items, latest_ymd, ld, cutoff, len(parsed), season_rows


def build_js(payload) -> str:
    out = [HEADER, "window.MARKET_PRICES = {"]
    for k in ("updatedAt", "generatedAt", "source", "sourceUrl", "windowDays", "totalRows", "keptRows", "seasonRows", "categories"):
        out.append("  %s: %s," % (json.dumps(k), json.dumps(payload[k], ensure_ascii=False)))
    out.append("  items: [")
    for it in payload["items"]:
        out.append("    " + json.dumps(it, ensure_ascii=False, separators=(",", ":")) + ",")
    out.append("  ]")
    out.append("};")
    out.append("")
    return "\n".join(out)


def strip_generated_at(js: str) -> str:
    """실행 시각(generatedAt) 줄을 빼고 나머지를 비교하기 위한 정규화."""
    return re.sub(r'^\s*"generatedAt": .*$', '', js, flags=re.M)


def main():
    ap = argparse.ArgumentParser(description="오늘의 수산·장보기 시세 데이터 갱신 (공공데이터포털 15156063)")
    ap.add_argument("--key", help="data.go.kr 서비스 키 (환경변수 DATA_GO_KR_KEY 권장)")
    ap.add_argument("--key-file", help="키가 들어 있는 파일 경로")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/market_prices.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 결과를 복사할 다른 사이트 폴더 (예: /workspace/kids-info-kr.github.io)")
    ap.add_argument("--window-days", type=int, default=90,
                    help="최신 조사일 기준 이 일수 안에 조사된 행만 포함 (기본 90)")
    ap.add_argument("--force", action="store_true",
                    help="조사일·품목 내용이 그대로여도 파일을 다시 쓴다(기본: 바뀐 게 없으면 건드리지 않음)")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else site_root_default()
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "market_prices.js"

    key = load_key(args.key, args.key_file, site)
    rows, total = call_api(key)
    items, latest_ymd, ld, cutoff, valid_rows, season_rows = transform(rows, args.window_days)

    kst = datetime.timezone(datetime.timedelta(hours=9))
    now = datetime.datetime.now(kst)
    payload = {
        "updatedAt": ymd_iso(latest_ymd),
        "generatedAt": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": "한국농수산식품유통공사 KAMIS (공공데이터포털 15156063)",
        "sourceUrl": "https://www.data.go.kr/data/15156063/openapi.do",
        "windowDays": args.window_days,
        "totalRows": total,
        "keptRows": len(items),
        "seasonRows": season_rows,
        "categories": [{"id": cid, "label": label, "emoji": emoji} for cid, label, emoji, _ in CATEGORY_GROUPS],
        "items": items,
    }
    js = build_js(payload)

    if not args.quiet:
        from collections import Counter
        print("조사일 최신: %s / 기준(%d일 전부터): %s" % (payload["updatedAt"], args.window_days, ymd_iso(cutoff)))
        print("API 전체 %d행 → 유효 %d행 → 수록 %d행 (최근 %d일 + 지난 시즌 %d행)" % (total, valid_rows, len(items), args.window_days, season_rows))
        for se in ("retail", "wholesale"):
            c = Counter(x["cat"] for x in items if x["se"] == se)
            print("  %-9s %3d  " % (se, sum(c.values())) + " · ".join("%s %d" % (cid, c.get(cid, 0)) for cid, _, _, _ in CATEGORY_GROUPS))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "market_prices.js")
    written = 0
    for t in targets:
        old = t.read_text(encoding="utf-8") if t.is_file() else None
        # generatedAt(실행 시각)만 다른 경우는 '변경 없음'으로 보고 파일을 건드리지 않는다.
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
