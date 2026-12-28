#!/usr/bin/env python3
"""
육아온 — 공공데이터 수집 도우미 (향후 전체 자동 갱신용)

이 스크립트는 API 키 없이 받을 수 있는 공공데이터(파일데이터·E-Gen)를 내려받는 기능과,
사용자가 무료 data.go.kr OpenAPI 활용신청 키(serviceKey)를 제공하면
전국 단위 오픈API를 일괄 조회할 수 있는 기능을 함께 제공합니다.

사용 예시
---------
  # 1) API 키 없이: data.go.kr 파일데이터 다운로드 (로그인 불필요)
  python3 scripts/fetch_public_data.py file 15036292 --out raw/15036292.csv

  # 2) API 키 없이: E-Gen 달빛어린이병원 / 심야운영약국 / 응급실 (중앙응급의료센터)
  python3 scripts/fetch_public_data.py egen-moonlight --out raw/egen_moonlight.json
  python3 scripts/fetch_public_data.py egen-pharmacy  --out raw/egen_pharmacy.csv
  python3 scripts/fetch_public_data.py egen-er        --out raw/egen_er.json

  # 3) data.go.kr OpenAPI 서비스키가 있을 때 (환경변수 DATA_GO_KR_KEY 또는 --key)
  export DATA_GO_KR_KEY="발급받은_일반_인증키(Decoding)"
  python3 scripts/fetch_public_data.py openapi playground --out raw/playground_openapi.jsonl

주요 data.go.kr OpenAPI 후보 (무료, 활용신청 자동승인)
  · 행정안전부_전국어린이놀이시설정보서비스 (data.go.kr/data/15124519/openapi.do)
        전국 모든 어린이놀이시설의 위치·기본정보(시설명·주소·시설코드) 실시간 제공
  · 행정안전부_전국어린이놀이시설안전검사정보서비스 (data.go.kr/data/15124524/openapi.do)
        놀이시설별 안전검사 이력·합부판정
  · 행정안전부_전국어린이놀이시설표준데이터 (data.go.kr/data/15139210/standard.do)
  · 지자체 파일데이터(키 불필요): 키즈카페·실내놀이터·어린이공원·장난감도서관 등
        data.go.kr/tcs/dss/selectDataSetList.do?dType=FILE&keyword=키즈카페
        위 검색 결과의 데이터셋 번호를 `file` 명령에 넘기면 됩니다.

참고
  - E-Gen(달빛어린이병원·응급실·심야운영약국)은 중앙응급의료센터 공개 조회 화면의
    응답을 그대로 내려받는 방식이며, 인증키가 필요 없습니다. (2026-12 확인)
  - 공개 데이터는 변경될 수 있으니 운영 전 최신 값·공식 안내를 다시 확인하세요.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import ssl
import zipfile

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")
DATA_GO_KR = "https://www.data.go.kr"
E_GEN = "https://www.e-gen.or.kr"


def _req(url, data=None, headers=None, timeout=30):
    h = {"User-Agent": UA}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, data=data, headers=h)
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
        return r.read()


# --------------------------------------------------------------------------------------
# 1) data.go.kr 파일데이터 (로그인·키 없이 다운로드)
# --------------------------------------------------------------------------------------
def fetch_file_dataset(pk: str, out_path: str) -> str:
    """data.go.kr 파일데이터(data/{pk}/fileData.do)를 로그인 없이 내려받습니다."""
    page = _req(f"{DATA_GO_KR}/data/{pk}/fileData.do").decode("utf-8", "ignore")
    m = re.search(
        r"fn_fileDataDown\(\s*'(\d+)'\s*,\s*'([^']+)'\s*,\s*'([^']*)'\s*,\s*'(\d+)'\s*,\s*'(\d+)'\s*\)",
        page)
    if not m:
        raise RuntimeError(f"데이터셋 {pk}: 다운로드 버튼을 찾지 못했습니다(API 전용이거나 화면 구조 변경).")
    data_pk, detail_pk, atch, sn, hist = m.groups()
    body = urllib.parse.urlencode({
        "publicDataPk": data_pk, "publicDataDetailPk": detail_pk, "atchFileId": atch,
        "fileDetailSn": sn, "publicDataTyCode": "PR0051",
    }).encode()
    resp = _req(f"{DATA_GO_KR}/tcs/dss/selectFileDataDownload.do", data=body,
                headers={"Referer": f"{DATA_GO_KR}/data/{pk}/fileData.do"}).decode("utf-8", "ignore")
    j = json.loads(resp)
    if not j.get("status"):
        raise RuntimeError(f"데이터셋 {pk}: 다운로드 요청 실패 - {str(j)[:200]}")
    atch_id = j.get("atchFileId")
    file_sn = j.get("fileDetailSn") or sn
    info = j.get("dataSetFileDetailInfo") or {}
    data_nm = info.get("dataNm") or info.get("publicDataSj") or "dataset"
    limit = _req(f"{DATA_GO_KR}/cmm/cmm/check-limit.json",
                 data=urllib.parse.urlencode({"atchFileId": atch_id, "fileDetailSn": file_sn}).encode(),
                 headers={"Referer": f"{DATA_GO_KR}/data/{pk}/fileData.do"}).decode("utf-8", "ignore")
    try:
        if json.loads(limit).get("needCaptcha"):
            raise RuntimeError("다운로드 횟수 제한으로 captcha 인증이 필요합니다. 잠시 후 다시 시도하세요.")
    except json.JSONDecodeError:
        pass
    q = urllib.parse.urlencode({"atchFileId": atch_id, "fileDetailSn": file_sn, "dataNm": data_nm})
    raw = _req(f"{DATA_GO_KR}/cmm/cmm/fileDownload.do?{q}",
               headers={"Referer": f"{DATA_GO_KR}/data/{pk}/fileData.do"}, timeout=120)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    if raw[:2] == b"PK":
        out_path = os.path.splitext(out_path)[0] + ".zip"
    with open(out_path, "wb") as f:
        f.write(raw)
    return out_path


# --------------------------------------------------------------------------------------
# 2) E-Gen (중앙응급의료센터) — 키 없이 조회
# --------------------------------------------------------------------------------------
EGEN_SIDO = {"서울": 11, "부산": 12, "대구": 13, "인천": 14, "광주": 15, "대전": 16, "울산": 17, "세종": 18,
             "경기": 21, "강원": 22, "충북": 23, "충남": 24, "전북": 25, "전남": 26, "경북": 27, "경남": 28, "제주": 29}


def fetch_egen_moonlight(out_path: str):
    """달빛어린이병원: 시도별 목록 + 기관별 상세(진료시간·진료과목)."""
    result = {}
    for name, code in EGEN_SIDO.items():
        body = urllib.parse.urlencode({"loca": str(code)}).encode()
        arr = None
        for _ in range(5):
            try:
                arr = json.loads(_req(f"{E_GEN}/moonlight/sidoMlEmogList.do", data=body,
                                      headers={"Referer": f"{E_GEN}/moonlight/main.do",
                                               "X-Requested-With": "XMLHttpRequest"}).decode("utf-8", "ignore"))
                break
            except Exception:
                time.sleep(1.5)
        result[name] = arr or []
        time.sleep(0.3)
    # 상세
    details = {}
    for arr in result.values():
        for row in arr:
            code = row.get("EMOGCODE")
            cond = {"emogcode": code, "lat": "", "lon": "", "fromAddress": "", "sidoCode": "", "gugunCode": "",
                    "dongCode": "", "loca": "", "addrhosp": "", "searchType": "", "emogdstr": "", "emogdesc": ""}
            q = urllib.parse.urlencode({"jsonSearchCondition": json.dumps(cond, ensure_ascii=False)})
            page = _req(f"{E_GEN}/moonlight/retrieve_moonlight_info.do?{q}",
                        headers={"Referer": f"{E_GEN}/moonlight/main.do"}).decode("utf-8", "ignore")
            details[code] = page
            time.sleep(0.15)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"list": result, "detail_html": details}, f, ensure_ascii=False)
    return len(details)


def fetch_egen_pharmacy(out_path: str):
    """전국 심야운영약국 목록 CSV (E-Gen 약국 찾기)."""
    raw = _req(f"{E_GEN}/egen/pharmacyList_list_csv.do",
               headers={"Referer": f"{E_GEN}/egen/search_pharmacy.do"}, timeout=60)
    with open(out_path, "wb") as f:
        f.write(raw)
    return len(raw)


def fetch_egen_er(out_path: str, points=None):
    """E-Gen 응급실 찾기: 주요 지점 반경 50km 조회 후 EMOGCODE 기준 중복 제거."""
    points = points or {
        "서울": (37.5665, 126.9780), "인천": (37.456, 126.705), "수원": (37.263, 127.028),
        "고양": (37.658, 126.832), "성남": (37.42, 127.13), "춘천": (37.882, 127.74),
        "강릉": (37.752, 128.876), "청주": (36.642, 127.49), "천안": (36.815, 127.114),
        "세종": (36.48, 127.289), "대전": (36.35, 127.385), "전주": (35.824, 127.148),
        "광주": (35.16, 126.852), "순천": (34.95, 127.487), "대구": (35.87, 128.6),
        "포항": (36.019, 129.343), "창원": (35.228, 128.682), "부산": (35.18, 129.075),
        "울산": (35.539, 129.311), "제주": (33.499, 126.531), "서귀포": (33.254, 126.56),
    }
    merged = {}
    for name, (lat, lon) in points.items():
        data = urllib.parse.urlencode({
            "lat": str(lat), "lon": str(lon), "emoggrdcStr": "", "silson24": "N", "emogdesc": "",
            "radius": "50000", "order": "", "currentPageNum": "1"}).encode()
        for _ in range(3):
            try:
                j = json.loads(_req(f"{E_GEN}/egen/retrieve_emergency_room_list.do", data=data,
                                    headers={"Referer": f"{E_GEN}/egen/search_emergency_room.do",
                                             "X-Requested-With": "XMLHttpRequest"}).decode("utf-8", "ignore"))
                for row in j.get("list", []):
                    if row.get("EMOGCODE"):
                        merged[row["EMOGCODE"]] = row
                break
            except Exception:
                time.sleep(0.5)
        time.sleep(0.25)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(merged, f, ensure_ascii=False)
    return len(merged)


# --------------------------------------------------------------------------------------
# 3) data.go.kr OpenAPI (serviceKey 필요) — 전국 어린이놀이시설 등
# --------------------------------------------------------------------------------------
OPENAPI_ENDPOINTS = {
    # 행정안전부_전국어린이놀이시설정보서비스 (15124519, JSON)
    #   요청변수: serviceKey, pageIndex, recordCountPerPage, returnType=json, instlPlaceCd, pfctNm ...
    "playground": "https://apis.data.go.kr/1741000/pfc3/getPfctInfo3",
    # 건강보험심사평가원_병원정보서비스 (15001698, XML) — dgsbjtCd=11 은 소아청소년과
    "hospital": "https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList",
    # 건강보험심사평가원_약국정보서비스 (15001673, XML)
    "pharmacy": "https://apis.data.go.kr/B551182/pharmacyInfoService/getParmacyBasisList",
    # 행정안전부_전국어린이놀이시설안전검사정보서비스
    "playground-safety": "https://apis.data.go.kr/1661000/ChildPlaygroundSafetyService/getChildPlaygroundSafetyList",
}

# 페이지네이션 파라미터 이름 (놀이시설 API는 pageIndex/recordCountPerPage, HIRA는 pageNo/numOfRows)
OPENAPI_PAGING = {
    "playground": ("pageIndex", "recordCountPerPage"),
    "hospital": ("pageNo", "numOfRows"),
    "pharmacy": ("pageNo", "numOfRows"),
}
OPENAPI_EXTRA = {
    "playground": {"returnType": "json"},
    "hospital": {"dgsbjtCd": "11"},  # 소아청소년과
    "pharmacy": {},
}


def _xml_items(raw: str):
    """HIRA OpenAPI(XML) 응답 → (items, totalCount)."""
    import xml.etree.ElementTree as ET
    root = ET.fromstring(raw)
    header = root.find("header")
    code = header.findtext("resultCode") if header is not None else None
    msg = header.findtext("resultMsg") if header is not None else ""
    if code != "00":
        raise RuntimeError(f"OpenAPI 오류: code={code} {msg[:120]}")
    body = root.find("body")
    total = int(body.findtext("totalCount") or 0)
    items = []
    items_el = body.find("items")
    if items_el is not None:
        for item in items_el.findall("item"):
            items.append({child.tag: (child.text or "") for child in item})
    return items, total


def fetch_openapi(kind: str, service_key: str, out_path: str, max_pages: int = 100, num_rows: int = 1000):
    """data.go.kr OpenAPI를 페이지네이션으로 전부 받아 JSONL로 저장.
    (행안부 놀이시설 API는 JSON, 심평원 병원·약국 API는 XML 응답입니다.)"""
    url_base = OPENAPI_ENDPOINTS[kind]
    page_param, rows_param = OPENAPI_PAGING.get(kind, ("pageNo", "numOfRows"))
    extra = dict(OPENAPI_EXTRA.get(kind, {}))
    with open(out_path, "w", encoding="utf-8") as out:
        total = 0
        for page in range(1, max_pages + 1):
            params = {"serviceKey": service_key, page_param: page, rows_param: num_rows}
            params.update(extra)
            q = urllib.parse.urlencode(params)
            raw = _req(f"{url_base}?{q}", timeout=90).decode("utf-8", "ignore")
            if raw.lstrip().startswith("<"):
                if "ResourceLimitException" in raw:
                    time.sleep(2)
                    continue
                item_list, api_total = _xml_items(raw)
                if not item_list:
                    break
                for it in item_list:
                    out.write(json.dumps(it, ensure_ascii=False) + "\n")
                total += len(item_list)
                if total >= api_total or len(item_list) < num_rows:
                    break
            else:
                try:
                    j = json.loads(raw)
                except json.JSONDecodeError:
                    raise RuntimeError(f"OpenAPI 응답이 JSON도 XML도 아닙니다: {raw[:200]}")
                body = j.get("response", {}).get("body", {})
                items = body.get("items", {})
                item_list = items.get("item", []) if isinstance(items, dict) else items
                if isinstance(item_list, dict):
                    item_list = [item_list]
                if not item_list:
                    break
                for it in item_list:
                    out.write(json.dumps(it, ensure_ascii=False) + "\n")
                total += len(item_list)
                total_page = int(body.get("totalPageCnt") or 0)
                if total_page and page >= total_page:
                    break
                if not total_page and len(item_list) < num_rows:
                    break
            time.sleep(0.2)
    return total


def main():
    ap = argparse.ArgumentParser(description="육아온 공공데이터 수집 도우미")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_file = sub.add_parser("file", help="data.go.kr 파일데이터 다운로드 (키 불필요)")
    p_file.add_argument("pk", help="data.go.kr 데이터셋 번호(예: 15036292)")
    p_file.add_argument("--out", default=None)

    p_moon = sub.add_parser("egen-moonlight", help="E-Gen 달빛어린이병원 목록+상세 HTML")
    p_moon.add_argument("--out", default="raw/egen_moonlight.json")

    p_pharm = sub.add_parser("egen-pharmacy", help="E-Gen 전국 심야운영약국 CSV")
    p_pharm.add_argument("--out", default="raw/egen_pharmacy.csv")

    p_er = sub.add_parser("egen-er", help="E-Gen 응급실 찾기 (전국 주요 거점 반경 50km)")
    p_er.add_argument("--out", default="raw/egen_er.json")

    p_api = sub.add_parser("openapi", help="data.go.kr OpenAPI 일괄 조회 (serviceKey 필요)")
    p_api.add_argument("kind", choices=list(OPENAPI_ENDPOINTS.keys()))
    p_api.add_argument("--key", default=os.environ.get("DATA_GO_KR_KEY", ""))
    p_api.add_argument("--out", default=None)

    args = ap.parse_args()
    if args.cmd == "file":
        out = args.out or f"raw/{args.pk}.dat"
        print("저장:", fetch_file_dataset(args.pk, out))
    elif args.cmd == "egen-moonlight":
        print("문서 수:", fetch_egen_moonlight(args.out), "->", args.out)
    elif args.cmd == "egen-pharmacy":
        print("바이트:", fetch_egen_pharmacy(args.out), "->", args.out)
    elif args.cmd == "egen-er":
        print("기관 수:", fetch_egen_er(args.out), "->", args.out)
    elif args.cmd == "openapi":
        if not args.key:
            print("DATA_GO_KR_KEY(또는 --key)가 필요합니다. data.go.kr에서 무료 활용신청 후 발급받으세요.", file=sys.stderr)
            sys.exit(2)
        out = args.out or f"raw/{args.kind}.jsonl"
        print("레코드 수:", fetch_openapi(args.kind, args.key, out), "->", out)


if __name__ == "__main__":
    main()
