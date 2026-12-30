#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🔥 다이소 핫템·랭킹 품절·재입고 일별 기록 (Day N 스냅샷)

진규님 요청(2026-12-30): "다이소 핫템에서 품절 기록도 가져올 수 있나? 품절이 잦은 상품을 보면 될 것 같다
— 품절이 잦으면 그만큼 인기가 많은 거니까." → 핫템 70개 + 다이소몰 공식 랭킹·품절임박 인기 목록까지
매일 1회 같은 시각(06:30)에 온라인 품절 여부·재고 수량을 점검해 누적 기록한다.

## 공식 표면 (모두 로그인 불필요 · 공개 응답 그대로)

1) 상품별 온라인 재고·판매상태 — `POST https://mapi.daisomall.co.kr/pd/pdl/pdDtl/selPdDtlInfo`
   body {"pdNo":"<품번>"}  →  data.stckQy(온라인 재고 수량) · data.sleStsCd('03' 판매중 / '04' 판매종료)
   · data.onldOpt[].soldout · data.revwCnt · data.revwAvg · data.pdPrc · data.exhPdNm
   · 판매 불가 상품은 success=false + message "현재 구매할 수 없는 상품입니다." → **품절로 기록하지 않고 건너뜀**
   (다이소몰 상품 페이지가 실제로 부르는 API와 같은 것 · Referer prdm.daisomall.co.kr + x-page-path 헤더)

2) 공식 랭킹 — `GET https://prdm.daisomall.co.kr/ssn/search/GoodsBestSale`
   `?period=D&pageNum=1&cntPerPage=100&largeExhCtgrNo=&baseUrl=%2FGoodsBestSale&collection=RANKING_SALE&isCategory=0`
   · period=D 일간 베스트 Top 100 · period=R 급상승 Top 100 (다이소몰 /ds/rank 페이지의 '일간'·'급상승' 탭)

3) 공식 품절임박 인기 — `GET https://prdm.daisomall.co.kr/ssn/search/OutOfStockStore`
   (다이소몰 /ds/soldOut '품절임박' 페이지 = 온라인 재고 5개 이하 상품, '구매 인기'·'요즘 신상' 탭)
   · result[0] 구매 인기 Top 20 · result[1] 요즘 신상 Top 20 만 취한다(전체 3만 종은 훑지 않는다)

## 기록 방식

- 날짜는 Asia/Seoul `YYYY-MM-DD`. 같은 날 다시 돌리면 그날 기록은 덮어쓴다(upsert).
- `assets/data/daiso_stock_history.json` (원본 · 전체 이력)
  {
    "updatedAt": "2026-12-30",
    "days": ["2026-12-30", ...],
    "items": { "<품번>": { "h": [["2026-12-30", soldOut(0|1), stockQty|null], ...] } },   ← 핫템 70개
    "radar": { "<품번>": { "n": 이름, "p": 가격, "c": 카테고리, "rt": 평점, "rv": 리뷰수,
                           "src": {"D": 일간순위, "R": 급상승순위, "O": 품절임박}, "f": 처음 본 날,
                           "t": 마지막으로 본 날, "h": [[날짜, soldOut, stockQty], ...] } }
  }
- `assets/data/daiso_stock_history.js` (프런트용 요약 · `window.DAISO_STOCK_HISTORY`)
  items: { "<품번>": { d: 기록일수, s: 품절일수, r: 재입고 횟수(1→0 전환), l: 최근 품절(0|1), q: 최근 재고|null } }
  radar: { updated, totalDays, count, items: { "<품번>": { n,p,c,rt,rv,k(출처 라벨),d,s,r,l,q } } }
- 기록 실패(네트워크·HTTP 오류·판매 불가 응답)는 품절로 적지 않고 그날 기록만 건너뛴다(오탐 방지).
- 핫템 70개 중 10개 이상 조회 실패하면 파일을 덮어쓰지 않고 종료코드 1로 멈춘다.

## 사용법

  python3 scripts/track_daiso_stock.py                          # 오늘(KST) 스냅샷 → JSON·JS 저장
  python3 scripts/track_daiso_stock.py --also-site /workspace/kids-info-kr.github.io
  python3 scripts/track_daiso_stock.py --date 2026-12-30 --dry-run   # 저장 없이 결과만 확인
  python3 scripts/track_daiso_stock.py --items-only             # 핫템 70개만 (랭킹 수집 건너뜀)
  python3 scripts/track_daiso_stock.py --radar-only             # 랭킹·품절임박 후보만 (핫템 기록은 그대로)

