#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🏥 /nonpay/ 병원 비급여 가격 비교 데이터 갱신 — 건강보험심사평가원 비급여진료비정보 (data.go.kr 15001700)

흐름
  1) getNonPaymentItemCodeList2  : 비급여 항목 코드 목록(약 940개)
  2) getNonPaymentItemHospList2  : 항목 상세코드(npayCd)별 병원급 이상 의료기관 신고가(최소~최대, 적용일)
  3) 핵심 항목(예방접종·MRI·초음파·재활·제증명·치과·한방)만 골라 압축 → assets/data/nonpay_prices.js (window.NONPAY_DATA)

인증키
  환경변수 DATA_GO_KR_KEY · --key-file · 사이트/.data_go_kr_key · 워크스페이스 기존 수집 스크립트 · ~/.config/data_go_kr_key
  순서로 찾고, 값은 절대 출력·저장하지 않는다. (공개 저장소 커밋 금지)

사용 예
  python3 scripts/update_nonpay_prices.py --site . --work-dir ../tmp-work/nonpay
  python3 scripts/update_nonpay_prices.py --site . --work-dir ../tmp-work/nonpay --build-only
  python3 scripts/update_nonpay_prices.py --site . --fetch-max-codes 10     # 단계별 수집(재개 가능)
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://apis.data.go.kr/B551182/nonPaymentDamtInfoService"

# 줄임말/정리 규칙 (코드명 표시용)
SHORTEN = [
    ("(프리필드시린지)", ""),
    ("프리필드시린지", "PF"),
    ("프리필드", "PF"),
    ("인트라나잘스프레이", "비강스프레이"),
]

# 시·도 표시 순서 (자료에 있는 것만)
SIDO_ORDER = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종시", "세종", "경기",
              "강원", "충북", "충남", "전북", "전남광주", "전남", "경북", "경남", "제주"]


def workspace_root(site: Path) -> Path:
    p = site.resolve()
    for _ in range(6):
        if (p / "parenting-info-site").is_dir() or (p / "kids-info-kr.github.io").is_dir():
            return p
        if p.parent == p:
            break
        p = p.parent
    return site.resolve().parent


def parse_key_from_text(text: str):
    m = re.search(r'^\s*KEY\s*=\s*["\']([^"\']+)["\']', text, re.M)
    if m:
        return m.group(1).strip()
    s = text.strip()
    if s and "\n" not in s and len(s) >= 20 and " " not in s:
        return s
    return None


def load_key(key_arg, key_file, site: Path):
    if key_arg:
        return key_arg.strip()
    env = os.environ.get("DATA_GO_KR_KEY") or os.environ.get("DATA_GO_KR_SERVICE_KEY")
    if env:
        return env.strip()
    ws = workspace_root(site)
    cands = []
    if key_file:
        cands.append(Path(key_file))
    cands += [
        site / ".data_go_kr_key",
        ws / "public-data-work" / "tourapi" / "fetch_festival_details.py",
        ws / "public-data-work" / "nmc_hours" / "fetch_nmc.py",
        ws / "public-data-work" / "tourapi" / "fetch_details.py",
        Path.home() / ".config" / "data_go_kr_key",
    ]
    for c in cands:
        try:
            if c.is_file():
                k = parse_key_from_text(c.read_text(encoding="utf-8"))
                if k:
                    return k
        except Exception:
            continue
    raise SystemExit("data.go.kr 서비스 키를 찾지 못했습니다. DATA_GO_KR_KEY 환경변수나 --key-file 로 지정해 주세요.")


