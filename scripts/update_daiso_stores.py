#!/usr/bin/env python3
"""🏪 전국 다이소 매장 수집 → assets/data/daiso_stores.js

공식 다이소몰 '매장찾기'(https://prdm.daisomall.co.kr/ms/msb/SCR_MSB_0011?tab=tab3)이
쓰는 공개 API 를 그대로 호출한다(로그인 불필요 · 네이버 호출 없음).

  · 인증: GET  https://prdm.daisomall.co.kr/api/auth/request
          → 본문의 요청 토큰을 AES-128-CBC(key="PRE_AUTH_ENC_KEY", 랜덤 IV) 로 암호화해
            Authorization: Bearer <base64(iv) + base64(ciphertext)>, X-DM-UID 헤더와 함께 보낸다.
  · 조회: POST https://prdm.daisomall.co.kr/api/ms/msg/selStrFinderList
          body {"intCd":"N","geolocationAgrYn":"N","radiusKm":5,"allStrYn":"Y",
                "currentPage":N,"pageSize":500}
          → data.msStrVOList (전국 totalCnt건) · pageSize 500 으로 4페이지면 전수.

저장 형식(compact 배열):
  [strCd, 매장명, 시·도idx, 시·군·구, 주소, 전화, 여는시각HHMM, 닫는시각HHMM, 위도, 경도, 플래그]
  플래그 비트: 1=주차(parkYn) · 2=매장픽업(pkupYn) · 4=장애인 주차구역(dsblParkYn)
  ※ 여는시각==닫는시각(0000~0000)은 24시간 영업.
  ※ 전화 '1522-4400' 은 다이소 매장 대표번호(공식 API 가 모든 지점에 같은 번호를 줄 때).

사용법:
  python3 scripts/update_daiso_stores.py            # API 조회 → JS 생성
  python3 scripts/update_daiso_stores.py --raw x.json  # 저장해 둔 원본 JSON 으로 JS 재생성
"""
import argparse
import base64
import http.cookiejar
import json
import os
import sys
import time
import urllib.error
import urllib.request

from Crypto.Cipher import AES
from Crypto.Util.Padding import pad

UA = ("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131 Mobile Safari/537.36")
BASE = "https://prdm.daisomall.co.kr/api"
REFERER = "https://prdm.daisomall.co.kr/ms/msb/SCR_MSB_0011?tab=tab3"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "assets", "data", "daiso_stores.js"))

# 사이트 공통 지역 id 순서(assets/data/common.js REGIONS 와 동일)
SIDOS = [
    ("seoul", "서울"), ("gyeonggi", "경기"), ("incheon", "인천"), ("gangwon", "강원"),
    ("chungnam", "충남"), ("chungbuk", "충북"), ("daejeon", "대전"), ("sejong", "세종"),
    ("jeonbuk", "전북"), ("jeonnam", "전남"), ("gwangju", "광주"), ("gyeongbuk", "경북"),
    ("gyeongnam", "경남"), ("busan", "부산"), ("daegu", "대구"), ("ulsan", "울산"),
    ("jeju", "제주"),
]
SIDO_IDX = {sid: i for i, (sid, _) in enumerate(SIDOS)}
PREFIX = {
    "서울특별시": "seoul", "경기도": "gyeonggi", "인천광역시": "incheon",
    "강원특별자치도": "gangwon", "충청남도": "chungnam", "충청북도": "chungbuk",
    "대전광역시": "daejeon", "세종특별자치시": "sejong", "전북특별자치도": "jeonbuk",
    "경상북도": "gyeongbuk", "경상남도": "gyeongnam", "부산광역시": "busan",
    "대구광역시": "daegu", "울산광역시": "ulsan", "제주특별자치도": "jeju",
}
GWANGJU_GU = ("동구", "서구", "남구", "북구", "광산구")


def auth_headers(opener):
    req = urllib.request.Request(
        BASE + "/auth/request",
        headers={"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Referer": REFERER},
    )
    r = opener.open(req, timeout=20)
    tok = r.read().decode().strip()
    uid = r.headers.get("x-dm-uid") or ""
    iv = os.urandom(16)
    ct = AES.new(b"PRE_AUTH_ENC_KEY", AES.MODE_CBC, iv).encrypt(pad(tok.encode(), 16))
    f = base64.b64encode(iv).decode() + base64.b64encode(ct).decode()
    return {
        "Authorization": "Bearer " + f, "X-DM-UID": uid,
        "Content-Type": "application/json;charset=UTF-8",
        "Accept": "application/json, text/plain, */*", "User-Agent": UA,
        "Origin": "https://prdm.daisomall.co.kr", "Referer": REFERER,
    }


