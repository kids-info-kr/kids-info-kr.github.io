#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🥩 축산물 시세 데이터 갱신 스크립트

공공데이터포털 · 축산물품질평가원 오픈 API 2종을 호출해
사이트의 `assets/data/livestock_prices.js` (window.LIVESTOCK_PRICES) 로 저장한다.

  1) 15057912 축산물품질평가원_축산물경락가격정보
     http://data.ekape.or.kr/openapi-data/service/user/grade/auct/beefGrade       — 쇠고기 부분육 경락가격(한우, 부위·등급별)
     http://data.ekape.or.kr/openapi-data/service/user/grade/auct/pigJejuGrade     — 제주 돼지도체 등급별 경락가격
  2) 15073985 축산물품질평가원_가금산물 일일거래가격정보
     http://data.ekape.or.kr/openapi-data/service/user/grade/poultry/nativechichen — 토종닭
     http://data.ekape.or.kr/openapi-data/service/user/grade/poultry/chickenSanji  — 육계(산지)
     http://data.ekape.or.kr/openapi-data/service/user/grade/poultry/chickenDomae  — 육계(도매)
     http://data.ekape.or.kr/openapi-data/service/user/grade/poultry/egg           — 계란(산지·도매)
     http://data.ekape.or.kr/openapi-data/service/user/grade/poultry/duck          — 오리(산지 type=1, 도체 type=2)

기본 사용:
  python3 scripts/update_livestock_prices.py
  python3 scripts/update_livestock_prices.py --also-site /workspace/kids-info-kr.github.io