class Api:
    def __init__(self, key: str, pause: float = 0.15):
        self.key = key
        self.pause = pause

    def get(self, op: str, tries: int = 5, timeout: int = 70, **params):
        params.setdefault("_type", "json")
        q = urllib.parse.urlencode({"serviceKey": self.key, **params})
        url = f"{BASE}/{op}?{q}"
        last = None
        for i in range(tries):
            try:
                body = urllib.request.urlopen(url, timeout=timeout).read().decode("utf-8", "replace")
                data = json.loads(body)
                head = data.get("response", {}).get("header", {})
                code = str(head.get("resultCode", ""))
                if code not in ("00", "0000"):
                    raise RuntimeError(f"{op} resultCode={code} {head.get('resultMsg', '')}")
                time.sleep(self.pause)
                return data["response"]["body"]
            except Exception as e:  # noqa
                last = str(e).replace(self.key, "<KEY>")
                time.sleep(1.5 + i)
        raise RuntimeError(f"{op} 호출 실패: {last[:200]}")


def body_items(body):
    items = body.get("items")
    if isinstance(items, dict):
        items = items.get("item")
    if items is None or items == "":
        return []
    if isinstance(items, dict):
        return [items]
    return items


# ── 핵심 항목 정의 (15~25개) ────────────────────────────────────────────────
# g: 묶음(그룹) · n: 항목명 · q: 검색 보조 키워드 · c: 비급여 상세코드(npayCd)
ITEMS = [
    # 예방접종
    {"id": "shingles", "g": "예방접종", "n": "대상포진", "q": "대상포진 조스타 스카이조스터 싱그릭스 예방접종 백신 주사",
     "c": ["3Z5200301", "3Z5200302", "3Z5200303"]},
    {"id": "flu", "g": "예방접종", "n": "독감(인플루엔자)", "q": "독감 인플루엔자 예방접종 백신 주사",
     "c": ["3Z5201109", "3Z5201114", "3Z5201115", "3Z5201116", "3Z5201117", "3Z5201118", "3Z5201119",
           "3Z5201120", "3Z5201121", "3Z5201122", "3Z5201123", "3Z5201124", "3Z5201125", "3Z5201126"]},
    {"id": "hepa", "g": "예방접종", "n": "A형간염", "q": "A형간염 예방접종 백신 하브릭스 박타 아박심",
     "c": ["3Z5202001", "3Z5202002", "3Z5202005", "3Z5202006", "3Z5202007", "3Z5202008", "3Z5202010",
           "3Z5202011", "3Z5202012"]},
    {"id": "hepb", "g": "예방접종", "n": "B형간염", "q": "B형간염 예방접종 백신 헤파뮨 유박스비",
     "c": ["3Z5202105", "3Z5202106", "3Z5202107", "3Z5202108"]},
    {"id": "pneumo", "g": "예방접종", "n": "폐렴구균", "q": "폐렴구균 예방접종 백신 프리베나 신플로릭스 프로디악스 박스뉴반스",
     "c": ["3Z5201701", "3Z5201702", "3Z5201703", "3Z5201704", "3Z5201705"]},
    {"id": "hpv", "g": "예방접종", "n": "HPV(가다실)", "q": "HPV 사람유두종바이러스 가다실 서바릭스 예방접종 백신",
     "c": ["3Z5201001", "3Z5201002", "3Z5201003", "3Z5201004", "3Z5201005"]},
    # 검사·영상
    {"id": "mri_brain", "g": "검사·영상", "n": "MRI 뇌", "q": "MRI 뇌 자기공명영상 뇌혈관 두통",
     "c": ["HE1010001"]},
    {"id": "mri_cspine", "g": "검사·영상", "n": "MRI 경추(목)", "q": "MRI 경추 목 자기공명영상 디스크",
     "c": ["HE1090000"]},
    {"id": "mri_lspine", "g": "검사·영상", "n": "MRI 요천추(허리)", "q": "MRI 요천추 허리 자기공명영상 디스크",
     "c": ["HE1110000"]},
    {"id": "mri_knee", "g": "검사·영상", "n": "MRI 무릎(슬관절)", "q": "MRI 무릎 슬관절 자기공명영상",
     "c": ["HE1200000"]},
    {"id": "mri_shoulder", "g": "검사·영상", "n": "MRI 어깨(견관절)", "q": "MRI 어깨 견관절 자기공명영상 회전근개",
     "c": ["HE1150000"]},
    {"id": "us_abdomen", "g": "검사·영상", "n": "초음파 상복부", "q": "초음파 상복부 복부 간 담낭 췌장",
     "c": ["EB4410000"]},
    {"id": "us_thyroid", "g": "검사·영상", "n": "초음파 갑상선", "q": "초음파 갑상선 경부",
     "c": ["EB4140000"]},
    {"id": "us_breast", "g": "검사·영상", "n": "초음파 유방", "q": "초음파 유방 액와부",
     "c": ["EB4210000"]},
    # 재활·통증
    {"id": "manual", "g": "재활·통증", "n": "도수치료", "q": "도수치료 재활 물리치료",
     "c": ["MX1220000"]},
    {"id": "eswt", "g": "재활·통증", "n": "체외충격파치료", "q": "체외충격파 충격파 치료 근골격",
     "c": ["SZ0840000"]},
    {"id": "prolo", "g": "재활·통증", "n": "증식치료", "q": "증식치료 프롤로 사지관절 척추",
     "c": ["MY1420000", "MY1430000"]},
    # 제증명
    {"id": "cert_general", "g": "제증명", "n": "일반진단서", "q": "일반진단서 진단서 제증명",
     "c": ["PDZ010000"]},
    {"id": "cert_eng", "g": "제증명", "n": "영문진단서", "q": "영문진단서 진단서 제증명",
     "c": ["PDE010001"]},
    {"id": "cert_injury", "g": "제증명", "n": "상해진단서", "q": "상해진단서 진단서 3주",
     "c": ["PDZ020001", "PDZ020002"]},
    {"id": "cert_employ", "g": "제증명", "n": "채용신체검사서", "q": "채용신체검사서 신체검사서 채용",
     "c": ["PDZ010004"]},
    {"id": "record_copy", "g": "제증명", "n": "진료기록사본", "q": "진료기록사본 진료기록 제증명",
     "c": ["PDZ110101"]},
    # 치과·한방
    {"id": "implant", "g": "치과·한방", "n": "임플란트", "q": "임플란트 치과 보철",
     "c": ["UB0010041", "UB0010012"]},
    {"id": "crown", "g": "치과·한방", "n": "크라운", "q": "크라운 치과 보철 금니 지르코니아",
     "c": ["UW609F340", "UW608F310"]},
    {"id": "chuna", "g": "치과·한방", "n": "추나요법", "q": "추나 추나요법 한방",
     "c": ["407100000", "407200000", "407300001", "407300002"]},
]

