#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🏬 전국 공영도매시장 경락가 데이터 갱신 스크립트

공공데이터포털 · 한국농수산식품유통공사(aT) 도매시장 통합홈페이지 오픈 API 2종을 호출해
사이트의 `assets/data/wholesale_markets.js` (window.WHOLESALE_MARKETS) 로 저장한다.

  1) 15141809 한국농수산식품유통공사_전국 공영도매시장 정산정보
     https://apis.data.go.kr/B552845/katSale/trades
       — 정산일자(trd_clcln_ymd) · 도매시장(whsl_mrkt_cd)별 품목 경락가:
         평균(avgprc) · 최저(lwprc) · 최고(hgprc) · 총가격(totprc) · 단위총물량(unit_tot_qty)
  2) 15141818 한국농수산식품유통공사_농축수산물 표준코드
     https://apis.data.go.kr/B552845/katCode/wholesaleMarkets  — 도매시장 코드 목록

기본 사용:
  python3 scripts/update_wholesale_markets.py
  python3 scripts/update_wholesale_markets.py --also-site /workspace/kids-info-kr.github.io

수집 규칙:
  · 도매시장 목록은 표준코드 API 의 /wholesaleMarkets 에서 그대로 받는다(지어내지 않음).
  · 시장마다 오늘(KST)부터 최대 --lookback(기본 7)일 전까지 거꾸로 조회해 정산정보가 있는
    가장 최근 정산일의 행을 모은다. (일요일·공휴일 등 거래가 없으면 앞 당겨 찾는다.)
  · 같은 시장·품목(중분류)·단위(포장)로 묶어 평균(총가격 합 ÷ 단위총물량 합, 없으면 평균가
    가중평균) · 최저(min 최저가) · 최고(max 최고가) · 물량(단위총물량 합) · 총가격(합)을 낸다.
  · 시장별 품목은 거래금액(총가격) 큰 순으로 앞 --top(기본 40)개만 싣는다.
  · 응답이 없는 시장은 markets 목록에 남기되 items=[] 로 두고 count=0 으로 표기한다(지어내지 않음).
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
from collections import Counter, defaultdict
from pathlib import Path

SALE_URL = "https://apis.data.go.kr/B552845/katSale/trades"
CODE_URL = "https://apis.data.go.kr/B552845/katCode/wholesaleMarkets"
UA = "KidsInfo-wholesale/1.0 (+https://kids-info-kr.github.io/)"
HEADER = "/* 자동 생성: scripts/update_wholesale_markets.py — aT 도매시장 통합홈페이지 (공공데이터포털 15141809 전국 공영도매시장 정산정보 · 15141818 농축수산물 표준코드) */"
SOURCE = "aT 한국농수산식품유통공사 도매시장 통합홈페이지 (공공데이터포털 15141809·15141818)"
SOURCE_URL = "https://at.agromarket.kr/"
KST = datetime.timezone(datetime.timedelta(hours=9))
ROWS_PER_PAGE = 1000

# 도매시장 이름은 응답의 whsl_mrkt_nm 을 그대로 쓴다. (아래는 응답이 비었을 때의 정렬용 권역 분류에만 쓴다)
REGION_HINT = {
    "서울": ["서울가락", "서울강서", "가락", "강서"],
    "인천·경기": ["수원", "안양", "안산", "구리", "인천남촌", "인천삼산"],
    "강원": ["원주", "춘천", "강릉"],
    "충청": ["대전오정", "대전노은", "청주", "천안", "충주"],
    "전라": ["광주각화", "광주서부", "정읍", "익산", "전주", "순천"],
    "경상": ["안동", "구미", "대구북부", "진주", "창원팔용", "창원내서", "포항", "울산"],
    "부산": ["부산엄궁", "부산반여", "부산국제수산"],
}


def region_of(name: str) -> str:
    for reg, names in REGION_HINT.items():
        for n in names:
            if n in name:
                return reg
    return "기타"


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


