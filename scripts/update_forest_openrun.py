#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🌲 전국 자연휴양림 오픈런 달력 데이터 갱신 스크립트

숲나들e 「휴양림별 예약정책안내」 + 「추첨 이용안내」 + 전국휴양림표준데이터(15013111) 를 모아
사이트의 `assets/data/forest_openrun.js` (window.FOREST_OPENRUN) 로 저장한다.

출처 (모두 공개 페이지 · 인증키 필요 없음)
  1) 숲나들e 「휴양림별 예약정책안내」 — 국립·공립·사립 185곳의 구분/권역/시군구/휴양림명,
     객실·야영장·대기 여부, 선착순 규칙(6주 수요일 / 익월말 매월 N일), 추첨제, 우선예약
     https://foresttrip.go.kr/pot/cc/bb/selectFripRsrvtPolcyView.do?hmpgId=FRIP&menuId=002001
  2) 숲나들e 「추첨 이용안내」 — 국립 주말추첨제 일정(매월 4일 09시 신청 ~ 9일 18시 마감,
     10일 16시 발표, 15일 09시 미당첨·미결제분 선착순 개시)
     https://www.foresttrip.go.kr/rep/drlts/drltsUseGdnc.do?hmpgId=FRIP
  3) 숲나들e 휴양림별 정보(selectMapInfo.do) — 주소·전화·위도·경도, 숲나들e 휴양림 페이지(hmpgId)
     (정책표에 없는 국립휴양림 위치·연락처를 채우는 데 쓴다)
  4) 공공데이터포털 전국휴양림표준데이터(15013111) — 이름·지역 매칭으로 주소·전화·위도/경도·
     입장료·홈페이지 보강 (https://www.data.go.kr/data/15013111/standard.do)

기본 사용:
  python3 scripts/update_forest_openrun.py
  python3 scripts/update_forest_openrun.py --also-site /workspace/kids-info-kr.github.io

옵션:
  --cache-dir DIR   받아 온 원본을 DIR 에 저장하고, 다시 실행할 때는 그 파일을 쓴다(--refresh 로 새로 받기)
  --refresh         캐시를 무시하고 다시 받는다
  --force           내용이 그대로여도 파일을 다시 쓴다(기본: 바뀐 게 없으면 건드리지 않음)
  --quiet
"""
import argparse
import datetime
import gzip
import http.cookiejar
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
HEADER = "/* 자동 생성: scripts/update_forest_openrun.py — 숲나들e 「휴양림별 예약정책안내」·「추첨 이용안내」 + 공공데이터포털 전국휴양림표준데이터(15013111) */"

POLICY_URL = "https://foresttrip.go.kr/pot/cc/bb/selectFripRsrvtPolcyView.do?hmpgId=FRIP&menuId=002001"
LOTTERY_URL = "https://www.foresttrip.go.kr/rep/drlts/drltsUseGdnc.do?hmpgId=FRIP"
FOREST_MAIN = "https://www.foresttrip.go.kr/main.do"
FOREST_INDV = "https://www.foresttrip.go.kr/indvz/main.do?hmpgId=%s"
LOTTERY_WKND_URL = "https://www.foresttrip.go.kr/rep/drlts/wknd/drltsMain.do?hmpgId=FRIP&menuId=001003001"
LOTTERY_MONTH_URL = "https://www.foresttrip.go.kr/rep/drlts/month/drltsMain.do?hmpgId=FRIP&menuId=001003002"
LOTTERY_GUIDE_URL = LOTTERY_URL + "&menuId=001003004"
STD_PAGE = "https://www.data.go.kr/data/15013111/standard.do"
STD_PK = "15013111"

# 정책표의 권역(숲나들e 지역) 9종 — 표에 나오는 순서 그대로
REGIONS = ["서울인천경기", "강원", "충북", "대전충남", "전북", "전남광주", "대구경북", "부산경남", "제주"]
REGION_LABELS = {
    "서울인천경기": "서울·인천·경기",
    "강원": "강원",
    "충북": "충북",
    "대전충남": "대전·충남",
    "전북": "전북",
    "전남광주": "전남·광주",
    "대구경북": "대구·경북",
    "부산경남": "부산·경남",
    "제주": "제주",
}

# JS Date.getDay() 와 같은 번호 (일=0 … 토=6)
WD_JS = {"일": 0, "월": 1, "화": 2, "수": 3, "목": 4, "금": 5, "토": 6}
WD_KO = ["일", "월", "화", "수", "목", "금", "토"]

SIDO_NORM = {
    "서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천",
    "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종",
    "경기도": "경기", "강원특별자치도": "강원", "강원도": "강원", "충청북도": "충북",
    "충청남도": "충남", "전북특별자치도": "전북", "전라북도": "전북",
    "전남광주통합특별시": "전남", "전라남도": "전남", "경상북도": "경북", "경상남도": "경남",
    "제주특별자치도": "제주",
    "서울": "서울", "부산": "부산", "대구": "대구", "인천": "인천", "광주": "광주",
    "대전": "대전", "울산": "울산", "세종": "세종", "경기": "경기", "강원": "강원",
    "충북": "충북", "충남": "충남", "전북": "전북", "전남": "전남", "경북": "경북",
    "경남": "경남", "제주": "제주",
}

# 국립 주말추첨제 (숲나들e 「추첨 이용안내」 그대로)
WEEKEND_LOTTERY = {
    "key": "weekend",
    "label": "국립 주말 추첨",
    "target": "국립 47곳 (아세안휴양림 제외)",
    "desc": "다음 달 금요일·토요일·법정 공휴일 전날 숙박분",
    "applyStart": {"day": 4, "hour": 9, "label": "추첨 신청 시작"},
    "applyEnd": {"day": 9, "hour": 18, "label": "추첨 신청 마감"},
    "announce": {"day": 10, "hour": 16, "label": "추첨 발표"},
    "leftover": {"day": 15, "hour": 9, "label": "미당첨·미결제분 선착순 오픈"},
    "url": LOTTERY_WKND_URL,
    "guideUrl": LOTTERY_GUIDE_URL,
}
MONTH_LOTTERY = {
    "key": "month",
    "label": "공립 월 추첨",
    "target": "공립 휴양림 일부",
    "desc": "다음 달 1일~말일 숙박분 · 신청 기간은 개별 휴양림 정책에 따름",
    "url": LOTTERY_MONTH_URL,
}


# --------------------------------------------------------------------------- HTTP

def make_opener():
    cj = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    op.addheaders = [("User-Agent", UA), ("Accept-Language", "ko-KR,ko;q=0.9")]
    return op


def read_body(resp):
    d = resp.read()
    if resp.headers.get("Content-Encoding") == "gzip":
        try:
            d = gzip.decompress(d)
        except Exception:
            pass
    return d.decode("utf-8", "replace")


def http_get(op, url, referer=None, ajax=False, tries=3):
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": UA, "Referer": referer or "https://www.foresttrip.go.kr/main.do"}
            if ajax:
                h["X-Requested-With"] = "XMLHttpRequest"
                h["X-Ajax-call"] = "true"
            req = urllib.request.Request(url, headers=h)
            with op.open(req, timeout=45) as r:
                return read_body(r)
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5 * (i + 1))
    raise SystemExit("요청 실패: %s (%s)" % (url.split("?")[0], last))


def http_post(op, url, data, referer=None, tries=3):
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": UA, "Referer": referer or "https://www.foresttrip.go.kr/main.do",
                 "X-Requested-With": "XMLHttpRequest",
                 "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"}
            req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(), headers=h)
            with op.open(req, timeout=45) as r:
                return read_body(r)
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5 * (i + 1))
    raise SystemExit("요청 실패: %s (%s)" % (url.split("?")[0], last))


# --------------------------------------------------------------------------- 1) 정책표 파싱

class _PolicyTableParser(HTMLParser):
    """id="dayListTable" 표를 rowspan/colspan 펼친 격자로 읽는다."""

    def __init__(self):
        super().__init__()
        self.in_table = False
        self.depth = 0
        self.in_tbody = False
        self.rows = []
        self.cur = None
        self.cell = None
        self.buf = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table":
            if not self.in_table and a.get("id") == "dayListTable":
                self.in_table = True
                self.depth = 1
            elif self.in_table:
                self.depth += 1
        if not self.in_table:
            return
        if tag == "tbody":
            self.in_tbody = True
        if tag in ("th", "td"):
            try:
                rs = int(a.get("rowspan") or 1)
            except ValueError:
                rs = 1
            try:
                cs = int(a.get("colspan") or 1)
            except ValueError:
                cs = 1
            self.cell = {"rowspan": rs, "colspan": cs, "text": ""}
            self.buf = []
        if tag == "br" and self.buf is not None:
            self.buf.append(" ")

    def handle_data(self, data):
        if self.in_table and self.buf is not None:
            self.buf.append(data)

    def handle_endtag(self, tag):
        if not self.in_table:
            return
        if tag in ("th", "td") and self.cell is not None:
            txt = re.sub(r"\s+", " ", "".join(self.buf or [])).strip()
            self.cell["text"] = txt
            if self.cur is None:
                self.cur = []
            self.cur.append(self.cell)
            self.cell = None
            self.buf = None
        if tag == "tr":
            if self.cur is not None and self.in_tbody:
                self.rows.append(self.cur)
            self.cur = None
        if tag == "tbody":
            self.in_tbody = False
        if tag == "table":
            self.depth -= 1
            if self.depth == 0:
                self.in_table = False


def parse_policy_html(html):
    p = _PolicyTableParser()
    p.feed(html)
    grid = []
    carry = {}
    for r in p.rows:
        out = []
        col = 0
        ci = 0
        while ci < len(r) or any(v[0] > 0 for v in carry.values()):
            if col in carry and carry[col][0] > 0:
                left, ctext = carry[col]
                out.append(ctext)
                if left - 1 > 0:
                    carry[col] = (left - 1, ctext)
                else:
                    del carry[col]
                col += 1
                continue
            if ci >= len(r):
                break
            c = r[ci]
            ci += 1
            for k in range(c["colspan"]):
                out.append(c["text"])
                if c["rowspan"] > 1:
                    carry[col + k] = (c["rowspan"] - 1, c["text"])
                col += 1
        grid.append(out)
    rows = []
    for g in grid:
        if len(g) < 11:
            continue
        if not g[0] or not g[3]:
            continue
        rows.append({
            "kind": g[0],            # 국립 / 공립 / 사립
            "region": g[1],          # 권역
            "district": g[2],        # 시군구
            "name": g[3],            # 휴양림명
            "room": g[4],            # 객실 O/X
            "camp": g[5],            # 야영장 O/X
            "wait": g[6],            # 대기 O/X
            "rule6w": g[7],          # 선착순 6주(수요일)
            "ruleMonthly": g[8],     # 선착순 익월말
            "lottery": g[9],         # 추첨제 대상
            "priority": g[10],       # 우선예약
        })
    return rows


# --------------------------------------------------------------------------- 2) 숲나들e 기관(휴양림) 목록

def _norm(s):
    s = unicodedata.normalize("NFKC", str(s or ""))
    s = re.sub(r"\([^)]*\)", "", s)
    s = re.sub(r"[\s\-_·.,/]", "", s)
    return s


def fetch_instt_list(op):
    main = http_get(op, FOREST_MAIN)
    m = re.search(r"selectInsttListForSearch\.do\?_csrf=([a-z0-9\-]+)", main)
    if not m:
        raise SystemExit("숲나들e main.do 에서 csrf 토큰을 찾지 못했습니다.")
    csrf = m.group(1)
    sido_json = http_get(op, "https://www.foresttrip.go.kr/rep/or/selectSiDoList.do?_csrf=" + csrf,
                         referer=FOREST_MAIN, ajax=True)
    sidos = json.loads(sido_json)
    out = []
    for s in sidos:
        code = s.get("arcd") or s.get("detailCode")
        txt = http_get(op, "https://www.foresttrip.go.kr/rep/or/selectInsttListForSearch.do?_csrf=%s&srchSido=%s" % (csrf, code),
                       referer=FOREST_MAIN, ajax=True)
        for it in (json.loads(txt).get("insttList") or []):
            nm = (it.get("insttNm") or "").strip()
            mm = re.match(r"^\(([^)]+)\)(.*)$", nm)
            out.append({
                "sidoCode": str(code),
                "insttId": it.get("insttId"),
                "insttNm": nm,
                "district": (mm.group(1).strip() if mm else ""),
                "name": (mm.group(2).strip() if mm else nm),
                "tpc": it.get("insttTpCd"),
            })
        time.sleep(0.1)
    return out


def match_instt(policy_rows, instt):
    kindmap = {"01": "국립", "02": "공립", "04": "사립"}
    by_name = {}
    for i, r in enumerate(instt):
        by_name.setdefault(_norm(r["name"]), []).append(i)
    matched = 0
    for row in policy_rows:
        n = _norm(row["name"])
        cand = list(by_name.get(n, []))
        if not cand:
            cand = [i for i, r in enumerate(instt) if n and (n in _norm(r["name"]) or _norm(r["name"]) in n)]
        cand = [i for i in cand if kindmap.get(instt[i]["tpc"]) == row["kind"]]
        if len(cand) > 1:
            c2 = [i for i in cand if _norm(instt[i]["district"]) == _norm(row["district"])]
            if c2:
                cand = c2
        if len(cand) == 1:
            it = instt[cand[0]]
            row["insttId"] = it["insttId"]
            row["insttDistrict"] = it["district"]
            matched += 1
        else:
            row["insttId"] = ""
    return matched


# --------------------------------------------------------------------------- 3) 전국휴양림표준데이터 (data.go.kr 15013111)

def fetch_std_data(op):
    """data.go.kr 표준데이터 미리보기 API 로 전국휴양림표준데이터 전체 행을 받아 온다 (인증키 불필요)."""
    http_get(op, STD_PAGE, referer="https://www.data.go.kr/")
    col_txt = http_get(op, "https://www.data.go.kr/download/columList.json?pk=%s&ext=xls" % STD_PK,
                       referer=STD_PAGE, ajax=True)
    col = json.loads(col_txt)
    t = col["tableVO"]
    params = [
        ("publicDataPk", STD_PK),
        ("totalCount", str(col.get("totalCount") or 0)),
        ("svcTableNm", t["svcTableNm"]),
        ("perPage", "10000"),
        ("page", "1"),
    ]
    for c in t["colNmList"]:
        params.append(("colNmList", c))
    url = "https://www.data.go.kr/download/standard.json?" + urllib.parse.urlencode(params)
    data = json.loads(http_get(op, url, referer=STD_PAGE, ajax=True))
    return data if isinstance(data, list) else []


def match_std(policy_rows, std):
    def n2(s):
        s = _norm(s)
        return re.sub(r"^국립", "", s)

    stdn = [n2(r.get("RCRFRST_NM") or "") for r in std]
    for row in policy_rows:
        n = n2(row["name"])
        cand = [i for i, x in enumerate(stdn) if x == n]
        if not cand:
            cand = [i for i, x in enumerate(stdn) if n and (n in x or x in n)]
        if len(cand) > 1:
            key = row["district"].split()[0][:2]
            c2 = [i for i in cand if key and key in (std[i].get("RDNMADR") or "")]
            if c2:
                cand = c2
        if len(cand) == 1:
            row["_std"] = std[cand[0]]
        else:
            row["_std"] = None


# --------------------------------------------------------------------------- 4) 숲나들e 휴양림별 정보 (주소·전화·좌표)

def fetch_mapinfo(op, instt):
    """selectMapInfo.do — hmpgId 별 주소·전화·위도/경도. csrf 는 한 번 받아 재사용한다."""
    html = http_get(op, FOREST_INDV % instt[0]["insttId"])
    m = re.search(r"selectMapInfo\.do\?_csrf=([a-z0-9\-]+)", html)
    if not m:
        raise SystemExit("숲나들e 휴양림 페이지에서 csrf 토큰을 찾지 못했습니다.")
    csrf = m.group(1)
    out = {}
    for i, r in enumerate(instt):
        txt = http_post(op, "https://www.foresttrip.go.kr/com/sub/selectMapInfo.do?_csrf=" + csrf,
                        {"insttId": r["insttId"]}, referer=FOREST_INDV % r["insttId"])
        try:
            res = (json.loads(txt) or {}).get("result") or {}
        except Exception:
            res = {}
        out[r["insttId"]] = {k: res.get(k) for k in
                             ("insttId", "insttNm", "insttLttd", "insttLngtd", "insttTlno",
                              "roadNmAddr", "ltnoAddr", "ltnoDtadd", "roadNmDtadd", "ltnoZipcd",
                              "insttTpcd", "ncnmNm")}
        time.sleep(0.08)
    return out


# --------------------------------------------------------------------------- 규칙 문장 만들기

def _minutes_from_hour_cell(txt):
    m = re.search(r"(\d+)\s*시", txt)
    return int(m.group(1)) if m else 9


def parse_rule(row):
    """정책표의 선착순 두 칸(6주 / 익월말)을 구조화한다. 표에 적힌 말 외에는 지어내지 않는다."""
    r6 = (row.get("rule6w") or "").strip()
    rm = (row.get("ruleMonthly") or "").strip()
    if r6.upper().startswith("O"):
        hour = _minutes_from_hour_cell(r6)
        m = re.search(r"(월|화|수|목|금|토|일)요일", r6)
        wdk = m.group(1) if m else "수"  # 칸 제목이 '6주 (수요일)' 이라 요일이 없으면 수요일
        m = re.search(r"\(\s*(\d+)\s*주\s*\)", r6)
        weeks = int(m.group(1)) if m else 6  # 칸 제목의 '6주'
        wd = WD_JS[wdk]
        return {
            "ruleType": "weekly",
            "weekday": wd,
            "hour": hour,
            "minute": 0,
            "weeks": weeks,
            "monthDay": None,
            "openRuleText": "매주 %s요일 %02d:00 오픈 · %d주치" % (wdk, hour, weeks),
            "rawRule": r6,
        }
    if rm:
        m = re.search(r"매월\s*(\d+)\s*일\s*(\d+)\s*시", rm)
        if not m:
            raise SystemExit("해석할 수 없는 익월말 규칙: %r (%s)" % (rm, row["name"]))
        day = int(m.group(1))
        hour = int(m.group(2))
        return {
            "ruleType": "monthly",
            "weekday": None,
            "hour": hour,
            "minute": 0,
            "weeks": None,
            "monthDay": day,
            "openRuleText": "매월 %d일 %02d:00 오픈" % (day, hour),
            "rawRule": rm,
        }
    return None


def _split_tags(s):
    return [x.strip() for x in re.split(r"[,/]", str(s or "")) if x.strip()]


def _sido_of(addr, ctprvn):
    if ctprvn:
        k = str(ctprvn).strip()
        if k in SIDO_NORM:
            return SIDO_NORM[k]
    a = str(addr or "").strip()
    if a:
        first = a.split()[0]
        if first in SIDO_NORM:
            return SIDO_NORM[first]
    return ""


def _num(v, nd=6):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f == 0:
        return None
    return round(f, nd)


def build_payload(policy_rows, mapinfo, now_kst):
    forests = []
    for row in policy_rows:
        rule = parse_rule(row)
        if not rule:
            raise SystemExit("선착순 규칙이 비어 있음: %s" % row["name"])
        std = row.get("_std") or {}
        mi = mapinfo.get(row.get("insttId") or "", {}) or {}
        addr = (std.get("RDNMADR") or "").strip() or (mi.get("roadNmAddr") or "").strip()
        if mi.get("roadNmDtadd") and addr and str(mi["roadNmDtadd"]).strip() not in addr:
            addr = (addr + " " + str(mi["roadNmDtadd"]).strip()).strip()
        phone = (std.get("TELEPHONE_NUMBER") or "").strip() or (mi.get("insttTlno") or "").strip()
        lat = _num(std.get("LATITUDE")) or _num(mi.get("insttLttd"))
        lng = _num(std.get("LONGITUDE")) or _num(mi.get("insttLngtd"))
        homepage = (std.get("HOMEPAGE_URL") or "").strip()
        if homepage and not homepage.startswith("http"):
            homepage = "http://" + homepage
        lt = _split_tags(row.get("lottery"))
        pr = _split_tags(row.get("priority"))
        weekend = row["kind"] == "국립" and ("주말" in lt) and ("아세안" not in row["name"])
        item = {
            "id": row.get("insttId") or "",
            "name": row["name"],
            "kind": row["kind"],
            "region": row["region"],
            "district": row["district"],
            "sido": _sido_of(addr, std.get("CTPRVN_NM")),
            "room": row["room"].upper() == "O",
            "camp": row["camp"].upper() == "O",
            "wait": row["wait"].upper() == "O",
            "ruleType": rule["ruleType"],
            "weekday": rule["weekday"],
            "hour": rule["hour"],
            "minute": rule["minute"],
            "weeks": rule["weeks"],
            "monthDay": rule["monthDay"],
            "openRuleText": rule["openRuleText"],
            "rawRule": rule["rawRule"],
            "lottery": row.get("lottery") or "",
            "lotteryTags": lt,
            "lotteryWeekend": weekend,
            "priority": row.get("priority") or "",
            "priorityTags": pr,
            "url": FOREST_INDV % row["insttId"] if row.get("insttId") else "",
            "addr": addr,
            "phone": phone,
            "lat": lat,
            "lng": lng,
            "admfee": (std.get("ADMFEE") or "").strip(),
            "homepage": homepage,
            "stdName": (std.get("RCRFRST_NM") or "").strip(),
        }
        forests.append(item)

    # 정렬: 권역 순서 → 시군구 → 이름
    rorder = {r: i for i, r in enumerate(REGIONS)}
    forests.sort(key=lambda x: (rorder.get(x["region"], 99), x["district"], x["name"]))

    kinds = Counter(f["kind"] for f in forests)
    rtypes = Counter(f["ruleType"] for f in forests)
    return {
        "generatedAt": now_kst.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "sources": [
            {"name": "숲나들e 휴양림별 예약정책안내", "url": POLICY_URL},
            {"name": "숲나들e 추첨 이용안내", "url": LOTTERY_URL + "&menuId=001003004"},
            {"name": "공공데이터포털 전국휴양림표준데이터(15013111)", "url": STD_PAGE},
        ],
        "regions": [{"id": r, "label": REGION_LABELS[r]} for r in REGIONS],
        "lottery": {"weekend": WEEKEND_LOTTERY, "month": MONTH_LOTTERY},
        "counts": {"total": len(forests), "kinds": dict(kinds), "ruleTypes": dict(rtypes),
                   "weekendLottery": sum(1 for f in forests if f["lotteryWeekend"])},
        "forests": forests,
    }


def build_js(payload):
    out = [HEADER, "window.FOREST_OPENRUN = {"]
    for k in ("generatedAt", "sources", "regions", "lottery", "counts"):
        out.append("  %s: %s," % (json.dumps(k), json.dumps(payload[k], ensure_ascii=False, separators=(",", ":"))))
    out.append("  forests: [")
    for f in payload["forests"]:
        out.append("    " + json.dumps(f, ensure_ascii=False, separators=(",", ":")) + ",")
    out.append("  ]")
    out.append("};")
    out.append("")
    return "\n".join(out)


def strip_generated_at(js):
    return re.sub(r'^\s*"generatedAt": .*$', "", js, flags=re.M)


# --------------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description="🌲 전국 자연휴양림 오픈런 달력 데이터 갱신")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/forest_openrun.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 결과를 복사할 다른 사이트 폴더 (예: /workspace/kids-info-kr.github.io)")
    ap.add_argument("--cache-dir", help="받아 온 원본을 저장/재사용할 폴더")
    ap.add_argument("--refresh", action="store_true", help="캐시를 무시하고 다시 받는다")
    ap.add_argument("--force", action="store_true", help="내용이 그대로여도 파일을 다시 쓴다")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else Path(__file__).resolve().parents[1]
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "forest_openrun.js"
    cache = Path(args.cache_dir).resolve() if args.cache_dir else None
    if cache:
        cache.mkdir(parents=True, exist_ok=True)

    def cached(name, fn):
        p = cache / name if cache else None
        if p and p.is_file() and not args.refresh:
            return p.read_text(encoding="utf-8")
        txt = fn()
        if p:
            p.write_text(txt, encoding="utf-8")
        return txt

    op = make_opener()

    policy_html = cached("policy.html", lambda: http_get(op, POLICY_URL))
    policy_rows = parse_policy_html(policy_html)
    if len(policy_rows) < 100:
        raise SystemExit("정책표 행이 너무 적습니다 (%d행) — 페이지 구조가 바뀌었을 수 있습니다." % len(policy_rows))

    instt = json.loads(cached("instt_list.json", lambda: json.dumps(fetch_instt_list(op), ensure_ascii=False)))
    matched_instt = match_instt(policy_rows, instt)

    std = json.loads(cached("std_standard.json", lambda: json.dumps(fetch_std_data(op), ensure_ascii=False)))
    match_std(policy_rows, std)

    ids_needed = [r["insttId"] for r in policy_rows if r.get("insttId")]
    mapinfo = json.loads(cached("mapinfo.json", lambda: json.dumps(fetch_mapinfo(op, instt), ensure_ascii=False)))

    kst = datetime.timezone(datetime.timedelta(hours=9))
    now_kst = datetime.datetime.now(kst)
    payload = build_payload(policy_rows, mapinfo, now_kst)
    js = build_js(payload)

    if not args.quiet:
        c = payload["counts"]
        print("정책표 %d곳 (국립 %d · 공립 %d · 사립 %d)" % (
            c["total"], c["kinds"].get("국립", 0), c["kinds"].get("공립", 0), c["kinds"].get("사립", 0)))
        print("  숲나들e 기관 매칭 %d/%d · 표준데이터 매칭 %d/%d · 주소 %d · 전화 %d · 좌표 %d" % (
            matched_instt, len(policy_rows),
            sum(1 for r in policy_rows if r.get("_std")), len(policy_rows),
            sum(1 for f in payload["forests"] if f["addr"]),
            sum(1 for f in payload["forests"] if f["phone"]),
            sum(1 for f in payload["forests"] if f["lat"] and f["lng"])))
        print("  선착순 규칙: 매주 %d · 매월 %d · 국립 주말 추첨 %d곳" % (
            c["ruleTypes"].get("weekly", 0), c["ruleTypes"].get("monthly", 0), c["weekendLottery"]))

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "forest_openrun.js")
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
        print("RESULT: updated (%d files)" % written if written else "RESULT: unchanged")


if __name__ == "__main__":
    main()