옵션:
  --site DIR        사이트 폴더 (기본: 이 스크립트의 상위 폴더)
  --also-site DIR   같은 파일·캐시버스터를 함께 갱신할 다른 사이트 폴더(여러 번 가능)
  --date YYYY-MM-DD 기록 날짜(기본: 오늘 KST)
  --interval SEC    상품 조회 간격(기본 0.7초, ±0.15초 지터)
  --dry-run         파일을 쓰지 않고 요약만 출력
  --items-only      핫템 70개만 조회
  --radar-only      핫템 70개를 건너뛰고 랭킹·품절임박 후보만 조회
  --no-prune        오래된 radar 항목 정리를 하지 않는다
  --quiet           조용히
"""
import argparse
import datetime
import json
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

KST = datetime.timezone(datetime.timedelta(hours=9))
UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36"

MAPI = "https://mapi.daisomall.co.kr"
SSN = "https://prdm.daisomall.co.kr"
DETAIL_URL = MAPI + "/pd/pdl/pdDtl/selPdDtlInfo"
RANK_URL = (SSN + "/ssn/search/GoodsBestSale?period={period}&pageNum=1&cntPerPage={n}"
            "&largeExhCtgrNo=&baseUrl=%2FGoodsBestSale&collection=RANKING_SALE&isCategory=0")
NEAR_URL = SSN + "/ssn/search/OutOfStockStore?pageNum=1&cntPerPage=100"

RANK_TOP_N = 100          # 일간·급상승 각 Top N
NEAR_TOP_N = (20, 20)     # 품절임박 '구매 인기'·'요즘 신상' 각 Top N (다이소몰 페이지와 같은 20개)
RADAR_KEEP_DAYS = 7       # 랭킹에서 밀려난(오늘 안 본) radar 항목은 품절 이력이 없으면 7일 뒤 정리
HISTORY_CAP = 90          # 상품별 이력 최대 일수
FAIL_ABORT = 10           # 핫템 70개 중 이만큼 실패하면 덮어쓰지 않고 멈춤
RADAR_KEEP_SOLDOUT_DAYS = 30  # 품절 이력이 있는 radar 항목은 마지막 목격 후 30일까지 유지


# ────────────────────────────── HTTP ──────────────────────────────

def http_get(url, timeout=30, retries=2):
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA,
                "Accept": "application/json, text/plain, */*",
                "Referer": "https://www.daisomall.co.kr/",
            })
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            last = e
            if attempt < retries:
                time.sleep(2.5 * (attempt + 1))
    raise last


def detail(pd_no, retries=2):
    """상품 하나의 온라인 재고·판매상태. 반환: {"ok": bool, "soldOut": 0|1|None, "qty": int|None, ...}"""
    body = json.dumps({"pdNo": str(pd_no)}).encode()
    headers = {
        "User-Agent": UA,
        "Content-Type": "application/json",
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://prdm.daisomall.co.kr/",
        "x-page-path": "https://prdm.daisomall.co.kr/pd/pdl/SCR_PDL_0001?pdNo=%s" % pd_no,
    }
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(DETAIL_URL, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=25) as r:
                j = json.loads(r.read().decode("utf-8", "ignore"))
            if j.get("success") and isinstance(j.get("data"), dict):
                d = j["data"]
                stck = d.get("stckQy")
                try:
                    stck = int(stck)
                except (TypeError, ValueError):
                    stck = 0
                opts = d.get("onldOpt") or []
                all_out = bool(opts) and all(bool(o.get("soldout")) for o in opts)
                sle = str(d.get("sleStsCd") or "")
                sold_out = 1 if (sle == "04" or stck <= 0 or all_out) else 0
                return {
                    "ok": True, "soldOut": sold_out, "qty": max(stck, 0) if sold_out == 0 else max(stck, 0),
                    "sleStsCd": sle, "name": d.get("exhPdNm") or d.get("pdNm"),
                    "price": d.get("pdPrc"), "rating": d.get("revwAvg"), "reviews": d.get("revwCnt"),
                    "soldoutOpt": all_out,
                }
            # success=false → 판매 불가 응답(예: "현재 구매할 수 없는 상품입니다.") = 조회 불가로 보고 건너뜀
            return {"ok": False, "soldOut": None, "qty": None, "msg": (j.get("message") or "success=false")[:80]}
        except urllib.error.HTTPError as e:
            last = "HTTP %s" % e.code
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(4.0 * (attempt + 1))
                continue
            break
        except Exception as e:  # noqa: BLE001
            last = str(e)[:80]
            if attempt < retries:
                time.sleep(2.0 * (attempt + 1))
                continue
    return {"ok": False, "soldOut": None, "qty": None, "msg": str(last)[:80]}


def _docs(payload):
    out = []
    for grp in ((payload.get("resultSet") or {}).get("result") or []):
        out.extend(grp.get("resultDocuments") or [])
    return out


def fetch_rank(period, n=RANK_TOP_N):
    try:
        raw = http_get(RANK_URL.format(period=period, n=n))
        return _docs(json.loads(raw))[:n]
    except Exception as e:  # noqa: BLE001
        print("  랭킹 %s 실패: %s" % (period, str(e)[:100]), file=sys.stderr)
        return []


def fetch_near_soldout():
    """공식 품절임박(재고 5개 이하) 인기 목록 — result[0] 구매 인기 · result[1] 요즘 신상."""
    try:
        raw = http_get(NEAR_URL)
        res = ((json.loads(raw).get("resultSet") or {}).get("result") or [])
    except Exception as e:  # noqa: BLE001
        print("  품절임박 목록 실패: %s" % str(e)[:100], file=sys.stderr)
        return [], []
    def take(idx, k):
        if idx >= len(res):
            return []
        docs = res[idx].get("resultDocuments") or []
        return [d for d in docs if str(d.get("soldOutYn")).upper() != "Y"][:k]
    return take(0, NEAR_TOP_N[0]), take(1, NEAR_TOP_N[1])


# ────────────────────────────── 데이터 읽기/쓰기 ──────────────────────────────

def load_items(site):
    p = site / "assets" / "data" / "daiso_items.js"
    txt = p.read_text(encoding="utf-8")
    a, b = txt.find("{"), txt.rfind("}")
    data = json.loads(txt[a:b + 1])
    return data.get("items") or []


def load_history(site):
    p = site / "assets" / "data" / "daiso_stock_history.json"
    if p.is_file():
        try:
            j = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(j, dict) and isinstance(j.get("items"), dict):
                j.setdefault("days", [])
                j.setdefault("radar", {})
                return j
        except Exception as e:  # noqa: BLE001
            print("기존 기록 파일을 읽지 못함(새로 시작): %s" % str(e)[:100], file=sys.stderr)
    return {"updatedAt": None, "days": [], "items": {}, "radar": {}}


def _int_or_none(v):
    try:
        if v is None or v == "":
            return None
        return int(float(v))
    except (TypeError, ValueError):
        return None


def _float_or_none(v):
    try:
        if v is None or v == "":
            return None
        return round(float(v), 1)
    except (TypeError, ValueError):
        return None


def upsert_day(hist_list, date, sold_out, qty):
    """h = [[date, soldOut(0|1), stockQty|null], ...] — 같은 날짜는 덮어쓰고 날짜순 정렬."""
    hist_list = [x for x in (hist_list or []) if x and x[0] != date]
    hist_list.append([date, int(sold_out), qty])
    hist_list.sort(key=lambda x: x[0])
    return hist_list[-HISTORY_CAP:]


def summarize(h):
    """h → (d, s, r, l, q): 기록일수, 품절일수, 재입고 횟수(1→0), 최근 품절(0|1), 최근 재고."""
    vals = [x for x in (h or []) if len(x) >= 2 and x[1] in (0, 1)]
    d = len(vals)
    s = sum(1 for x in vals if x[1] == 1)
    r = 0
    for i in range(1, len(vals)):
        if vals[i - 1][1] == 1 and vals[i][1] == 0:
            r += 1
    l = vals[-1][1] if vals else 0
    q = vals[-1][2] if vals and len(vals[-1]) >= 3 else None
    return d, s, r, l, q


def src_label(src):
    parts = []
    if src.get("D"):
        parts.append("일간 %d위" % src["D"])
    if src.get("R"):
        parts.append("급상승 %d위" % src["R"])
    if src.get("O"):
        parts.append("품절임박")
    return " · ".join(parts)


def build_js(hist, today):
    days = sorted(set(hist.get("days") or []))
    items_js = {}
    for pd_no, rec in (hist.get("items") or {}).items():
        d, s, r, l, q = summarize(rec.get("h"))
        if d == 0:
            continue
        items_js[pd_no] = {"d": d, "s": s, "r": r, "l": l, "q": q}

    radar_js = {}
    radar_all = hist.get("radar") or {}
    for pd_no, rec in radar_all.items():
        d, s, r, l, q = summarize(rec.get("h"))
        radar_js[pd_no] = {
            "n": rec.get("n") or "", "p": rec.get("p"), "c": rec.get("c") or "",
            "rt": rec.get("rt"), "rv": rec.get("rv"), "k": src_label(rec.get("src") or {}),
            "d": d, "s": s, "r": r, "l": l, "q": q,
        }
    # 프런트 기본 정렬(품절 잦은 순 → 재입고 → 현재 품절 → 리뷰)로 보기 좋게 정렬해 둔다
    def rkey(kv):
        it = kv[1]
        return (-it["s"], -it["r"], -it["l"], -(it["rv"] or -1), kv[0])
    radar_items = dict(sorted(radar_js.items(), key=rkey))

    out = {
        "updated": today,
        "totalDays": len(days),
        "days": days,
        "items": items_js,
        "radar": {"updated": today, "totalDays": len(days), "count": len(radar_items), "items": radar_items},
    }
    js = ("/* 🔥 다이소 핫템·랭킹 품절·재입고 일별 기록 — scripts/track_daiso_stock.py 가 매일 자동 생성(직접 수정 금지)\n"
          "   · d=기록일수 s=품절일수 r=재입고 횟수(1→0) l=최근 품절(0|1) q=최근 온라인 재고(수량, 모르면 null)\n"
          "   · radar = 다이소몰 공식 일간·급상승 랭킹 + 품절임박 인기에서 포착한 후보(k=출처 순위) */\n"
          "window.DAISO_STOCK_HISTORY = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
    return out, js


def update_html_version(site, ver):
    """daiso/index.html 의 daiso_stock_history.js?v=... 캐시버스터를 ver 로 맞춘다."""
    p = site / "daiso" / "index.html"
    if not p.is_file():
        return "none"
    txt = p.read_text(encoding="utf-8")
    new, n = re.subn(r"(daiso_stock_history\.js)(\?v=[^\"'\s>]*)?", lambda m: m.group(1) + "?v=" + ver, txt)
    if n == 0 or new == txt:
        return "unchanged"
    tmp = p.with_suffix(".html.tmp")
    tmp.write_text(new, encoding="utf-8")
    tmp.replace(p)
    return "updated"


def write_text_atomic(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def prune_radar(radar, today):
    """오늘 못 본 radar 항목 정리 — 품절 이력이 없으면 7일, 있으면 30일 뒤 제거."""
    t0 = datetime.date.fromisoformat(today)
    drop = []
    for pd_no, rec in radar.items():
        try:
            last = datetime.date.fromisoformat(rec.get("t") or today)
        except ValueError:
            last = t0
        _, s, _, _, _ = summarize(rec.get("h"))
        age = (t0 - last).days
        if s == 0 and age > RADAR_KEEP_DAYS:
            drop.append(pd_no)
        elif s > 0 and age > RADAR_KEEP_SOLDOUT_DAYS:
            drop.append(pd_no)
    for pd_no in drop:
        radar.pop(pd_no, None)
    return len(drop)


# ────────────────────────────── 메인 ──────────────────────────────

def main():
    ap = argparse.ArgumentParser(description="다이소 핫템·랭킹 품절·재입고 일별 기록 (Day N 스냅샷)")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--also-site", action="append", default=[], help="같은 파일·캐시버스터를 함께 갱신할 다른 사이트 폴더")
    ap.add_argument("--date", help="기록 날짜 YYYY-MM-DD (기본: 오늘 KST)")
    ap.add_argument("--interval", type=float, default=0.7, help="상품 조회 간격(초, 기본 0.7)")
    ap.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 요약만 출력")
    ap.add_argument("--items-only", action="store_true", help="핫템 70개만 조회(랭킹 수집 건너뜀)")
    ap.add_argument("--radar-only", action="store_true", help="핫템 70개를 건너뛰고 랭킹·품절임박 후보만 조회(기존 기록에 이어 붙임)")
    ap.add_argument("--no-prune", action="store_true", help="오래된 radar 항목 정리 안 함")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else Path(__file__).resolve().parents[1]
    now_kst = datetime.datetime.now(KST)
    today = args.date or now_kst.strftime("%Y-%m-%d")
    try:
        datetime.date.fromisoformat(today)
    except ValueError:
        print("날짜 형식 오류: %s (YYYY-MM-DD)" % today, file=sys.stderr)
        return 2

    items = load_items(site)
    if not items:
        print("daiso_items.js 에서 상품을 읽지 못했습니다", file=sys.stderr)
        return 1
    hist = load_history(site)
    hist_items = hist.setdefault("items", {})
    hist_radar = hist.setdefault("radar", {})

    def log(*a):
        if not args.quiet:
            print(*a, flush=True)

    log("기준 날짜: %s KST (실행 %s)" % (today, now_kst.strftime("%Y-%m-%d %H:%M:%S")))
    log("핫템 %d개 · 상품 조회 간격 %.2fs" % (len(items), args.interval))

    # ── 1) 핫템 70개 ──
    hot_ids = [str(it["id"]) for it in items]
    hot_ok = 0
    hot_fail = []
    hot_sold = 0
    hot_qty = 0
    mismatch = []
    if args.radar_only:
        log("(--radar-only) 핫템 70개 조회는 건너뜁니다")
        log("핫템 조회: 건너뜀")
    for idx, it in (enumerate(items) if not args.radar_only else []):
        pd_no = str(it["id"])
        r = detail(pd_no)
        if r["ok"]:
            hot_ok += 1
            rec = hist_items.setdefault(pd_no, {"h": []})
            rec["h"] = upsert_day(rec.get("h"), today, r["soldOut"], r["qty"])
            if r["soldOut"] == 1:
                hot_sold += 1
            if r["qty"] and r["qty"] > 0:
                hot_qty += 1
            if bool(it.get("soldout")) != bool(r["soldOut"]):
                mismatch.append((pd_no, it.get("name", "")[:26], "items=%s" % ("품절" if it.get("soldout") else "판매중"),
                                 "api=%s" % ("품절" if r["soldOut"] else "재고%d" % r["qty"])))
        else:
            hot_fail.append((pd_no, r.get("msg", "")))
        if idx < len(items) - 1:
            time.sleep(max(0.2, args.interval + random.uniform(-0.15, 0.15)))

    if not args.radar_only:
        log("핫템 조회: 성공 %d / 실패 %d · 온라인 품절 %d · 재고>0 %d" % (hot_ok, len(hot_fail), hot_sold, hot_qty))
    if mismatch:
        log("  기존 daiso_items.js 품절 표기와 다른 상품 %d개:" % len(mismatch))
        for m in mismatch:
            log("    - %s %s (%s, %s)" % (m[0], m[1], m[2], m[3]))
    if hot_fail:
        log("  조회 실패 %d개(품절로 기록 안 함):" % len(hot_fail))
        for pd_no, msg in hot_fail[:20]:
            log("    - %s : %s" % (pd_no, msg))
    if not args.radar_only and (hot_ok == 0 or len(hot_fail) >= FAIL_ABORT):
        print("핫템 조회 실패가 너무 많아 기록을 덮어쓰지 않고 멈춥니다 (성공 %d / 실패 %d)" % (hot_ok, len(hot_fail)),
              file=sys.stderr)
        return 1

    # ── 2) radar 후보 (공식 랭킹 + 품절임박 인기) ──
    radar_new = 0
    radar_ok = 0
    radar_fail = []
    radar_sold = 0
    radar_total = 0
    if not args.items_only:
        daily = fetch_rank("D", RANK_TOP_N)
        time.sleep(max(0.3, args.interval))
        rising = fetch_rank("R", RANK_TOP_N)
        time.sleep(max(0.3, args.interval))
        near_pop, near_new = fetch_near_soldout()
        log("공식 목록: 일간 %d · 급상승 %d · 품절임박 구매인기 %d · 요즘신상 %d"
            % (len(daily), len(rising), len(near_pop), len(near_new)))

        cand = {}   # pdNo → {"doc": ranking doc, "src": {...}}
        def add(doc, src_key, rank):
            pd_no = str(doc.get("pdNo") or "")
            if not pd_no or pd_no in hot_ids:
                return
            c = cand.setdefault(pd_no, {"doc": doc, "src": {}})
            if src_key not in c["src"] or rank < c["src"][src_key]:
                c["src"][src_key] = rank
            # 최신 문서 값 우선(이름·가격·평점·리뷰)
            c["doc"] = doc

        for i, d in enumerate(daily):
            rk = _int_or_none(d.get("NOW_RANK")) or (i + 1)
            add(d, "D", rk)
        for i, d in enumerate(rising):
            add(d, "R", i + 1)
        for i, d in enumerate(near_pop):
            add(d, "O", i + 1)
        for i, d in enumerate(near_new):
            add(d, "O", i + 1)

        radar_total = len(cand)
        log("radar 후보 %d개 (핫템 70개 제외·중복 제거) — 재고 확인 시작" % radar_total)
        for idx, (pd_no, c) in enumerate(cand.items()):
            doc = c["doc"]
            r = detail(pd_no)
            if not r["ok"]:
                radar_fail.append((pd_no, r.get("msg", "")))
                if idx < radar_total - 1:
                    time.sleep(max(0.2, args.interval + random.uniform(-0.15, 0.15)))
                continue
            radar_ok += 1
            if r["soldOut"] == 1:
                radar_sold += 1
            rec = hist_radar.get(pd_no)
            if rec is None:
                rec = {"h": []}
                hist_radar[pd_no] = rec
                radar_new += 1
            rec["n"] = (doc.get("exhPdNm") or doc.get("pdNm") or r.get("name") or "").strip()
            rec["p"] = _int_or_none(doc.get("pdPrc")) if doc.get("pdPrc") not in (None, "") else _int_or_none(r.get("price"))
            rec["c"] = doc.get("exhLargeCtgrNm") or ""
            rec["rt"] = _float_or_none(doc.get("avgStscVal")) if doc.get("avgStscVal") not in (None, "") else _float_or_none(r.get("rating"))
            rec["rv"] = _int_or_none(doc.get("revwCnt")) if doc.get("revwCnt") not in (None, "") else _int_or_none(r.get("reviews"))
            rec["src"] = c["src"]
            rec.setdefault("f", today)
            rec["t"] = today
            rec["h"] = upsert_day(rec.get("h"), today, r["soldOut"], r["qty"])
            if idx < radar_total - 1:
                time.sleep(max(0.2, args.interval + random.uniform(-0.15, 0.15)))

        pruned = 0 if args.no_prune else prune_radar(hist_radar, today)
        log("radar 조회: 성공 %d / 실패 %d · 오늘 품절 %d · 신규 포착 %d · 정리 %d · 보관 %d"
            % (radar_ok, len(radar_fail), radar_sold, radar_new, pruned, len(hist_radar)))
        if radar_fail:
            for pd_no, msg in radar_fail[:10]:
                log("    - 실패 %s : %s" % (pd_no, msg))

    # ── 3) days 갱신 ──
    days = set(hist.get("days") or [])
    days.add(today)
    hist["days"] = sorted(days)
    hist["updatedAt"] = today

    out_summary, js = build_js(hist, today)
    hist_json = json.dumps(hist, ensure_ascii=False, separators=(",", ":")) + "\n"

    log("누적: %d일차 · 핫템 %d개 · radar %d개 (JS %d bytes)"
        % (out_summary["totalDays"], len(out_summary["items"]), out_summary["radar"]["count"], len(js.encode("utf-8"))))

    if args.dry_run:
        log("(dry-run) 파일을 쓰지 않았습니다.")
        return 0

    targets = [site] + [Path(x).resolve() for x in args.also_site]
    for s in targets:
        write_text_atomic(s / "assets" / "data" / "daiso_stock_history.json", hist_json)
        write_text_atomic(s / "assets" / "data" / "daiso_stock_history.js", js)
        log("저장:", s / "assets" / "data" / "daiso_stock_history.json", "·", s / "assets" / "data" / "daiso_stock_history.js")

    ver = now_kst.strftime("%Y%m%d") + "sd1" if not args.date else today.replace("-", "") + "sd1"
    res = []
    for s in targets:
        res.append("%s:%s" % (s, update_html_version(s, ver)))
    log("캐시버스터 daiso_stock_history.js?v=%s → %s" % (ver, " / ".join(res)))

    return 0


if __name__ == "__main__":
    sys.exit(main())