def api_get(url: str, params: dict, key: str, timeout: int = 60):
    """JSON 응답을 dict 로 돌려준다. 결과코드가 정상이 아니면 SystemExit."""
    q = {k: v for k, v in params.items() if v is not None}
    q["serviceKey"] = key
    full = url + "?" + urllib.parse.urlencode(q, safe="[]:")
    last_err = None
    body = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(full, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body = r.read().decode("utf-8", "replace")
            break
        except urllib.error.HTTPError as e:
            raw = ""
            try:
                raw = e.read().decode("utf-8", "replace")
            except Exception:
                pass
            if e.code == 403 and "SERVICE_KEY_IS_NOT_REGISTERED" in raw:
                raise SystemExit(
                    "이 서비스 키로 해당 API가 승인되지 않았습니다(SERVICE_KEY_IS_NOT_REGISTERED_ERROR).\n"
                    "  공공데이터포털에서 활용신청이 필요합니다:\n"
                    "    15141809 전국 공영도매시장 정산정보  https://www.data.go.kr/data/15141809/openapi.do\n"
                    "    15141818 농축수산물 표준코드            https://www.data.go.kr/data/15141818/openapi.do")
            last_err = "HTTP %s %s" % (e.code, raw[:200].replace(key, "<KEY>"))
            time.sleep(2 * (attempt + 1))
        except Exception as e:  # noqa: BLE001
            last_err = str(e).replace(key, "<KEY>")
            time.sleep(2 * (attempt + 1))
    if body is None:
        raise SystemExit("API 호출 실패(%s): %s" % (url, last_err))
    try:
        data = json.loads(body)
    except Exception:
        raise SystemExit("JSON 이 아닌 응답(%s): %s" % (url, body[:200].replace(key, "<KEY>")))
    resp = data.get("response") or {}
    header = resp.get("header") or {}
    code = str(header.get("resultCode", ""))
    if code not in ("0", "00"):
        msg = str(header.get("resultMsg", "")).replace(key, "<KEY>")
        if "NOT_REGISTERED" in msg or code == "30":
            raise SystemExit(
                "이 서비스 키로 해당 API가 승인되지 않았습니다(resultCode=%s %s).\n"
                "  활용신청: https://www.data.go.kr/data/15141809/openapi.do · https://www.data.go.kr/data/15141818/openapi.do" % (code, msg))
        raise SystemExit("API 오류(%s): resultCode=%s resultMsg=%s" % (url, code, msg))
    return resp.get("body") or {}


def api_items(url: str, params: dict, key: str, rows: int = ROWS_PER_PAGE, max_pages: int = 80):
    out = []
    page = 1
    total = None
    while True:
        b = api_get(url, {**params, "pageNo": str(page), "numOfRows": str(rows)}, key)
        if total is None:
            total = int(b.get("totalCount") or 0)
        its = (b.get("items") or {}).get("item") or []
        if isinstance(its, dict):
            its = [its]
        out.extend(its)
        if not its or len(out) >= total or page >= max_pages:
            break
        page += 1
    return out, (total or len(out))


def num(v):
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


def fetch_markets(key: str):
    items, total = api_items(CODE_URL, {"returnType": "json"}, key, rows=200, max_pages=5)
    out = []
    seen = set()
    for it in items:
        cd = str(it.get("whsl_mrkt_cd") or "").strip()
        nm = str(it.get("whsl_mrkt_nm") or "").strip()
        if not cd or not nm or cd in seen:
            continue
        seen.add(cd)
        out.append({"id": cd, "name": nm, "region": region_of(nm)})
    if not out:
        raise SystemExit("도매시장 코드 목록을 받지 못했습니다.")
    return out


def fetch_market_day(key: str, cd: str, ymd: str, top: int, max_pages: int):
    """한 시장·하루치 정산정보를 받아 품목(중분류)·단위(포장)별로 묶는다. 없으면 None."""
    probe = api_get(SALE_URL, {
        "returnType": "json", "pageNo": "1", "numOfRows": "1",
        "cond[trd_clcln_ymd::EQ]": ymd_iso(ymd),
        "cond[whsl_mrkt_cd::EQ]": cd,
    }, key)
    total = int(probe.get("totalCount") or 0)
    if total <= 0:
        return None
    rows, total = api_items(SALE_URL, {
        "returnType": "json",
        "cond[trd_clcln_ymd::EQ]": ymd_iso(ymd),
        "cond[whsl_mrkt_cd::EQ]": cd,
    }, key, max_pages=max_pages)

    agg = {}
    for r in rows:
        mid = str(r.get("gds_mclsf_nm") or "").strip()
        if not mid:
            continue
        unit = str(r.get("unit_nm") or "").strip()
        pkg = str(r.get("pkg_nm") or "").strip()
        uq_raw = str(r.get("unit_qty") or "").strip()
        try:
            uq = float(uq_raw)
        except ValueError:
            uq = 0.0
        if uq <= 0:
            uq = 0.0
        uq_txt = ("%g" % uq) if uq else ""
        unit_s = " ".join(x for x in ((uq_txt + unit) if (uq_txt or unit) else "", pkg) if x) or "단위 미상"
        k = (mid, unit_s)
        a = agg.setdefault(k, {
            "lclsf": str(r.get("gds_lclsf_nm") or "").strip(),
            "name": mid, "unit": unit_s, "unit_qty": uq or None, "kg_unit": (unit == "kg"),
            "amount": 0, "kg": 0, "wsum": 0.0, "wcnt": 0.0,
            "low": None, "high": None, "rows": 0,
        })
        a["rows"] += 1
        avg = num(r.get("avgprc")); low = num(r.get("lwprc")); high = num(r.get("hgprc"))
        tot = num(r.get("totprc")); tq = num(r.get("unit_tot_qty"))
        if tot:
            a["amount"] += tot
        if tq:
            a["kg"] += tq
        if avg:
            # 단위(상자 등) 수 = 단위총물량(kg 등) ÷ 단위물량 — 그 수를 가중치로 평균 경락가를 묶는다.
            w = (tq / uq) if (uq > 0 and tq) else 0.0
            if w <= 0:
                w = 1.0
            a["wsum"] += avg * w
            a["wcnt"] += w
        if low:
            a["low"] = low if a["low"] is None else min(a["low"], low)
        if high:
            a["high"] = high if a["high"] is None else max(a["high"], high)
    if not agg:
        return None
    out = []
    for (_, _), a in agg.items():
        if not a["wcnt"]:
            continue
        avg_v = int(round(a["wsum"] / a["wcnt"]))
        if not avg_v:
            continue
        uq = a["unit_qty"]
        it = {
            "lclsf": a["lclsf"],
            "name": a["name"],
            "unit": a["unit"],
            "avg": avg_v,
            "low": a["low"],
            "high": a["high"],
            "kg": a["kg"] or None,
            "amount": a["amount"] or None,
            "rows": a["rows"],
        }
        if a["kg_unit"] and uq:
            it["avgKg"] = int(round(avg_v / uq))
        out.append(it)
    out.sort(key=lambda x: (-(x["amount"] or 0), x["name"], x["unit"]))
    return {"total": total, "rows": len(rows), "items": out[:top] if top > 0 else out}


def scan_market(key: str, m: dict, today: datetime.date, lookback: int, top: int, max_pages: int, quiet: bool, delay: float):
    d = today
    for i in range(lookback + 1):
        if delay > 0 and i > 0:
            time.sleep(delay)
        ymd = d.strftime("%Y%m%d")
        try:
            got = fetch_market_day(key, m["id"], ymd, top, max_pages)
        except SystemExit as e:
            raise e
        if got:
            return ymd_iso(ymd), got
        d = d - datetime.timedelta(days=1)
    return None, None


def build_js(payload) -> str:
    out = [HEADER, "window.WHOLESALE_MARKETS = {"]
    for k in ("updatedAt", "generatedAt", "source", "sourceUrl", "regions"):
        out.append("  %s: %s," % (json.dumps(k), json.dumps(payload[k], ensure_ascii=False)))
    out.append("  markets: [")
    for m in payload["markets"]:
        out.append("    " + json.dumps(m, ensure_ascii=False, separators=(",", ":")) + ",")
    out.append("  ]")
    out.append("};")
    out.append("")
    return "\n".join(out)


def strip_generated_at(js: str) -> str:
    return re.sub(r'^\s*"generatedAt": .*$', "", js, flags=re.M)


def main():
    ap = argparse.ArgumentParser(description="전국 공영도매시장 경락가 갱신 (aT 도매시장 통합홈페이지 15141809·15141818)")
    ap.add_argument("--key", help="data.go.kr 서비스 키 (환경변수 DATA_GO_KR_KEY 권장)")
    ap.add_argument("--key-file", help="키가 들어 있는 파일 경로")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/wholesale_markets.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 결과를 복사할 다른 사이트 폴더 (예: /workspace/kids-info-kr.github.io)")
    ap.add_argument("--lookback", type=int, default=7, help="최근 정산일 탐색 일수 (기본 7)")
    ap.add_argument("--top", type=int, default=0, help="시장별로 싣는 품목 수 (거래금액 순, 0=전부, 기본 0=전부)")
    ap.add_argument("--max-pages", type=int, default=80, help="시장·하루치 최대 페이지 수 (페이지 1000행)")
    ap.add_argument("--only", default="", help="이 시장 코드(쉼표 구분)만 갱신 (디버그)")
    ap.add_argument("--delay", type=float, default=0.15, help="호출 사이 간격 초 (기본 0.15)")
    ap.add_argument("--force", action="store_true", help="내용이 그대로여도 파일을 다시 쓴다")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else site_root_default()
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "wholesale_markets.js"

    key = load_key(args.key, args.key_file, site)
    now = datetime.datetime.now(KST)
    today = now.date()
    if not args.quiet:
        print("기준 시각(KST): %s — aT 도매시장 정산정보 조회 시작" % now.strftime("%Y-%m-%d %H:%M"))

    markets = fetch_markets(key)
    if args.only:
        want = {x.strip() for x in args.only.split(",") if x.strip()}
        markets = [m for m in markets if m["id"] in want]
    if not args.quiet:
        print("도매시장 %d곳 (표준코드 API)" % len(markets))

    out_markets = []
    updated = None
    total_items = 0
    for i, m in enumerate(markets):
        if i > 0 and args.delay > 0:
            time.sleep(args.delay)
        date, got = scan_market(key, m, today, args.lookback, args.top, args.max_pages, args.quiet, args.delay)
        items = got["items"] if got else []
        mm = {
            "id": m["id"], "name": m["name"], "region": m["region"],
            "date": date or "", "count": len(items),
            "rows": got["rows"] if got else 0,
            "items": items,
        }
        out_markets.append(mm)
        total_items += len(items)
        if date and (updated is None or date > updated):
            updated = date
        if not args.quiet:
            if got:
                print("  %-6s %-10s %s  품목 %3d (정산행 %5d)" % (m["id"], m["name"], date, len(items), got["rows"]))
            else:
                print("  %-6s %-10s 최근 %d일 자료 없음" % (m["id"], m["name"], args.lookback))

    if not updated or not total_items:
        raise SystemExit("가져온 경락가가 없습니다 (최근 %d일 · %d곳 모두 거래 없음)." % (args.lookback, len(markets)))

    regions = []
    for mm in out_markets:
        if mm["region"] not in regions:
            regions.append(mm["region"])
    order = list(REGION_HINT.keys()) + ["기타"]
    regions.sort(key=lambda r: order.index(r) if r in order else 99)

    payload = {
        "updatedAt": updated,
        "generatedAt": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": SOURCE,
        "sourceUrl": SOURCE_URL,
        "regions": regions,
        "markets": out_markets,
    }
    js = build_js(payload)

    if not args.quiet:
        print("시장 %d곳 · 품목 %d개 · 기준일 %s" % (len(out_markets), total_items, updated))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "wholesale_markets.js")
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
