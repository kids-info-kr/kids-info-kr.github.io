#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🔥 요즘 뜨는 검색어·이슈 데이터 갱신 스크립트

한국 인기 검색어·이슈를 모아 사이트의 `assets/data/trends_today.js` (window.TRENDS_DATA) 로 저장한다.

소스 (모두 공개 · 인증키 없음)
  1) Google 트렌드 한국 「Daily Search Trends」 RSS — 필수
     https://trends.google.com/trending/rss?geo=KR
     · 순위(item 순서) · 검색어(title) · 대략 검색량(ht:approx_traffic) · 시각(pubDate → KST)
     · 대표 썸네일(ht:picture) · 관련 뉴스(ht:news_item 1~3건)
     · Google 이 가끔 검색어와 무관한 뉴스(예: 풀럼 대 브라이턴 아래 일본 방위비 기사)를
       붙여 주므로, 뉴스 제목에 검색어 토큰이 하나도 걸리지 않으면 그 기사는 버린다.
  2) signal.bz 실시간 검색어 Top 10 — 선택(보조)
     https://api.signal.bz/news/realtime  →  {"top10":[{"rank":1,"keyword":"..."}, ...]}
     · 깔끔한 JSON 으로 응답하면 '실시간 검색어' 보조 소스로 함께 싣고,
       실패·차단·형식 이상이면 과감히 빼고 Google 트렌드 단독으로 저장한다.

모든 카드에는 구글 검색(`https://www.google.com/search?q=...`) · 네이버 검색
(`https://search.naver.com/search.naver?query=...`) 링크를 기본으로 넣는다.

갱신 시 `trends/index.html` 의 `trends_today.js?v=YYYYMMDDHH` 캐시버스터도 함께 바꾼다.

기본 사용:
  python3 scripts/update_trends.py

다른 사이트 폴더에도 같은 파일을 써 주려면:
  python3 scripts/update_trends.py --also-site /workspace/parenting-info-site

옵션:
  --site DIR        사이트 폴더 (기본: 이 스크립트의 상위 폴더)
  --out PATH        출력 JS 경로 (기본: <site>/assets/data/trends_today.js)
  --also-site DIR   같은 데이터·캐시버스터를 함께 갱신할 다른 사이트 폴더 (여러 번 가능)
  --no-signal       보조 소스(signal.bz)를 쓰지 않는다
  --force           내용이 그대로여도 파일을 다시 쓴다(기본: 바뀐 게 없으면 건드리지 않음)
  --quiet
