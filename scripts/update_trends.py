#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🔥 요즘 뜨는 검색어·이슈 데이터 갱신 스크립트 (3종: 실시간 · 한국 주요 뉴스 · Google 트렌드)

한국 인기 검색어·주요 뉴스·이슈를 모아 사이트의 `assets/data/trends_today.js`
(window.TRENDS_DATA) 로 저장한다. 저장 순서는 **signal → news → google** 로 고정.

소스 (모두 공개 · 인증키 없음)
  1) signal.bz 실시간 검색어 (API가 내려주는 만큼 — 보통 10개)
     https://api.signal.bz/news/realtime  →  {"top10":[{"rank":1,"keyword":"..."}, ...]}
     · 깔끔한 JSON 으로 응답하면 '실시간 검색어' 소스로 싣고, 실패·차단·형식 이상이면 뺀다.
  2) Google 뉴스 한국 주요 뉴스 (최대 20개)
     https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko
     · 순위 1~20 · 제목(끝에 붙는 " - 언론사" 접미사는 분리해 sourceName 배지로)
     · 원문 링크(link) · pubDate → KST · 한글 제목만 채택
  3) Google 트렌드 한국 「Daily Search Trends」 RSS (한국어만 최대 10개)
     https://trends.google.com/trending/rss?geo=KR
     · 순위(item 순서) · 검색어(title) · 대략 검색량(ht:approx_traffic) · 시각(pubDate → KST)
     · 대표 썸네일(ht:picture) · 관련 뉴스(ht:news_item 1~3건)
     · Google 이 가끔 검색어와 무관한 뉴스(예: 풀럼 대 브라이턴 아래 일본 방위비 기사)를
       붙여 주므로, 뉴스 제목에 검색어 토큰이 하나도 걸리지 않으면 그 기사는 버린다.
     · 검색어·뉴스 제목에 한글(가-힣)이 최소 1자 있으면서 한자(一-龥)·일본어 가나(ぁ-ヿ)·
       태국어(฀-๿)·아랍어(؀-ۿ)·키릴(Ѐ-ӿ)·확장 라틴(À-ỹ 등 베트남어 성조 문자)이
       하나라도 섞여 있으면 즉시 제외한다(순수 한국어 항목만 최대 10건).

각 소스는 실제로 내려주는 만큼 최대 TOP_N(20)개까지 저장한다(Google 트렌드는 최대 10개).
각 소스는 개별 실패해도 나머지 소스는 그대로 저장한다(세 소스 모두 비면 종료코드 1).

모든 카드에는 구글 검색(`https://www.google.com/search?q=...`) · 네이버 검색
(`https://search.naver.com/search.naver?query=...`) 링크를 넣는다.
한국 주요 뉴스 카드는 원문 기사(`articleUrl`) + 네이버 검색(`naverUrl`).

내용이 실제로 바뀌었을 때만 저장하고, 그때 `trends/index.html` 의
`trends_today.js?v=YYYYMMDDHHmm` 캐시버스터도 함께 바꾼다.

기본 사용:
  python3 scripts/update_trends.py

다른 사이트 폴더에도 같은 파일을 써 주려면:
  python3 scripts/update_trends.py --also-site /workspace/kids-info-kr.github.io

옵션:
  --site DIR        사이트 폴더 (기본: 이 스크립트의 상위 폴더)
  --out PATH        출력 JS 경로 (기본: <site>/assets/data/trends_today.js)
  --also-site DIR   같은 데이터·캐시버스터를 함께 갱신할 다른 사이트 폴더 (여러 번 가능)
  --no-signal       signal.bz 실시간 검색어를 쓰지 않는다
  --no-news         Google 뉴스 한국 주요 뉴스를 쓰지 않는다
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
NEWS_RSS = "https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko"
NEWS_PAGE = "https://news.google.com/?hl=ko&gl=KR&ceid=KR:ko"

HEADER = "/* 자동 생성: scripts/update_trends.py — signal.bz 실시간 검색어 + Google 뉴스 한국 주요 뉴스 + Google 트렌드(한국·순수 한국어 최대 10개) 급상승 검색어 */"
NS = {"ht": "https://trends.google.com/trending/rss"}

TOP_N = 20                 # 소스별 최대 항목 수 (실제 내려주는 만큼만 저장)
GOOGLE_KEEP_MAX = 10       # Google 트렌드는 순수 한국어 항목만 최대 10건
NEWS_KEEP_MAX = 3          # 저장해 두는 관련 기사 최대 수 (화면에는 2줄까지 보여 준다)
STOP_TOKENS = {"vs", "v", "and", "the", "of", "in", "on", "for", "to", "a", "an", "대"}
WORD_RE = re.compile(r"[^0-9a-z가-힣]+")
HANGUL_RE = re.compile(r"[가-힣]")
# 한국어 전용 필터: 한글·기본 ASCII 외 외국어 문자가 하나라도 있으면 제외
FOREIGN_SCRIPT_RES = (
    re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]"),              # 한자(중국어)
    re.compile(r"[\u3041-\u30ff]"),                           # 일본어 히라가나·가타카나
    re.compile(r"[\u0e00-\u0e7f]"),                           # 태국어
    re.compile(r"[\u0600-\u06ff\u0750-\u077f]"),             # 아랍어
    re.compile(r"[\u0400-\u04ff]"),                           # 키릴 문자
    re.compile(r"[\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1e00-\u1eff]"),  # 확장 라틴(베트남어 성조 등)
)
PRESS_SUFFIX_RE = re.compile(r"\s+-\s+([^-]{1,40})$")