def fetch_all():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    out, page = [], 1
    while True:
        body = {"intCd": "N", "geolocationAgrYn": "N", "radiusKm": 5, "allStrYn": "Y",
                "currentPage": page, "pageSize": 500}
        req = urllib.request.Request(BASE + "/ms/msg/selStrFinderList",
                                     data=json.dumps(body).encode(),
                                     headers=auth_headers(opener), method="POST")
        try:
            with opener.open(req, timeout=40) as r:
                j = json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            print("HTTP", e.code, e.read().decode()[:300], file=sys.stderr)
            raise
        d = j.get("data") or {}
        lst = d.get("msStrVOList") or []
        total = int(d.get("totalCnt") or 0)
        print("page", page, "got", len(lst), "total", total, flush=True)
        out.extend(lst)
        if len(lst) < 500 or len(out) >= total:
            break
        page += 1
        time.sleep(2.0)  # 공식 사이트에 부담 주지 않도록 간격
    return out


def hhmm(v):
    """'10:00'·'10:'·'00:00' → 1000 같은 HHMM 정수. 비면 None."""
    s = str(v or "").strip()
    if not s:
        return None
    if ":" not in s:
        return None
    h, m = (s.split(":") + ["0"])[:2]
    try:
        hh, mm = int(h), int(m or 0)
    except ValueError:
        return None
    if not (0 <= hh <= 24 and 0 <= mm <= 59):
        return None
    return hh * 100 + mm


def sido_of(addr):
    t = addr.split()
    if not t:
        return None
    if t[0] == "전남광주통합특별시":
        return "gwangju" if len(t) > 1 and t[1] in GWANGJU_GU else "jeonnam"
    return PREFIX.get(t[0])


def sigungu_of(addr, sido):
    t = addr.split()
    if sido == "sejong":
        return "세종특별자치시"
    if len(t) < 2:
        return ""
    if len(t) > 2 and t[1].endswith("시") and t[2].endswith("구"):
        return t[1] + " " + t[2]
    return t[1]


def build(raw, updated_at):
    stores, seen = [], set()
    for x in raw:
        code = str(x.get("strCd") or "").strip()
        if not code or code in seen:
            continue
        seen.add(code)
        name = str(x.get("strNm") or "").strip().lstrip("*").strip()
        addr = " ".join(str(x.get("strAddr") or "").split())
        sid = sido_of(addr)
        if not sid:
            print("skip unknown sido:", name, addr, file=sys.stderr)
            continue
        tel = str(x.get("strTno") or "").strip()
        o, c = hhmm(x.get("opngTime")), hhmm(x.get("clsngTime"))
        if o is None or c is None:
            o = c = None  # 영업시간 확인 필요 (화면에서 '영업시간 확인' 배지)
        lat, lng = x.get("strLttd"), x.get("strLitd")
        try:
            lat, lng = round(float(lat), 6), round(float(lng), 6)
        except (TypeError, ValueError):
            lat = lng = None
        flags = 0
        if x.get("parkYn") == "Y":
            flags |= 1
        if x.get("pkupYn") == "Y":
            flags |= 2
        if x.get("dsblParkYn") == "Y":
            flags |= 4
        stores.append([code, name, SIDO_IDX[sid], sigungu_of(addr, sid), addr, tel,
                       o, c, lat, lng, flags])
    stores.sort(key=lambda r: (r[2], r[1], r[0]))
    return stores


def write_js(stores, updated_at):
    lines = [
        "/* 🏪 전국 다이소 매장 — 다이소몰 공식 매장찾기 API(daisomall.co.kr) %s 조회 · %d곳" % (updated_at, len(stores)),
        "   항목: [매장코드, 매장명, 시·도idx, 시·군·구, 주소, 전화, 여는시각HHMM, 닫는시각HHMM, 위도, 경도, 플래그]",
        "   플래그: 1=주차 · 2=매장픽업 · 4=장애인 주차구역 · 여는시각==닫는시각(0000~0000)은 24시간 영업",
        "   ※ 전화 '1522-4400'은 다이소 매장 대표번호 · 영업 상태(영업 중/종료)는 이 시각으로 화면에서 실시간 판정 */",
    ]
    sidos_js = ",".join('["%s","%s"]' % s for s in SIDOS)
    lines.append('window.DAISO_STORES = {')
    lines.append(' "updatedAt": "%s",' % updated_at)
    lines.append(' "source": "다이소몰 공식 매장찾기(daisomall.co.kr) %s 조회",' % updated_at)
    lines.append(' "sidos": [%s],' % sidos_js)
    lines.append(' "stores": [')
    body = []
    for r in stores:
        body.append("  " + json.dumps(r, ensure_ascii=False, separators=(",", ":")))
    lines.append(",\n".join(body))
    lines.append(" ]")
    lines.append("};")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("wrote", OUT, os.path.getsize(OUT), "bytes,", len(stores), "stores")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", help="저장해 둔 API 원본 JSON(list)으로 JS 만 다시 생성")
    ap.add_argument("--date", default=time.strftime("%Y-%m-%d", time.localtime()))
    args = ap.parse_args()
    if args.raw:
        raw = json.load(open(args.raw, encoding="utf-8"))
    else:
        raw = fetch_all()
        raw_path = os.path.join(HERE, "..", "..", "tmp-work", "daiso", "stores_raw.json")
        if os.path.isdir(os.path.dirname(raw_path)):
            json.dump(raw, open(raw_path, "w", encoding="utf-8"), ensure_ascii=False)
    stores = build(raw, args.date)
    write_js(stores, args.date)


if __name__ == "__main__":
    main()