수집 규칙:
  · 소(한우) 부분육·제주 돼지도체는 응답에 날짜가 없으므로, 오늘(KST)부터 최대 --lookback(기본 10)일 전까지
    하루씩 거꾸로 조회해 값이 있는 가장 최근 거래일(최신)과 그 전 거래일(전일 대비)을 찾는다.
  · 가금산물은 최근 14일을 한 번에 받아 발표일(modYmd)별 최신·전일 값을 고른다.
  · 값은 응답에 있는 숫자 그대로만 쓰며 지어내지 않는다. 0·빈 값은 '없음'으로 둔다.
  · 서비스 키는 아래 순서로 찾고 **값은 절대 출력·저장하지 않는다**:
      1) --key   2) 환경변수 DATA_GO_KR_KEY / DATA_GO_KR_SERVICE_KEY   3) --key-file
      4) 워크스페이스의 기존 수집 스크립트(public-data-work/*.py 의 KEY = "...")
      5) 사이트 폴더의 .data_go_kr_key
  · 받아 온 내용이 그대로면(generatedAt 실행 시각만 다른 경우) 파일을 건드리지 않고
    'RESULT: unchanged' 를 출력한다. --force 로 강제 기록.
"""
import argparse
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

API_BASE = "http://data.ekape.or.kr/openapi-data/service/user/grade"
UA = "KidsInfo-livestock/1.0 (+https://kids-info-kr.github.io/)"
HEADER = "/* 자동 생성: scripts/update_livestock_prices.py — 축산물품질평가원 (공공데이터포털 15057912 축산물경락가격정보 · 15073985 가금산물 일일거래가격정보) */"
SOURCE = "축산물품질평가원 (공공데이터포털 15057912·15073985)"
SOURCE_URLS = [
    {"name": "축산물경락가격정보 (15057912)", "url": "https://www.data.go.kr/data/15057912/openapi.do"},
    {"name": "가금산물 일일거래가격정보 (15073985)", "url": "https://www.data.go.kr/data/15073985/openapi.do"},
]

GROUPS = [
    {"id": "beef", "label": "소(한우)", "emoji": "🐂"},
    {"id": "pork", "label": "돼지(제주)", "emoji": "🐖"},
    {"id": "chicken", "label": "닭(육계·토종닭)", "emoji": "🐓"},
    {"id": "egg", "label": "계란", "emoji": "🥚"},
    {"id": "duck", "label": "오리", "emoji": "🦆"},
]
BEEF_GRADES = [("hanAvg_0", "1++"), ("hanAvg_1", "1+"), ("hanAvg_2", "1등급"), ("hanAvg_3", "2등급")]
PORK_GRADES = [
    ("1", "1+등급"), ("2", "1등급"), ("3", "2등급"),
    ("E", "등외"), ("ST", "E제외"), ("T", "평균"),
]
EGG_GRADES = [("special", "특란(XL)"), ("medium", "중란(M)"), ("small", "소란(S)"), ("verybig", "왕란(2XL)")]
KST = datetime.timezone(datetime.timedelta(hours=9))


def site_root_default() -> Path:
    return Path(__file__).resolve().parents[1]


def workspace_root(site: Path) -> Path:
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
    ws = workspace_root(site)
    candidates = []
    if key_file:
        candidates.append(Path(key_file))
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
    raise SystemExit("data.go.kr 서비스 키를 찾지 못했습니다. DATA_GO_KR_KEY 환경변수나 --key-file 로 지정해 주세요.")


def http_xml(path: str, params: dict, key: str, timeout: int = 40):
    q = {k: v for k, v in params.items() if v is not None}
    q["serviceKey"] = key
    url = API_BASE + path + "?" + urllib.parse.urlencode(q)
    last_err = None
    body = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/xml"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body = r.read().decode("utf-8", "replace")
            break
        except Exception as e:  # noqa: BLE001
            last_err = e
            time.sleep(2 * (attempt + 1))
    if body is None:
        raise SystemExit("API 호출 실패(%s): %s" % (path, str(last_err).replace(key, "<KEY>")))
    try:
        root = ET.fromstring(body)
    except Exception:
        raise SystemExit("XML 이 아닌 응답(%s): %s" % (path, body[:200].replace(key, "<KEY>")))
    info = {}
    items = []
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag in ("resultCode", "resultMsg", "totalCount"):
            info[tag] = (el.text or "").strip()
        if tag == "item":
            items.append({c.tag.split("}")[-1]: (c.text or "").strip() for c in el})
    code = info.get("resultCode", "")
    if code not in ("00", "0"):
        raise SystemExit("API 오류(%s): resultCode=%s resultMsg=%s" % (
            path, code, info.get("resultMsg", "").replace(key, "<KEY>")))
    return items, info


def http_xml_all(path: str, params: dict, key: str, rows: int = 100):
    """totalCount 만큼 페이지를 넘겨 전체 item 을 받는다."""
    out = []
    page = 1
    while True:
        items, info = http_xml(path, {**params, "pageNo": str(page), "numOfRows": str(rows)}, key)
        out.extend(items)
        total = int(info.get("totalCount") or 0)
        if not items or len(out) >= total or page >= 20:
            break
        page += 1
    return out


def num(v):
    """응답 값을 정수로(빈 값·0 이하는 None)."""
    if v is None:
        return None
    s = str(v).strip().replace(",", "")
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


def won_text(n: int) -> str:
    return format(int(n), ",")


# ── 소(한우) 부분육 · 제주 돼지도체 (일별 조회 → 최신·전일 거래일) ──
def beef_day(key, ymd):
    items, _ = http_xml("/auct/beefGrade", {"startYmd": ymd, "endYmd": ymd}, key)
    rows = {}
    for it in items:
        nm = (it.get("cutmeatName") or "").strip()
        if not nm:
            continue
        if num(it.get("hanBoxCnt")) or num(it.get("hanAvgT")):
            rows[nm] = it
    return rows if rows else None


def pig_day(key, ymd):
    items, _ = http_xml("/auct/pigJejuGrade", {"startYmd": ymd, "endYmd": ymd}, key)
    rows = {}
    for it in items:
        gc = (it.get("gradeCode") or "").strip()
        if not gc:
            continue
        if num(it.get("totCnt")) or num(it.get("totPrice")):
            rows[gc] = it
    return rows if rows else None


def scan_latest_days(fetch_day, key, today: datetime.date, lookback: int, quiet: bool, label: str, delay: float):
    """오늘부터 거꾸로 하루씩 조회해 값이 있는 최근 2거래일(최신, 전일)을 찾는다."""
    found = []
    d = today
    for i in range(lookback + 1):
        ymd = d.strftime("%Y%m%d")
        if i > 0 and delay > 0:
            time.sleep(delay)
        rows = fetch_day(key, ymd)
        if rows:
            found.append((ymd, rows))
            if not quiet:
                print("  %s %s 거래일 확인" % (label, ymd_iso(ymd)))
            if len(found) >= 2:
                break
        d = d - datetime.timedelta(days=1)
    if not found:
        return None, None
    latest = found[0]
    prev = found[1] if len(found) > 1 else (None, None)
    return latest, prev


def build_beef_items(latest, prev):
    if not latest or not latest[0]:
        return []
    ymd, rows = latest
    _, prows = prev
    prows = prows or {}
    date = ymd_iso(ymd)
    out = []
    order = []
    for it in rows.values():
        nm = (it.get("cutmeatName") or "").strip()
        if nm and nm not in order:
            order.append(nm)
    for nm in order:
        it = rows[nm]
        price = num(it.get("hanAvgT"))
        if not price:
            continue
        grades = []
        for k, lbl in BEEF_GRADES:
            v = num(it.get(k))
            if v:
                grades.append("%s %s" % (lbl, won_text(v)))
        p_it = prows.get(nm) or {}
        prev_price = num(p_it.get("hanAvgT"))
        diff = (price - prev_price) if prev_price else None
        is_total = (nm == "소계")
        out.append({
            "g": "beef",
            "name": "한우 전체 평균" if is_total else ("한우 " + nm),
            "detail": "전체 부위·등급 소계" if is_total else "전 등급 평균",
            "unit": "kg",
            "price": price,
            "prev": prev_price,
            "diff": diff,
            "date": date,
            "sub": " · ".join(grades),
        })
    return out


def build_pork_items(latest, prev):
    if not latest or not latest[0]:
        return []
    ymd, rows = latest
    _, prows = prev
    prows = prows or {}
    date = ymd_iso(ymd)
    out = []
    for gc, lbl in PORK_GRADES:
        it = rows.get(gc)
        if not it:
            continue
        price = num(it.get("publicTotPrice"))
        if not price:
            continue
        p_it = prows.get(gc) or {}
        prev_price = num(p_it.get("publicTotPrice"))
        diff = (price - prev_price) if prev_price else None
        subs = []
        black = num(it.get("blackTotPrice"))
        if black:
            subs.append("흑돼지 %s" % won_text(black))
        cnt = num(it.get("totCnt"))
        if cnt:
            subs.append("%s두" % won_text(cnt))
        out.append({
            "g": "pork",
            "name": "제주 돼지 " + lbl,
            "detail": "일반돼지",
            "unit": "kg",
            "price": price,
            "prev": prev_price,
            "diff": diff,
            "date": date,
            "sub": " · ".join(subs),
        })
    return out


# ── 가금산물 일일거래 (기간 조회 → 발표일별 최신·전일) ──
def group_by_date(items, date_key="modYmd"):
    by = {}
    for it in items:
        d = (it.get(date_key) or "").strip()
        if not d:
            continue
        by.setdefault(d, []).append(it)
    dates = sorted(by.keys(), reverse=True)
    return by, dates


def latest_two(by, dates):
    latest = dates[0] if dates else None
    prev = dates[1] if len(dates) > 1 else None
    return (by.get(latest, []), latest), (by.get(prev, []) if prev else [], prev)


def diff_or_none(price, prev_price):
    if price is None or prev_price is None:
        return None
    return price - prev_price


def build_poultry_items(key, today: datetime.date, span_days: int, quiet: bool, delay: float):
    start = (today - datetime.timedelta(days=span_days)).strftime("%Y%m%d")
    end = today.strftime("%Y%m%d")
    out = []

    def call(path, extra=None):
        if delay > 0:
            time.sleep(delay)
        p = {"startYmd": start, "endYmd": end}
        if extra:
            p.update(extra)
        return http_xml_all(path, p, key)

    # 육계(산지) — 거래종류(생체/위탁생체/도체) × 규격(대/중/소)
    sanji = call("/poultry/chickenSanji")
    by, dates = group_by_date(sanji)
    (lat, ldate), (prv, pdate) = latest_two(by, dates)
    def sanji_pick(rows, tname, size_key):
        for it in rows:
            if (it.get("typeName") or "").strip() == tname:
                v = num(it.get(size_key))
                if v:
                    return v
        return None
    if ldate:
        size_lbl = {"big": "대", "medium": "중", "small": "소"}
        tnames = []
        for it in lat:
            t = (it.get("typeName") or "").strip()
            if t and t not in tnames:
                tnames.append(t)
        for t in tnames:
            if t == "도체":
                continue  # 도체 값은 API에 0만 옴
            for sk, sl in size_lbl.items():
                price = sanji_pick(lat, t, sk)
                if not price:
                    continue
                prev_price = sanji_pick(prv, t, sk) if pdate else None
                out.append({
                    "g": "chicken",
                    "name": "육계 산지 " + t,
                    "detail": sl,
                    "unit": "kg",
                    "price": price,
                    "prev": prev_price,
                    "diff": diff_or_none(price, prev_price),
                    "date": ymd_iso(ldate),
                    "sub": "",
                })

    # 육계(도매)
    domae = call("/poultry/chickenDomae")
    by, dates = group_by_date(domae)
    (lat, ldate), (prv, pdate) = latest_two(by, dates)
    if ldate and lat:
        cur = lat[0]
        price = num(cur.get("avg"))
        if price:
            prev_price = num(prv[0].get("avg")) if (pdate and prv) else None
            subs = []
            for k, lbl in (("agency", "대리점"), ("franchise", "프랜차이즈"), ("mart", "마트")):
                v = num(cur.get(k))
                if v:
                    subs.append("%s %s" % (lbl, won_text(v)))
            out.append({
                "g": "chicken",
                "name": "육계 도매",
                "detail": "평균",
                "unit": "kg",
                "price": price,
                "prev": prev_price,
                "diff": diff_or_none(price, prev_price),
                "date": ymd_iso(ldate),
                "sub": " · ".join(subs),
            })

    # 토종닭
    native = call("/poultry/nativechichen")
    by, dates = group_by_date(native)
    (lat, ldate), (prv, pdate) = latest_two(by, dates)
    if ldate and lat:
        cur = lat[0]
        price = num(cur.get("average"))
        if price:
            prev_price = num(prv[0].get("average")) if (pdate and prv) else None
            subs = []
            for k, lbl in (("agency", "대리점"), ("mart", "마트")):
                v = num(cur.get(k))
                if v:
                    subs.append("%s %s" % (lbl, won_text(v)))
            out.append({
                "g": "chicken",
                "name": "토종닭 도체",
                "detail": "평균",
                "unit": "kg",
                "price": price,
                "prev": prev_price,
                "diff": diff_or_none(price, prev_price),
                "date": ymd_iso(ldate),
                "sub": " · ".join(subs),
            })

    # 계란 (산지·도매)
    egg = call("/poultry/egg")
    by, dates = group_by_date(egg)
    (lat, ldate), (prv, pdate) = latest_two(by, dates)
    if ldate:
        def egg_row(rows, tname):
            for it in rows:
                if (it.get("typeName") or "").strip() == tname:
                    return it
            return None
        for t in ("산지", "도매"):
            cur = egg_row(lat, t)
            if not cur:
                continue
            price = num(cur.get("big"))
            if not price:
                continue
            prow = egg_row(prv, t) if pdate else None
            prev_price = num(prow.get("big")) if prow else None
            subs = []
            for k, lbl in EGG_GRADES:
                v = num(cur.get(k))
                if v:
                    subs.append("%s %s" % (lbl, won_text(v)))
            out.append({
                "g": "egg",
                "name": "계란 " + t,
                "detail": "대란(L)",
                "unit": "30개",
                "price": price,
                "prev": prev_price,
                "diff": diff_or_none(price, prev_price),
                "date": ymd_iso(ldate),
                "sub": " · ".join(subs),
            })

    # 오리 (산지 type=1, 도체 type=2)
    for typ, lbl in (("1", "산지"), ("2", "도체")):
        duck = call("/poultry/duck", {"type": typ})
        duck = [it for it in duck if (it.get("typeName") or "").strip() == lbl] or duck
        by, dates = group_by_date(duck)
        (lat, ldate), (prv, pdate) = latest_two(by, dates)
        if ldate and lat:
            cur = lat[0]
            price = num(cur.get("price"))
            if price:
                prev_price = num(prv[0].get("price")) if (pdate and prv) else None
                out.append({
                    "g": "duck",
                    "name": "오리 " + lbl,
                    "detail": "20~26호",
                    "unit": "kg",
                    "price": price,
                    "prev": prev_price,
                    "diff": diff_or_none(price, prev_price),
                    "date": ymd_iso(ldate),
                    "sub": "",
                })
    return out


def build_js(payload) -> str:
    out = [HEADER, "window.LIVESTOCK_PRICES = {"]
    for k in ("updatedAt", "generatedAt", "source", "sourceUrls", "groups"):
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
    ap = argparse.ArgumentParser(description="축산물 시세 데이터 갱신 (축산물품질평가원 15057912·15073985)")
    ap.add_argument("--key", help="data.go.kr 서비스 키 (환경변수 DATA_GO_KR_KEY 권장)")
    ap.add_argument("--key-file", help="키가 들어 있는 파일 경로")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/livestock_prices.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 결과를 복사할 다른 사이트 폴더 (예: /workspace/kids-info-kr.github.io)")
    ap.add_argument("--lookback", type=int, default=10, help="소·돼지 최근 거래일 탐색 일수 (기본 10)")
    ap.add_argument("--span-days", type=int, default=14, help="가금산물 기간 조회 일수 (기본 14)")
    ap.add_argument("--delay", type=float, default=0.4, help="호출 사이 간격 초 (기본 0.4)")
    ap.add_argument("--force", action="store_true",
                    help="내용이 그대로여도 파일을 다시 쓴다(기본: 바뀐 게 없으면 건드리지 않음)")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else site_root_default()
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "livestock_prices.js"

    key = load_key(args.key, args.key_file, site)
    now = datetime.datetime.now(KST)
    today = now.date()
    if not args.quiet:
        print("기준 시각(KST): %s — 축산물품질평가원 API 조회 시작" % now.strftime("%Y-%m-%d %H:%M"))

    # 1) 소(한우) 부분육
    beef_latest, beef_prev = scan_latest_days(beef_day, key, today, args.lookback, args.quiet, "쇠고기 부분육", args.delay)
    # 2) 제주 돼지도체
    pig_latest, pig_prev = scan_latest_days(pig_day, key, today, args.lookback, args.quiet, "제주 돼지도체", args.delay)

    items = []
    items += build_beef_items(beef_latest, beef_prev)
    items += build_pork_items(pig_latest, pig_prev)
    # 3) 가금산물
    items += build_poultry_items(key, today, args.span_days, args.quiet, args.delay)

    if not items:
        raise SystemExit("가져온 시세가 없습니다 (거래일·API 상태를 확인해 주세요).")

    seen = set()
    for it in items:
        key_ = (it["g"], it["name"], it["detail"])
        if key_ in seen:
            raise SystemExit("같은 항목이 중복되었습니다: %r" % (key_,))
        seen.add(key_)
        if not (isinstance(it["price"], int) and it["price"] > 0):
            raise SystemExit("가격이 이상합니다: %r" % (it,))
        if it.get("diff") is not None and not isinstance(it["diff"], int):
            raise SystemExit("전일 대비가 이상합니다: %r" % (it,))

    updated = max(it["date"] for it in items if it.get("date"))
    order = {g["id"]: i for i, g in enumerate(GROUPS)}
    items.sort(key=lambda it: (order.get(it["g"], 9),))

    payload = {
        "updatedAt": updated,
        "generatedAt": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": SOURCE,
        "sourceUrls": SOURCE_URLS,
        "groups": GROUPS,
        "items": items,
    }
    js = build_js(payload)

    if not args.quiet:
        c = Counter(it["g"] for it in items)
        diffs = Counter(("up" if (it.get("diff") or 0) > 0 else ("down" if (it.get("diff") or 0) < 0 else ("flat" if it.get("diff") == 0 else "none"))) for it in items)
        dates = sorted({it["date"] for it in items if it.get("date")})
        print("항목 %d개 · 기준일 %s ~ %s" % (len(items), dates[0], dates[-1]))
        for g in GROUPS:
            print("  %-16s %d" % (g["label"], c.get(g["id"], 0)))
        print("  전일 대비: ▲%d ▼%d —%d (없음 %d)" % (diffs.get("up", 0), diffs.get("down", 0), diffs.get("flat", 0), diffs.get("none", 0)))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "livestock_prices.js")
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