# 저장 순서 고정: signal → news → google
SOURCE_ORDER = ["signal", "news", "google"]
SOURCE_META = {
    "signal": {
        "id": "signal",
        "label": "실시간 검색어",
        "short": "실시간",
        "emoji": "📈",
        "desc": "signal.bz 실시간 검색어",
        "url": SIGNAL_PAGE,
    },
    "news": {
        "id": "news",
        "label": "한국 주요 뉴스",
        "short": "주요 뉴스",
        "emoji": "📰",
        "desc": "Google 뉴스 한국 주요 뉴스 헤드라인",
        "url": NEWS_PAGE,
    },
    "google": {
        "id": "google",
        "label": "Google 트렌드",
        "short": "Google",
        "emoji": "🔥",
        "desc": "Google 트렌드 한국 · 오늘의 급상승 검색어",
        "url": GOOGLE_PAGE,
    },
}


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


def has_foreign_script(s):
    """한자·일본어 가나·태국어·아랍어·키릴·확장 라틴 문자가 하나라도 있으면 True."""
    return any(rx.search(s or "") for rx in FOREIGN_SCRIPT_RES)


def is_pure_korean(s):
    """한글이 최소 1자 있고 외국어 문자가 섞여 있지 않은 순수 한국어인지."""
    s = clean_text(s)
    return bool(s) and bool(HANGUL_RE.search(s)) and not has_foreign_script(s)


def google_search_url(q):
    return "https://www.google.com/search?q=" + urllib.parse.quote_plus(q)


def naver_search_url(q):
    return "https://search.naver.com/search.naver?query=" + urllib.parse.quote_plus(q)


def search_links(keyword):
    return {
        "googleUrl": google_search_url(keyword),
        "naverUrl": naver_search_url(keyword),
    }


def parse_pubdate(pub_raw, now_kst):
    if pub_raw:
        try:
            return email.utils.parsedate_to_datetime(pub_raw.strip()).astimezone(KST)
        except (TypeError, ValueError):
            return None
    return None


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
        if len(items) >= TOP_N:
            break
    if len(items) < 5:
        return []
    return items


# --------------------------------------------------------------------------- Google 뉴스 한국 주요 뉴스

def split_press(raw_title, src_name):
    """'제목 - 언론사' 에서 언론사 접미사를 떼어 (제목, 언론사) 로 돌려준다."""
    title = raw_title
    press = clean_text(src_name)
    if press and title.endswith(" - " + press):
        title = title[: -(len(press) + 3)].strip()
    else:
        m = PRESS_SUFFIX_RE.search(title)
        if m and (not press or clean_text(m.group(1)) == press):
            title = title[: m.start()].strip()
            press = press or clean_text(m.group(1))
    for tail in (" 홈페이지",):
        if press.endswith(tail):
            press = press[: -len(tail)].strip()
    return clean_text(title), press


def parse_news(xml_bytes, now_kst):
    root = ET.fromstring(xml_bytes)
    items = []
    for it in root.findall("./channel/item"):
        raw_title = clean_text(it.findtext("title"))
        if not raw_title:
            continue
        src_el = it.find("source")
        src_name = clean_text(src_el.text) if (src_el is not None and src_el.text) else ""
        title, press = split_press(raw_title, src_name)
        if not title or not HANGUL_RE.search(title):
            continue  # 한국어 기사만
        link = clean_text(it.findtext("link"))
        if not link.startswith("http"):
            continue
        dt = parse_pubdate(it.findtext("pubDate"), now_kst) or now_kst
        item = {
            "id": "n%d" % (len(items) + 1),
            "source": "news",
            "rank": len(items) + 1,
            "keyword": title,
            "sourceName": press or urllib.parse.urlparse(link).netloc,
            "traffic": "",
            "articleUrl": link,
            "publishedAt": dt.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
            "timeLabel": make_time_label(dt, now_kst),
            "news": [],
            "naverUrl": naver_search_url(title),
        }
        items.append(item)
        if len(items) >= TOP_N:
            break
    return items


# --------------------------------------------------------------------------- Google 트렌드

