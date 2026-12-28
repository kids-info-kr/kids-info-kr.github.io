#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🏦 금융감독원 금융상품한눈에 — 정기예금·적금 TOP 10 갱신 스크립트

금융감독원 오픈API `금융상품한눈에`(finlife.fss.or.kr)에서
  · 정기예금  depositProductsSearch.json
  · 적금      savingProductsSearch.json
를 권역별(020000 은행 · 030300 저축은행)로 전 페이지 받아, 12개월(save_trm == "12")
최고우대금리(intr_rate2) 내림차순 TOP 10을 골라
`assets/data/finlife_rates.js` (window.FINLIFE_RATES) 로 저장한다.

사용:
  FSS_FINLIFE_KEY=... python3 scripts/update_finlife_rates.py
  python3 scripts/update_finlife_rates.py --key-file /path/to/key.txt \\
      --also-site /workspace/kids-info-kr.github.io

인증키는 환경변수 FSS_FINLIFE_KEY(또는 --key-file 파일)에서만 읽고, 스크립트·출력
파일·콘솔 어디에도 값을 적지 않는다.

수집 규칙:
  · 두 권역(은행 020000 + 저축은행 030300)을 max_page_no까지 모두 순회한다.
  · 같은 상품에 단리(S)·복리(M) 옵션이 함께 오면 금리가 높은 쪽(같으면 단리) 하나만 남긴다.
  · 금리가 없는 옵션(intr_rate2 없음·0 이하)은 뺀다.
  · 정렬: 최고우대금리↓ → 기본금리↓ → 금융회사명 → 상품명.
  · 금융회사명은 표시용으로 앞뒤 '주식회사' 표기만 정리한다.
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

API_BASE = "https://finlife.fss.or.kr/finlifeapi"
ENDPOINTS = {"deposit": "depositProductsSearch.json", "saving": "savingProductsSearch.json"}
GROUPS = [("020000", "은행"), ("030300", "저축은행")]
TERM_MONTHS = 12
TOP_N = 10
UA = "KidsInfo-finlife/1.0 (+https://kids-info-kr.github.io/)"
HEADER = "/* 자동 생성: scripts/update_finlife_rates.py — 금융감독원 금융상품한눈에 오픈API (finlife.fss.or.kr) */"


def site_root_default() -> Path:
    return Path(__file__).resolve().parents[1]


def load_key(cli_key, key_file, site: Path) -> str:
    """인증키를 환경변수 → 인자 → 파일 순으로 찾는다. 값은 절대 출력하지 않는다."""
    key = (cli_key or os.environ.get("FSS_FINLIFE_KEY") or "").strip()
    if not key and key_file:
        p = Path(key_file)
        if not p.is_file():
            sys.exit("키 파일을 찾을 수 없습니다: %s" % p)
        key = p.read_text(encoding="utf-8").strip().splitlines()[0].strip()
    if not key:
        sys.exit("인증키가 없습니다. 환경변수 FSS_FINLIFE_KEY 또는 --key-file 로 넘겨 주세요.")
    return key


def fetch_page(key: str, endpoint: str, grp: str, page: int) -> dict:
    qs = urllib.parse.urlencode({"auth": key, "topFinGrpNo": grp, "pageNo": page})
    url = "%s/%s?%s" % (API_BASE, endpoint, qs)
    last = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            result = data.get("result") or {}
            if str(result.get("err_cd")) != "000":
                raise RuntimeError("API 오류 err_cd=%s err_msg=%s" % (result.get("err_cd"), result.get("err_msg")))
            return result
        except Exception as exc:  # 네트워크 일시 오류만 재시도
            last = exc
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
    raise RuntimeError("요청 실패 %s %s p%d: %r" % (endpoint, grp, page, last))


def fetch_group(key: str, endpoint: str, grp: str):
    """권역 하나의 전 페이지를 순회하며 baseList·optionList를 모은다."""
    first = fetch_page(key, endpoint, grp, 1)
    max_page = int(first.get("max_page_no") or 1)
    bases = list(first.get("baseList") or [])
    options = list(first.get("optionList") or [])
    for page in range(2, max_page + 1):
        res = fetch_page(key, endpoint, grp, page)
        bases += list(res.get("baseList") or [])
        options += list(res.get("optionList") or [])
        time.sleep(0.12)
    return bases, options


def norm_ws(s) -> str:
    return " ".join(str(s or "").split())


def clean_bank(name: str) -> str:
    s = norm_ws(name)
    s = re.sub(r"^(주식회사|\(주\)|\(유\))\s*", "", s)
    s = re.sub(r"\s*(주식회사|\(주\)|\(유\))$", "", s)
    return s.strip() or norm_ws(name)


def clean_condition(raw: str) -> str:
    s = norm_ws(raw)
    if not s or s.replace(" ", "") in ("없음", "해당사항없음", "해당없음", "-"):
        return "우대조건 없음"
    return s


def ymd_dash(v) -> str:
    s = re.sub(r"\D", "", str(v or ""))
    return "%s-%s-%s" % (s[:4], s[4:6], s[6:8]) if len(s) >= 8 else str(v or "")


def num(v):
    try:
        f = float(v)
        return f
    except (TypeError, ValueError):
        return None