"""
import argparse
import datetime
import email.utils
import html
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

KST = datetime.timezone(datetime.timedelta(hours=9))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"

GOOGLE_RSS = "https://trends.google.com/trending/rss?geo=KR"
GOOGLE_PAGE = "https://trends.google.com/trending?geo=KR&hl=ko"
SIGNAL_API = "https://api.signal.bz/news/realtime"
SIGNAL_PAGE = "https://signal.bz/"

HEADER = "/* 자동 생성: scripts/update_trends.py — Google 트렌드(한국) 급상승 검색어 + signal.bz 실시간 검색어 Top 10 */"
NS = {"ht": "https://trends.google.com/trending/rss"}

NEWS_KEEP_MAX = 3          # 저장해 두는 관련 기사 최대 수 (화면에는 2줄까지 보여 준다)
STOP_TOKENS = {"vs", "v", "and", "the", "of", "in", "on", "for", "to", "a", "an", "대"}
WORD_RE = re.compile(r"[^0-9a-z가-힣]+")
HANGUL_RE = re.compile(r"[가-힣]")


# --------------------------------------------------------------------------- HTTP

def http_get(url, timeout=20):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept-Language": "ko-KR,ko;q=0.9",
        "Accept": "application/rss+xml, application/xml;q=0.9, application/json;q=0.8, */*;q=0.5",
        "Cache-Control": "no-cache",
    })
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


# --------------------------------------------------------------------------- 공통 정리

def clean_text(s):
    if not s:
        return ""
    s = html.unescape(str(s))
    s = s.replace("\u00a0", " ")
    return re.sub(r"\s+", " ", s).strip()


def tokens(s):
    s = clean_text(s).lower()
    s = WORD_RE.sub(" ", s)
    return [t for t in s.split() if t]


def format_traffic(raw):
    """'5000+' → '5,000+', '100+' 그대로, 숫자가 없으면 원문 유지."""
    raw = clean_text(raw)
    m = re.match(r"^(\d[\d,]*)\s*(\+?)$", raw)
    if not m:
        return raw
    n = int(m.group(1).replace(",", ""))
    return "%s%s" % ("{:,}".format(n), m.group(2) or "")


def make_time_label(dt_kst, now_kst):
    if dt_kst.date() == now_kst.date():
        return dt_kst.strftime("%H:%M")
    return dt_kst.strftime("%m/%d %H:%M")


def search_links(keyword):
    q = keyword
    return {
        "googleUrl": "https://www.google.com/search?q=" + urllib.parse.quote_plus(q),
        "naverUrl": "https://search.naver.com/search.naver?query=" + urllib.parse.quote_plus(q),
    }


# --------------------------------------------------------------------------- 관련 기사 판별

def news_relevant(keyword, news_title):
    """뉴스 제목이 검색어와 같은 사안을 다루는지 최소한으로 확인한다.

    · 검색어 토큰(2글자 이상)이 뉴스 제목 안에 그대로 들어 있거나
    · 한국어 토큰은 앞 2글자가 같은 낱말이 제목에 있으면 관련으로 본다.
      (에버튼 ↔ 에버턴, 웨스트햄 ↔ 웨스트 햄 같은 표기 차이를 잡기 위함)
    · 하나도 걸리지 않으면 무관한 기사로 보고 버린다.
    """
    ktoks = [t for t in tokens(keyword) if len(t) >= 2 and t not in STOP_TOKENS]
    ttoks = tokens(news_title)
    if not ktoks or not ttoks:
        return False
    tcompact = "".join(ttoks)
    for kt in ktoks:
        if kt in tcompact:
            return True
        for tt in ttoks:
            if len(tt) > len(kt) and tt.startswith(kt):
                return True
        if len(kt) >= 3 and HANGUL_RE.search(kt[:2]):
            pre = kt[:2]
            for tt in ttoks:
                if len(tt) >= 2 and tt.startswith(pre):
                    return True
    return False


# --------------------------------------------------------------------------- Google 트렌드

def parse_google(xml_bytes, now_kst):
    root = ET.fromstring(xml_bytes)
    items = []
    for it in root.findall("./channel/item"):
        keyword = clean_text(it.findtext("title"))
        if not keyword:
            continue
        traffic = format_traffic(it.findtext("ht:approx_traffic", namespaces=NS))
        pub_raw = it.findtext("pubDate")
        dt = None
        if pub_raw:
            try:
                dt = email.utils.parsedate_to_datetime(pub_raw.strip()).astimezone(KST)
            except (TypeError, ValueError):
                dt = None
        if dt is None:
            dt = now_kst

        news = []
        for ni in it.findall("ht:news_item", NS):
            nt = clean_text(ni.findtext("ht:news_item_title", namespaces=NS))
            nu = clean_text(ni.findtext("ht:news_item_url", namespaces=NS))
            ns_ = clean_text(ni.findtext("ht:news_item_source", namespaces=NS))
            if not nt or not nu.startswith("http"):
                continue
            if not news_relevant(keyword, nt):
                continue
            news.append({"title": nt, "url": nu, "source": ns_ or urllib.parse.urlparse(nu).netloc})
            if len(news) >= NEWS_KEEP_MAX:
                break

        pic = clean_text(it.findtext("ht:picture", namespaces=NS))
        item = {
            "id": "g%d" % (len(items) + 1),
            "source": "google",
            "rank": len(items) + 1,
            "keyword": keyword,
            "traffic": traffic,
            "publishedAt": dt.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
            "timeLabel": make_time_label(dt, now_kst),
            "news": news,
        }
        if pic.startswith("http"):
            item["image"] = pic
        item.update(search_links(keyword))
        items.append(item)
    return items


# --------------------------------------------------------------------------- signal.bz 실시간 검색어

def parse_signal(raw_bytes, now_kst):
    try:
        data = json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return []
    top = data.get("top10") if isinstance(data, dict) else None
    if not isinstance(top, list):
        return []
    now_ms = data.get("now")
    snap = now_kst
    if isinstance(now_ms, (int, float)) and now_ms > 0:
        try:
            snap = datetime.datetime.fromtimestamp(now_ms / 1000.0, KST)
        except (OverflowError, OSError, ValueError):
            snap = now_kst
    items = []
    for row in top:
        if not isinstance(row, dict):
            continue
        keyword = clean_text(row.get("keyword") or row.get("title"))
        if not keyword:
            continue
        item = {
            "id": "s%d" % (len(items) + 1),
            "source": "signal",
            "rank": len(items) + 1,
            "keyword": keyword,
            "traffic": "",
            "publishedAt": snap.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
            "timeLabel": make_time_label(snap, now_kst),
            "news": [],
        }
        item.update(search_links(keyword))
        items.append(item)
    if len(items) < 5:
        return []
    return items


# --------------------------------------------------------------------------- 저장

def build_payload(now_kst, google_items, signal_items):
    sources = [{
        "id": "google",
        "label": "Google 트렌드",
        "short": "Google",
        "emoji": "🔥",
        "desc": "Google 트렌드 한국 · 오늘의 급상승 검색어",
        "url": GOOGLE_PAGE,
    }]
    items = list(google_items)
    if signal_items:
        sources.append({
            "id": "signal",
            "label": "실시간 검색어",
            "short": "실시간",
            "emoji": "📈",
            "desc": "signal.bz 실시간 검색어 Top 10",
            "url": SIGNAL_PAGE,
        })
        items.extend(signal_items)
    return {
        "updatedAt": now_kst.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "generatedAt": now_kst.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "updatedLabel": now_kst.strftime("%m-%d %H:%M"),
        "sources": sources,
        "items": items,
    }


def build_js(payload):
    body = json.dumps(payload, ensure_ascii=False, indent=2)
    return HEADER + "\nwindow.TRENDS_DATA = " + body + ";\n"


def strip_generated_at(js):
    return re.sub(r'\n\s*"generatedAt":\s*"[^"]*",?', "", js)


def update_html_version(site, ver):
    """trends/index.html 의 trends_today.js?v=... 캐시버스터를 ver 로 맞춘다."""
    p = site / "trends" / "index.html"
    if not p.is_file():
        return "none"
    txt = p.read_text(encoding="utf-8")
    new, n = re.subn(r"(trends_today\.js)(\?v=[^\"'\s>]*)?", lambda m: m.group(1) + "?v=" + ver, txt)
    if n == 0 or new == txt:
        return "unchanged"
    tmp = p.with_suffix(".html.tmp")
    tmp.write_text(new, encoding="utf-8")
    tmp.replace(p)
    return "updated"


def main():
    ap = argparse.ArgumentParser(description="요즘 뜨는 검색어·이슈 데이터 갱신")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/trends_today.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 데이터·캐시버스터를 함께 갱신할 다른 사이트 폴더")
    ap.add_argument("--no-signal", action="store_true", help="보조 소스(signal.bz)를 쓰지 않는다")
    ap.add_argument("--force", action="store_true", help="내용이 같아도 다시 쓴다")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else Path(__file__).resolve().parents[1]
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "trends_today.js"
    now_kst = datetime.datetime.now(KST)

    # 1) Google 트렌드 (필수)
    try:
        google_xml = http_get(GOOGLE_RSS, timeout=20)
        google_items = parse_google(google_xml, now_kst)
    except Exception as e:  # noqa: BLE001
        print("Google 트렌드 RSS 실패: %s" % e, file=sys.stderr)
        return 1
    if not google_items:
        print("Google 트렌드 RSS 에 항목이 없습니다.", file=sys.stderr)
        return 1

    # 2) signal.bz 실시간 검색어 (선택)
    signal_items = []
    signal_note = "건너뜀(--no-signal)"
    if not args.no_signal:
        try:
            raw = http_get(SIGNAL_API, timeout=12)
            signal_items = parse_signal(raw, now_kst)
            signal_note = ("%d개" % len(signal_items)) if signal_items else "응답 형식 이상 → 제외"
        except Exception as e:  # noqa: BLE001
            signal_note = "실패(%s) → 제외" % str(e)[:60]

    payload = build_payload(now_kst, google_items, signal_items)
    js = build_js(payload)

    if not args.quiet:
        print("기준 시각: %s KST" % now_kst.strftime("%Y-%m-%d %H:%M:%S"))
        print("Google 트렌드: %d개 (관련 뉴스 %d건)" % (
            len(google_items), sum(len(x["news"]) for x in google_items)))
        print("signal.bz 실시간 검색어: %s" % signal_note)
        for x in payload["items"]:
            print("  [%s %2d] %s%s  %s" % (
                x["source"][:1].upper(), x["rank"], x["keyword"],
                "  (%s)" % x["traffic"] if x["traffic"] else "", x["timeLabel"]) +
                ("  ↳ 뉴스 %d" % len(x["news"]) if x["news"] else ""))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "trends_today.js")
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

    # 캐시버스터(YYYYMMDDHH) — 데이터 JS 가 갱신되면 trends/index.html 의 ?v= 도 함께
    ver = now_kst.strftime("%Y%m%d%H")
    html_sites = [site] + [Path(x).resolve() for x in args.also_site]
    html_res = []
    if written or args.force:
        for s in html_sites:
            r = update_html_version(s, ver)
            html_res.append("%s:%s" % (s, r))
    if not args.quiet:
        if html_res:
            print("캐시버스터 ?v=%s → %s" % (ver, " / ".join(html_res)))
        if written:
            print("RESULT: updated (%d files)" % written)
        else:
            print("RESULT: unchanged")
    return 0


if __name__ == "__main__":
    sys.exit(main())
