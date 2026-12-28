#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🌦️ 기상청 공식 API(15084084) 날씨 실황·초단기예보 갱신 스크립트

공공데이터포털 기상청 단기예보 조회서비스(15084084)
`VilageFcstInfoService_2.0`의
  · 초단기실황 `getUltraSrtNcst` — 현재 기온(T1H)·습도(REH)·풍속(WSD)·1시간 강수량(RN1)·강수형태(PTY)
  · 초단기예보 `getUltraSrtFcst` — 앞으로 6시간 강수형태(PTY)·강수량(RN1)·하늘상태(SKY)·기온
를 전국 17개 시·도 대표 지점 + 충남 서산시(총 18곳)에 대해 호출해
`assets/data/weather_kma.js` (`window.WEATHER_KMA = { updatedAt, regions: { ... } }`)로 저장한다.

기본 사용:
  python3 scripts/update_weather_kma.py

다른 사이트 폴더에도 같은 파일을 써 주려면:
  python3 scripts/update_weather_kma.py --also-site /workspace/kids-info-kr.github.io

서비스 키(serviceKey)는 아래 순서로 찾고 **값은 절대 출력·저장하지 않는다**:
  1. --key 인자
  2. 환경변수 DATA_GO_KR_KEY
  3. --key-file 파일 (KEY = "..." 파이썬 파일 또는 키 한 줄짜리 텍스트 파일)
  4. 워크스페이스의 기존 수집 스크립트 (public-data-work/*.py 의 KEY = "...")
  5. 사이트 폴더의 .data_go_kr_key 텍스트 파일, ~/.config/data_go_kr_key

API 응답 규칙:
  · getUltraSrtNcst: 초단기실황 발표시각 매시 정각, 제공은 매시 45분 이후(안전하게 45분 기준).
  · getUltraSrtFcst: 초단기예보 발표시각 매시 30분, 제공은 매시 45분 이후.
  · PTY: 0 없음, 1 비, 2 비/눈, 3 눈, 5 빗방울, 6 빗방울·눈날림, 7 눈날림
  · SKY: 1 맑음, 3 구름많음, 4 흐림
  · 방금 활용신청한 키가 아직 전파 중이면(30 SERVICE_KEY_IS_NOT_REGISTERED_ERROR)
    15초 간격으로 다시 시도한다. 끝내 실패하면 기존 파일을 덮어쓰지 않고 실패로 끝난다.
  · 위경도 → 기상청 LCC 격자(nx, ny) 변환식을 내장한다(서산 36.7849,126.4503 → 51,110).
"""
from __future__ import annotations

import argparse
import datetime
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE_URL = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/"
EP_NCST = "getUltraSrtNcst"
EP_FCST = "getUltraSrtFcst"
UA = "KidsInfo-weatherkma/1.0 (+https://kids-info-kr.github.io/)"
HEADER = "/* 자동 생성: scripts/update_weather_kma.py — 기상청 단기예보 조회서비스(15084084) 초단기실황·초단기예보 */"
SOURCE = "기상청 단기예보 조회서비스 (공공데이터포털 15084084)"
SOURCE_URL = "https://www.data.go.kr/data/15084084/openapi.do"
KST = datetime.timezone(datetime.timedelta(hours=9))

# 17개 시·도 대표 지점 + 충남 서산시 (weather.js 의 REGIONS id·좌표와 동일)
LOCATIONS = [
    ("seoul",     "서울",        37.5665, 126.9780),
    ("busan",     "부산",        35.1796, 129.0756),
    ("daegu",     "대구",        35.8714, 128.6014),
    ("incheon",   "인천",        37.4563, 126.7052),
    ("gwangju",   "광주",        35.1595, 126.8526),
    ("daejeon",   "대전",        36.3504, 127.3845),
    ("ulsan",     "울산",        35.5384, 129.3114),
    ("sejong",    "세종",        36.4800, 127.2890),
    ("gyeonggi",  "경기",        37.4138, 127.5183),
    ("gangwon",   "강원",        37.8813, 127.7298),
    ("chungbuk",  "충북",        36.6424, 127.4890),
    ("chungnam",  "충남",        36.6010, 126.6608),
    ("jeonbuk",   "전북",        35.8242, 127.1480),
    ("jeonnam",   "전남",        34.8679, 126.9910),
    ("gyeongbuk", "경북",        36.5684, 128.7294),
    ("gyeongnam", "경남",        35.2280, 128.6811),
    ("jeju",      "제주",        33.4996, 126.5312),
    ("seosan",    "충남 서산시",  36.7849, 126.4503),
]

PTY_LABEL = {0: "없음", 1: "비", 2: "비/눈", 3: "눈", 5: "빗방울", 6: "빗방울·눈날림", 7: "눈날림"}
SKY_LABEL = {1: "맑음", 3: "구름많음", 4: "흐림"}


def site_root_default() -> Path:
    return Path(__file__).resolve().parents[1]


def workspace_root(site: Path) -> Path:
    return site.parent


def latlon_to_grid(lat: float, lon: float):
    """위경도 → 기상청 Lambert Conformal Conic 격자 (nx, ny)."""
    re_ = 6371.00877   # 지구 반경 km
    grid = 5.0         # 격자 간격 km
    slat1, slat2 = 30.0, 60.0
    olon, olat = 126.0, 38.0
    xo, yo = 43, 136
    degrad = math.pi / 180.0
    re = re_ / grid
    slat1 *= degrad
    slat2 *= degrad
    olon *= degrad
    olat *= degrad
    sn = math.tan(math.pi * 0.25 + slat2 * 0.5) / math.tan(math.pi * 0.25 + slat1 * 0.5)
    sn = math.log(math.cos(slat1) / math.cos(slat2)) / math.log(sn)
    sf = math.tan(math.pi * 0.25 + slat1 * 0.5) ** sn * math.cos(slat1) / sn
    ro = re * sf / math.tan(math.pi * 0.25 + olat * 0.5) ** sn
    ra = re * sf / math.tan(math.pi * 0.25 + lat * degrad * 0.5) ** sn
    theta = lon * degrad - olon
    if theta > math.pi:
        theta -= 2.0 * math.pi
    if theta < -math.pi:
        theta += 2.0 * math.pi
    theta *= sn
    nx = int(math.floor(ro * math.sin(theta) + xo + 0.5))
    ny = int(math.floor(ro + yo - ra * math.cos(theta) + 0.5))
    return nx, ny


# --------------------------------------------------------------------------------------
# 서비스 키 로딩 (값은 절대 출력하지 않는다)
# --------------------------------------------------------------------------------------
def parse_key_from_text(text: str):
    m = re.search(r'^\s*KEY\s*=\s*["\']([^"\']+)["\']', text, re.M)
    if m:
        return m.group(1).strip()
    for line in text.splitlines():
        s = line.strip()
        if s and not s.startswith("#") and "=" not in s:
            return s
    return None


def load_key(key_arg, key_file, site: Path) -> str:
    if key_arg:
        return key_arg.strip()
    env = os.environ.get("DATA_GO_KR_KEY") or os.environ.get("DATA_GO_KR_SERVICE_KEY")
    if env:
        # 이미 URL 인코딩된(Encoding) 키가 들어와도 한 번만 디코딩해 통일한다
        env = env.strip()
        if "%" in env:
            env = urllib.parse.unquote(env)
        return env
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


# --------------------------------------------------------------------------------------
# API 호출
# --------------------------------------------------------------------------------------
def latest_base_times(now: datetime.datetime):
    """초단기실황(base_time HH00) · 초단기예보(base_time HH30)의 최신 발표 시각."""
    if now.minute >= 45:
        ncst = now.replace(minute=0, second=0, microsecond=0)
        fcst = now.replace(minute=30, second=0, microsecond=0)
    else:
        prev = now - datetime.timedelta(hours=1)
        ncst = prev.replace(minute=0, second=0, microsecond=0)
        fcst = prev.replace(minute=30, second=0, microsecond=0)
    return ncst, fcst


def _is_key_not_registered(code: str, msg: str) -> bool:
    return code == "30" or "SERVICE_KEY_IS_NOT_REGISTERED" in (msg or "").upper()


def api_call(key: str, endpoint: str, params: dict, key_wait: int = 4, key_wait_sec: int = 15,
             verbose: bool = False):
    """OpenAPI 한 번 호출해 item 목록을 반환. 키 값은 오류 문구에서도 지운다."""
    items = []
    total = None
    page = 1
    while True:
        q = dict(params)
        q["pageNo"] = str(page)
        q["numOfRows"] = str(params.get("numOfRows", 100))
        q["dataType"] = "JSON"
        q["serviceKey"] = key
        url = BASE_URL + endpoint + "?" + urllib.parse.urlencode(q, safe="")
        body = None
        last_err = None
        attempt = 0
        key_attempt = 0
        while attempt < 3:
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
                with urllib.request.urlopen(req, timeout=30) as r:
                    body = r.read().decode("utf-8", "replace")
                break
            except Exception as e:  # noqa: BLE001
                last_err = e
                attempt += 1
                time.sleep(2 * attempt)
        if body is None:
            raise RuntimeError("API 호출 실패: %s" % str(last_err).replace(key, "<KEY>"))
        try:
            data = json.loads(body)
        except Exception:
            raise RuntimeError("JSON 이 아닌 응답: %s" % body[:200].replace(key, "<KEY>"))
        resp = data.get("response") or {}
        header = resp.get("header") or {}
        code = str(header.get("resultCode", ""))
        msg = str(header.get("resultMsg", "")).replace(key, "<KEY>")
        if _is_key_not_registered(code, msg) and key_attempt < key_wait:
            key_attempt += 1
            if verbose:
                sys.stderr.write("  [%s] 서비스 키 전파 대기(%d/%d) — %d초 후 재시도…\n" % (
                    endpoint, key_attempt, key_wait, key_wait_sec))
            time.sleep(key_wait_sec)
            continue
        if code not in ("0", "00"):
            raise RuntimeError("API 오류 resultCode=%s resultMsg=%s" % (code, msg))
        b = resp.get("body") or {}
        try:
            total = int(b.get("totalCount") or 0)
        except Exception:
            total = 0
        its = (b.get("items") or {}).get("item") or []
        if isinstance(its, dict):
            its = [its]
        items.extend(its)
        if not its or len(items) >= total or page >= 20:
            break
        page += 1
    return items


# --------------------------------------------------------------------------------------
# 값 변환
# --------------------------------------------------------------------------------------
def to_float(v):
    if v is None:
        return None
    try:
        return float(str(v).strip())
    except Exception:
        return None


def to_int(v):
    f = to_float(v)
    return int(round(f)) if f is not None else None


def parse_rn1_mm(text):
    """강수량 문자열 → 숫자(mm). '1mm 미만'·'30.0~50.0mm' 처럼 범위/미만은 None."""
    if text is None:
        return None
    s = str(text).strip()
    if not s or s in ("강수없음", "-", "0.0"):
        return 0.0 if s in ("0", "0.0") else None
    if s == "0":
        return 0.0
    m = re.match(r"^(\d+(?:\.\d+)?)$", s)
    if m:
        return float(m.group(1))
    m = re.match(r"^(\d+(?:\.\d+)?)mm$", s)
    if m:
        return float(m.group(1))
    return None


def iso_kst(date_yyyymmdd: str, time_hhmm: str) -> str:
    d = str(date_yyyymmdd)
    t = str(time_hhmm).zfill(4)
    return "%s-%s-%sT%s:%s:00+09:00" % (d[0:4], d[4:6], d[6:8], t[0:2], t[2:4])


def parse_ncst(items):
    obs = {"pty": None, "temp": None, "reh": None, "wsd": None,
           "rn1": None, "rn1Text": None, "vec": None, "uuu": None, "vvv": None}
    for it in items:
        cat = str(it.get("category") or "")
        val = it.get("obsrValue")
        if cat == "PTY":
            obs["pty"] = to_int(val)
        elif cat == "T1H":
            obs["temp"] = to_float(val)
        elif cat == "REH":
            obs["reh"] = to_int(val)
        elif cat == "WSD":
            obs["wsd"] = to_float(val)
        elif cat == "RN1":
            obs["rn1Text"] = None if val is None else str(val).strip()
            obs["rn1"] = parse_rn1_mm(val)
        elif cat == "VEC":
            obs["vec"] = to_int(val)
        elif cat == "UUU":
            obs["uuu"] = to_float(val)
        elif cat == "VVV":
            obs["vvv"] = to_float(val)
    return obs


def parse_fcst(items):
    slots = {}
    for it in items:
        cat = str(it.get("category") or "")
        if cat not in ("PTY", "RN1", "SKY", "T1H", "REH", "WSD"):
            continue
        d = str(it.get("fcstDate") or "")
        t = str(it.get("fcstTime") or "").zfill(4)
        if not d or not t:
            continue
        key = (d, t)
        slot = slots.get(key)
        if slot is None:
            slot = slots[key] = {"date": d, "time": t, "pty": None, "rn1": None, "rn1Text": None,
                                 "sky": None, "temp": None, "reh": None, "wsd": None}
        val = it.get("fcstValue")
        if cat == "PTY":
            slot["pty"] = to_int(val)
        elif cat == "RN1":
            slot["rn1Text"] = None if val is None else str(val).strip()
            slot["rn1"] = parse_rn1_mm(val)
        elif cat == "SKY":
            slot["sky"] = to_int(val)
        elif cat == "T1H":
            slot["temp"] = to_float(val)
        elif cat == "REH":
            slot["reh"] = to_int(val)
        elif cat == "WSD":
            slot["wsd"] = to_float(val)
    return [slots[k] for k in sorted(slots.keys())]


# --------------------------------------------------------------------------------------
# JS 출력
# --------------------------------------------------------------------------------------
def build_js(payload: dict) -> str:
    out = [HEADER, "window.WEATHER_KMA = {"]
    for k in ("updatedAt", "generatedAt", "source", "sourceUrl", "baseDate", "baseTime",
              "fcstBaseDate", "fcstBaseTime"):
        if k in payload:
            out.append("  %s: %s," % (json.dumps(k), json.dumps(payload[k], ensure_ascii=False)))
    out.append('  regions: {')
    regs = payload.get("regions") or {}
    ids = list(regs.keys())
    for i, rid in enumerate(ids):
        r = regs[rid]
        comma = "," if i < len(ids) - 1 else ""
        out.append("    %s: %s%s" % (json.dumps(rid), json.dumps(r, ensure_ascii=False, separators=(",", ":")), comma))
    out.append("  }")
    out.append("};")
    out.append("")
    return "\n".join(out)


def strip_generated_at(js: str) -> str:
    return re.sub(r'^\s*"generatedAt": .*$', '', js, flags=re.M)


def main():
    ap = argparse.ArgumentParser(description="기상청 공식 API(15084084) 날씨 실황·초단기예보 갱신")
    ap.add_argument("--key", help="data.go.kr 서비스 키 (환경변수 DATA_GO_KR_KEY 권장)")
    ap.add_argument("--key-file", help="키가 들어 있는 파일 경로")
    ap.add_argument("--site", help="사이트 폴더 (기본: 이 스크립트의 상위 폴더)")
    ap.add_argument("--out", help="출력 JS 경로 (기본: <site>/assets/data/weather_kma.js)")
    ap.add_argument("--also-site", action="append", default=[],
                    help="같은 결과를 복사할 다른 사이트 폴더 (예: /workspace/kids-info-kr.github.io)")
    ap.add_argument("--ncst-date", help="초단기실황 base_date 덮어쓰기 (YYYYMMDD · 검증용)")
    ap.add_argument("--ncst-time", help="초단기실황 base_time 덮어쓰기 (HHMM · 검증용)")
    ap.add_argument("--fcst-date", help="초단기예보 base_date 덮어쓰기 (YYYYMMDD · 검증용)")
    ap.add_argument("--fcst-time", help="초단기예보 base_time 덮어쓰기 (HHMM · 검증용)")
    ap.add_argument("--key-wait", type=int, default=4,
                    help="서비스 키 전파 대기 재시도 횟수 (15초 간격, 기본 4)")
    ap.add_argument("--key-wait-sec", type=int, default=15, help="키 전파 대기 재시도 간격(초)")
    ap.add_argument("--force", action="store_true",
                    help="내용이 그대로여도 파일을 다시 쓴다(기본: 바뀐 게 없으면 건드리지 않음)")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve() if args.site else site_root_default()
    out_path = Path(args.out).resolve() if args.out else site / "assets" / "data" / "weather_kma.js"

    key = load_key(args.key, args.key_file, site)

    now = datetime.datetime.now(KST)
    ncst_dt, fcst_dt = latest_base_times(now)
    if args.ncst_date or args.ncst_time:
        ncst_dt = datetime.datetime.strptime((args.ncst_date or ncst_dt.strftime("%Y%m%d")) +
                                             (args.ncst_time or ncst_dt.strftime("%H%M")), "%Y%m%d%H%M").replace(tzinfo=KST)
    if args.fcst_date or args.fcst_time:
        fcst_dt = datetime.datetime.strptime((args.fcst_date or fcst_dt.strftime("%Y%m%d")) +
                                             (args.fcst_time or fcst_dt.strftime("%H%M")), "%Y%m%d%H%M").replace(tzinfo=KST)
    ncst_date, ncst_time = ncst_dt.strftime("%Y%m%d"), ncst_dt.strftime("%H%M")
    fcst_date, fcst_time = fcst_dt.strftime("%Y%m%d"), fcst_dt.strftime("%H%M")

    regions = {}
    ok_count = 0
    fail = []
    for rid, name, lat, lng in LOCATIONS:
        nx, ny = latlon_to_grid(lat, lng)
        try:
            ncst_items = api_call(key, EP_NCST, {
                "base_date": ncst_date, "base_time": ncst_time, "nx": str(nx), "ny": str(ny), "numOfRows": "30",
            }, key_wait=args.key_wait, key_wait_sec=args.key_wait_sec, verbose=not args.quiet)
            obs = parse_ncst(ncst_items)
            fcst_items = api_call(key, EP_FCST, {
                "base_date": fcst_date, "base_time": fcst_time, "nx": str(nx), "ny": str(ny), "numOfRows": "100",
            }, key_wait=args.key_wait, key_wait_sec=args.key_wait_sec, verbose=not args.quiet)
            fcst = parse_fcst(fcst_items)
            sky = fcst[0]["sky"] if fcst else None
            regions[rid] = {
                "name": name,
                "lat": lat, "lng": lng, "nx": nx, "ny": ny,
                "obsAt": iso_kst(ncst_date, ncst_time),
                "obsDate": ncst_date, "obsTime": ncst_time,
                "obs": obs,
                "sky": sky,
                "fcstBaseDate": fcst_date, "fcstBaseTime": fcst_time,
                "fcst": fcst,
            }
            ok_count += 1
            if not args.quiet:
                pty = obs.get("pty")
                print("  %-10s (%s) nx=%d,ny=%d  기온=%s°C 습도=%s%% 풍속=%sm/s PTY=%s(%s) RN1=%s | SKY=%s fcst %d시간" % (
                    rid, name, nx, ny,
                    obs.get("temp"), obs.get("reh"), obs.get("wsd"),
                    pty, PTY_LABEL.get(pty if pty is not None else -1, "?"),
                    obs.get("rn1Text") or "-", sky, len(fcst)))
        except Exception as e:  # noqa: BLE001
            msg = str(e).replace(key, "<KEY>")
            fail.append((rid, msg))
            if not args.quiet:
                sys.stderr.write("  [실패] %s (%s): %s\n" % (rid, name, msg[:200]))
        time.sleep(0.08)

    if not ok_count:
        raise SystemExit("모든 지점 호출 실패 — 기존 파일을 그대로 둡니다.")

    payload = {
        "updatedAt": iso_kst(ncst_date, ncst_time),
        "generatedAt": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": SOURCE,
        "sourceUrl": SOURCE_URL,
        "baseDate": ncst_date,
        "baseTime": ncst_time,
        "fcstBaseDate": fcst_date,
        "fcstBaseTime": fcst_time,
        "regions": regions,
    }
    js = build_js(payload)

    targets = [out_path]
    for extra in args.also_site:
        targets.append(Path(extra).resolve() / "assets" / "data" / "weather_kma.js")
    if fail and not args.quiet:
        sys.stderr.write("경고: %d곳 실패(%s) — 저장된 %d곳만 기록합니다.\n" % (
            len(fail), ", ".join(r for r, _ in fail), ok_count))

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
        print("지점 %d/%d 성공 · 관측 %s %s · 예보 %s %s" % (
            ok_count, len(LOCATIONS), ncst_date, ncst_time, fcst_date, fcst_time))
        if written:
            print("RESULT: updated (%d files)" % written)
        else:
            print("RESULT: unchanged")
    return 0 if not fail else 2


if __name__ == "__main__":
    sys.exit(main())