def collect(key: str, kind: str):
    """kind = 'deposit' | 'saving' → (top10 list, 후보 상품 수)"""
    endpoint = ENDPOINTS[kind]
    best = {}   # dedupe key → (score tuple, option, base, area)
    for grp, area in GROUPS:
        bases, options = fetch_group(key, endpoint, grp)
        bmap = {(b.get("fin_co_no"), b.get("fin_prdt_cd")): b for b in bases}
        for o in options:
            if str(o.get("save_trm", "")).strip() != str(TERM_MONTHS):
                continue
            max_rate = num(o.get("intr_rate2"))
            if max_rate is None or max_rate <= 0:
                continue
            base_rate = num(o.get("intr_rate")) or 0.0
            b = bmap.get((o.get("fin_co_no"), o.get("fin_prdt_cd")))
            if not b:
                continue
            # 같은 상품의 단리/복리 옵션 중복 제거: 금리 높은 쪽, 같으면 단리(S) 우선
            dkey = (o.get("fin_co_no"), o.get("fin_prdt_cd"), o.get("rsrv_type") or "")
            score = (max_rate, base_rate, 1 if o.get("intr_rate_type") == "S" else 0)
            if dkey not in best or score > best[dkey][0]:
                best[dkey] = (score, o, b, area)

    rows = []
    for score, o, b, area in best.values():
        item = {
            "bank": clean_bank(b.get("kor_co_nm")),
            "product": norm_ws(b.get("fin_prdt_nm")),
            "area": area,
            "baseRate": round(float(num(o.get("intr_rate")) or 0.0), 2),
            "maxRate": round(float(score[0]), 2),
            "term": TERM_MONTHS,
            "condition": clean_condition(b.get("spcl_cnd")),
            "joinWay": norm_ws(b.get("join_way")),
            "dclsStartDay": ymd_dash(b.get("dcls_strt_day")),
        }
        if kind == "saving":
            item["reserveType"] = norm_ws(o.get("rsrv_type_nm")) or None
        rows.append(item)

    rows.sort(key=lambda x: (-x["maxRate"], -x["baseRate"], x["bank"], x["product"], x.get("reserveType") or ""))
    return rows[:TOP_N], len(best)


def build_js(payload: dict) -> str:
    out = [HEADER, "window.FINLIFE_RATES = {"]
    for k in ("fetchedAt", "generatedAt", "source", "sourceUrl", "term", "termLabel", "groups", "poolSize"):
        out.append("  %s: %s," % (k, json.dumps(payload[k], ensure_ascii=False)))
    for k in ("depositTop10", "savingTop10"):
        out.append("  %s: [" % k)
        for it in payload[k]:
            out.append("    " + json.dumps(it, ensure_ascii=False, separators=(",", ":")) + ",")
        out.append("  ],")
    out.append("  disclaimer: %s" % json.dumps(payload["disclaimer"], ensure_ascii=False))
    out.append("};")
    out.append("")
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser(description="금융감독원 금융상품한눈에 정기예금·적금 TOP 10 갱신")
    ap.add_argument("--key", help="금융상품한눈에 인증키 (환경변수 FSS_FINLIFE_KEY 권장)")
    ap.add_argument("--key-file", help="인증키 한 줄이 들어 있는 파일 경로")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/finlife_rates.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 결과를 복사할 다른 사이트 폴더 (예: /workspace/kids-info-kr.github.io)")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else site_root_default()
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "finlife_rates.js"

    key = load_key(args.key, args.key_file, site)
    dep_top, dep_pool = collect(key, "deposit")
    sav_top, sav_pool = collect(key, "saving")

    kst = datetime.timezone(datetime.timedelta(hours=9))
    now = datetime.datetime.now(kst)
    payload = {
        "fetchedAt": now.strftime("%Y-%m-%d"),
        "generatedAt": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": "금융감독원 금융상품한눈에 오픈API",
        "sourceUrl": "https://finlife.fss.or.kr/finlife/finlife01/List.do?bizType=1",
        "term": TERM_MONTHS,
        "termLabel": "%d개월" % TERM_MONTHS,
        "groups": [{"code": g, "area": a} for g, a in GROUPS],
        "poolSize": {"deposit": dep_pool, "saving": sav_pool},
        "depositTop10": dep_top,
        "savingTop10": sav_top,
        "disclaimer": "※ 금융감독원 금융상품한눈에 공식 API 공시 기준 · 세전 연이율 · 최고우대금리는 우대조건 충족 시 적용 · 예금자보호 1인당 1억 원 한도(저축은행 포함).",
    }
    js = build_js(payload)

    if not args.quiet:
        print("기준일:", payload["fetchedAt"], "· 12개월 후보 상품 — 정기예금 %d / 적금 %d" % (dep_pool, sav_pool))
        for label, top in (("정기예금", dep_top), ("적금", sav_top)):
            print("[%s TOP 10]" % label)
            for i, it in enumerate(top, 1):
                print("  %2d. %-14s %-28s 최고 %.2f%% / 기본 %.2f%% [%s]" % (
                    i, it["bank"], it["product"][:28], it["maxRate"], it["baseRate"], it["area"]))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "finlife_rates.js")
    for t in targets:
        t.parent.mkdir(parents=True, exist_ok=True)
        tmp = t.with_suffix(".js.tmp")
        tmp.write_text(js, encoding="utf-8")
        tmp.replace(t)
        if not args.quiet:
            print("저장:", t, "(%d bytes)" % t.stat().st_size)
    if not args.quiet:
        print("RESULT: updated (%d files)" % len(targets))


if __name__ == "__main__":
    main()