def parse_google(xml_bytes, now_kst):
    root = ET.fromstring(xml_bytes)
    items = []
    for it in root.findall("./channel/item"):
        keyword = clean_text(it.findtext("title"))
        if not keyword:
            continue
        if not is_pure_korean(keyword):
            continue  # 한글 없는 외국어 검색어(天气·天気·태국어·베트남어 등)는 제외
        traffic = format_traffic(it.findtext("ht:approx_traffic", namespaces=NS))
        dt = parse_pubdate(it.findtext("pubDate"), now_kst) or now_kst

        news = []
        for ni in it.findall("ht:news_item", NS):
            nt = clean_text(ni.findtext("ht:news_item_title", namespaces=NS))
            nu = clean_text(ni.findtext("ht:news_item_url", namespaces=NS))
            ns_ = clean_text(ni.findtext("ht:news_item_source", namespaces=NS))
            if not nt or not nu.startswith("http"):
                continue
            if not is_pure_korean(nt):
                continue  # 외국어 뉴스 제목은 제외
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
        if len(items) >= GOOGLE_KEEP_MAX:
            break
    return items


# --------------------------------------------------------------------------- 저장

def build_payload(now_kst, by_source):
    sources = []
    items = []
    for sid in SOURCE_ORDER:
        arr = by_source.get(sid) or []
        if not arr:
            continue
        sources.append(SOURCE_META[sid])
        items.extend(arr)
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


def strip_volatile(js):
    """updatedAt·generatedAt·updatedLabel 같은 시각 표시만 지워 내용 비교용으로 만든다."""
    return re.sub(r'("updatedAt"|"generatedAt"|"updatedLabel")\s*:\s*"[^"]*"', r"\1: \"\"", js)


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
    ap = argparse.ArgumentParser(description="요즘 뜨는 검색어·이슈 데이터 갱신 (실시간·한국 뉴스·Google 트렌드 3종)")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/trends_today.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 데이터·캐시버스터를 함께 갱신할 다른 사이트 폴더")
    ap.add_argument("--no-signal", action="store_true", help="signal.bz 실시간 검색어를 쓰지 않는다")
    ap.add_argument("--no-news", action="store_true", help="Google 뉴스 한국 주요 뉴스를 쓰지 않는다")
    ap.add_argument("--force", action="store_true", help="내용이 같아도 다시 쓴다")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else Path(__file__).resolve().parents[1]
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "trends_today.js"
    now_kst = datetime.datetime.now(KST)

    by_source = {}

    # 1) signal.bz 실시간 검색어
    if args.no_signal:
        signal_note = "건너뜀(--no-signal)"
    else:
        try:
            raw = http_get(SIGNAL_API, timeout=12)
            by_source["signal"] = parse_signal(raw, now_kst)
            signal_note = ("%d개" % len(by_source["signal"])) if by_source["signal"] else "응답 형식 이상 → 제외"
        except Exception as e:  # noqa: BLE001
            signal_note = "실패(%s) → 제외" % str(e)[:60]

    # 2) Google 뉴스 한국 주요 뉴스
    if args.no_news:
        news_note = "건너뜀(--no-news)"
    else:
        try:
            news_xml = http_get(NEWS_RSS, timeout=20)
            by_source["news"] = parse_news(news_xml, now_kst)
            news_note = ("%d개" % len(by_source["news"])) if by_source["news"] else "항목 없음 → 제외"
        except Exception as e:  # noqa: BLE001
            news_note = "실패(%s) → 제외" % str(e)[:60]

    # 3) Google 트렌드 한국
    try:
        google_xml = http_get(GOOGLE_RSS, timeout=20)
        by_source["google"] = parse_google(google_xml, now_kst)
        google_note = ("%d개" % len(by_source["google"])) if by_source["google"] else "항목 없음 → 제외"
    except Exception as e:  # noqa: BLE001
        google_note = "실패(%s) → 제외" % str(e)[:60]

    if not any(by_source.values()):
        print("모든 소스에서 항목을 얻지 못했습니다: signal=%s / news=%s / google=%s" % (
            signal_note, news_note, google_note), file=sys.stderr)
        return 1

    payload = build_payload(now_kst, by_source)
    js = build_js(payload)

    if not args.quiet:
        print("기준 시각: %s KST" % now_kst.strftime("%Y-%m-%d %H:%M:%S"))
        print("실시간 검색어(signal.bz): %s" % signal_note)
        print("한국 주요 뉴스(Google 뉴스): %s" % news_note)
        print("Google 트렌드(한국): %s (관련 뉴스 %d건)" % (
            google_note, sum(len(x["news"]) for x in (by_source.get("google") or []))))
        for x in payload["items"]:
            extra = ""
            if x["source"] == "news":
                extra = "  [%s]" % x.get("sourceName", "")
            elif x.get("traffic"):
                extra = "  (%s)" % x["traffic"]
            if x.get("news"):
                extra += "  ↳ 뉴스 %d" % len(x["news"])
            print("  [%s %2d] %s%s  %s" % (
                x["source"][:1].upper(), x["rank"], x["keyword"], extra, x["timeLabel"]))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "trends_today.js")
    written = 0
    for t in targets:
        old = t.read_text(encoding="utf-8") if t.is_file() else None
        if old is not None and not args.force and strip_volatile(old) == strip_volatile(js):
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

    # 캐시버스터(YYYYMMDDHHmm) — 데이터 JS 가 갱신되면 trends/index.html 의 ?v= 도 함께
    ver = now_kst.strftime("%Y%m%d%H%M")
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