# 그룹별 대표 항목(인기 칩) — 페이지 첫 진입 시 보여 줄 기본 항목
GROUPS = ["예방접종", "검사·영상", "재활·통증", "제증명", "치과·한방"]


def all_codes():
    seen = []
    for it in ITEMS:
        for c in it["c"]:
            if c not in seen:
                seen.append(c)
    return seen


def fetch_code_list(api: Api, work: Path, refresh=False):
    p = work / "itemcodes2.json"
    if p.is_file() and not refresh:
        return json.loads(p.read_text(encoding="utf-8"))
    out, pg = [], 1
    while True:
        body = api.get("getNonPaymentItemCodeList2", pageNo=pg, numOfRows=1000)
        items = body_items(body)
        if not items:
            break
        out += items
        if len(out) >= int(body.get("totalCount") or 0):
            break
        pg += 1
    p.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    return out


def fetch_code_rows(api: Api, code: str, work: Path, page_size=1000):
    """코드 1개 → 병원별 신고가 전부 (완료된 파일은 재사용)."""
    raw_dir = work / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    p = raw_dir / f"{code}.json"
    if p.is_file():
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
            if d.get("complete"):
                return d["rows"]
        except Exception:
            pass
    rows, pg, total = [], 1, None
    while True:
        body = api.get("getNonPaymentItemHospList2", itemCd=code, pageNo=pg, numOfRows=page_size)
        total = int(body.get("totalCount") or 0)
        items = body_items(body)
        if not items:
            break
        rows += items
        if len(rows) >= total:
            break
        pg += 1
    # 같은 병원·같은 코드 중복 행은 합치기
    p.write_text(json.dumps({"complete": True, "total": total, "rows": rows}, ensure_ascii=False), encoding="utf-8")
    return rows


def _norm(s: str) -> str:
    return re.sub(r"[^0-9A-Za-z가-힣]", "", s or "").lower()


def clean_code_name(item_name: str, npay_kor_nm: str, sdiv_nm: str, dtl_nm: str) -> str:
    """'예방접종료/대상포진/스카이조스터주' → '스카이조스터' 처럼 항목명을 뺀 세부 이름만."""
    parts = [x.strip() for x in (npay_kor_nm or "").split("/") if x.strip()]
    tail = parts[1:] if len(parts) > 1 else parts
    item_key = _norm(item_name)
    sdiv_key = _norm(sdiv_nm)
    # 항목명·소분류와 같은 첫 조각은 뺀다 — 단, 남는 조각이 '일반'뿐이면(예: MRI 뇌/일반) 같이 둔다.
    while len(tail) > 1:
        k0 = _norm(tail[0])
        if k0 and k0 in (item_key, sdiv_key) and _norm(tail[1]) != "일반":
            tail = tail[1:]
        else:
            break
    if len(tail) == 1 and _norm(tail[0]) in (item_key, sdiv_key):
        tail = []
    s = " · ".join(tail) if tail else (dtl_nm or sdiv_nm or npay_kor_nm or "")
    for a, b in SHORTEN:
        s = s.replace(a, b)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) > 3 and s.endswith("주"):
        s = s[:-1]
    return s.strip()


def build(work: Path, out_path: Path, site: Path):
    codes_meta = {str(x["npayCd"]): x for x in fetch_code_list(None, work)}
    raw_dir = work / "raw"

    sido_list, cl_list, sggu_list, date_list = [], [], [], []
    sido_i, cl_i, sggu_i, date_i = {}, {}, {}, {}
    hosp_list, hosp_i = [], {}
    code_list, code_i = [], {}
    items_out = []

    def idx(d, lst, v):
        if v not in d:
            d[v] = len(lst)
            lst.append(v)
        return d[v]

    total_rows = 0
    for it in ITEMS:
        rows_out = []
        for cd in it["c"]:
            p = raw_dir / f"{cd}.json"
            if not p.is_file():
                continue
            d = json.loads(p.read_text(encoding="utf-8"))
            meta = codes_meta.get(cd)
            sdiv_nm = (meta or {}).get("npaySdivCdNm") or ""
            dtl_nm = (meta or {}).get("npayDtlDivCdNm") or ""
            cname = clean_code_name(it["n"], (meta or {}).get("npayKorNm", ""), sdiv_nm, dtl_nm)
            if cd not in code_i:
                code_i[cd] = len(code_list)
                code_list.append([cd, cname])
            ci = code_i[cd]
            for r in d["rows"]:
                if str(r.get("adtEndDd", "99991231")) != "99991231":
                    continue
                name = (r.get("yadmNm") or "").strip()
                if not name:
                    continue
                try:
                    lo = int(float(r.get("minPrc") or 0))
                    hi = int(float(r.get("maxPrc") or 0))
                except Exception:
                    continue
                if lo <= 0 and hi <= 0:
                    continue
                if hi < lo:
                    lo, hi = hi, lo
                yk = r.get("ykiho") or (name + "|" + str(r.get("sgguCdNm") or ""))
                h = hosp_i.get(yk)
                if h is None:
                    h = len(hosp_list)
                    hosp_i[yk] = h
                    hosp_list.append([
                        name,
                        idx(cl_i, cl_list, r.get("clCdNm") or ""),
                        idx(sido_i, sido_list, r.get("sidoCdNm") or ""),
                        idx(sggu_i, sggu_list, r.get("sgguCdNm") or ""),
                    ])
                di = idx(date_i, date_list, int(r.get("adtFrDd") or 0))
                if lo == hi:
                    rows_out.append([h, ci, lo, di])
                else:
                    rows_out.append([h, ci, lo, hi, di])
        if not rows_out:
            continue
        total_rows += len(rows_out)
        items_out.append({"id": it["id"], "n": it["n"], "g": it["g"], "q": it["q"], "c": [code_i[c] for c in it["c"] if c in code_i], "r": rows_out})

    # 시·도 순서 정리 (표준 순서 → 나머지)
    order = [s for s in SIDO_ORDER if s in sido_i] + [s for s in sido_list if s not in SIDO_ORDER]
    remap = {sido_i[s]: i for i, s in enumerate(order)}
    for h in hosp_list:
        h[2] = remap[h[2]]
    sido_list = order

    data = {
        "u": time.strftime("%Y-%m-%d"),
        "src": "건강보험심사평가원 비급여진료비정보 (공공데이터포털 15001700)",
        "s": sido_list, "k": cl_list, "g": sggu_list, "d": date_list,
        "c": code_list, "h": hosp_list, "i": items_out,
    }
    js = ("/* 🏥 병원 비급여 가격 — 건강보험심사평가원 비급여진료비정보(15001700) · %s 생성 · 수기 수정 금지 */\n"
          "window.NONPAY_DATA=%s;\n" % (data["u"], json.dumps(data, ensure_ascii=False, separators=(",", ":"))))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(js, encoding="utf-8")
    print(f"✅ {out_path} — 항목 {len(items_out)}개 · 코드 {len(code_list)}개 · 병원 {len(hosp_list)}곳 · 행 {total_rows:,} · 파일 {out_path.stat().st_size/1024:.0f}KB")
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=".", help="사이트 루트 (parenting-info-site)")
    ap.add_argument("--work-dir", default="../tmp-work/nonpay", help="수집 캐시 폴더")
    ap.add_argument("--out", default="assets/data/nonpay_prices.js")
    ap.add_argument("--key")
    ap.add_argument("--key-file")
    ap.add_argument("--refresh-codes", action="store_true")
    ap.add_argument("--fetch-max-codes", type=int, default=0, help="이번 실행에서 새로 받을 코드 수 상한(0=전부)")
    ap.add_argument("--build-only", action="store_true")
    args = ap.parse_args()

    site = Path(args.site).resolve()
    out_path = (site / args.out) if not os.path.isabs(args.out) else Path(args.out)
    work = Path(args.work_dir)
    if not work.is_absolute():
        work = (site / work).resolve()
    work.mkdir(parents=True, exist_ok=True)

    if not args.build_only:
        api = Api(load_key(args.key, args.key_file, site))
        fetch_code_list(api, work, refresh=args.refresh_codes)
        codes = all_codes()
        done = 0
        for cd in codes:
            if (work / "raw" / f"{cd}.json").is_file():
                continue
            if args.fetch_max_codes and done >= args.fetch_max_codes:
                print(f"⏸ {done}개 받고 중단 — 남은 코드 {sum(1 for c in codes if not (work / 'raw' / f'{c}.json').is_file())}개")
                break
            rows = fetch_code_rows(api, cd, work)
            done += 1
            print(f"  · {cd} {len(rows)}행", flush=True)
        else:
            print(f"📥 코드 {len(codes)}개 수집 완료")

    missing = [c for c in all_codes() if not (work / "raw" / f"{c}.json").is_file()]
    if missing:
        print(f"⚠️ 아직 없는 코드 {len(missing)}개 — 있는 것만으로 빌드: {', '.join(missing[:12])}")
    build(work, out_path, site)


if __name__ == "__main__":
    main()
