#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""💉 심평원 비급여(npay) 의원급 포함 25개 항목 — 분할 데이터 빌드 (2026-12-30)

원본: tmp-work/npay-hira/raw/<id>.json
  (심평원 비급여 진료비용 공개 웹 selectNpayDamtPubList.do · 수집기 tmp-work/npay-hira/collect_npay.py)
  전국 381,346행(0원 773 제외 380,573행) · 기관 70,312곳 · 의원급 포함 · pubYm=202608 · adtFrDd=20260903(대부분) — 2027-01-01 재수집

출력: assets/data/nonpay/
  hira_index.js          — 항목 카탈로그(25개)·시·도(17개)·종별·시군구·세부코드·전국 통계 (≈10KB gz)
  hira_dict_<sido>.js    — 시·도별 기관 사전 17개: [[기관명, 종별idx, 시군구idx, 주소, x, y, 전화, ykiho], ...]
  hira_<slug>.js         — 항목별 가격 행 25개: [[sidoIdx, dictIdx, codeIdx, minPrc, (maxPrc), adtFrDd], ...]

설계
  · 기관(이름·종별·주소·좌표·전화)은 시·도별 사전 파일 1개로만 두고, 가격 행은 사전 인덱스(sidoIdx+dictIdx)를 참조한다.
  · 첫 진입에는 hira_index.js 만 로드 → 항목 선택 시 hira_<slug>.js + 고른 시·도의 hira_dict_<sido>.js 만 로드.
  · 0원 신고 행(minPrc ≤ 0)은 최저가 비교에서 제외한다(무료/미신고가 1위로 뜨지 않게). 항목별 제외 건수는 z 로 기록.
  · 전남광주(심평원 코드 36)는 시군구 이름이 '광주*' 인 기관 → 광주, 나머지 → 전남 으로 나눠 17개 시·도가 된다.
  · 세부 코드 이름은 심평원 소분류·세부명(npaySdivCdNm/npayDtlDivCdNm)을 기존 /nonpay/ 표기 규칙으로 정리한다.

사용 예
  python3 scripts/build_hira_split.py --site . --work-dir ../tmp-work/npay-hira
  python3 scripts/build_hira_split.py --site . --work-dir ../tmp-work/npay-hira --check
"""
import argparse
import gzip
import json
import re
import time
from collections import Counter
from pathlib import Path

BUILD_VER = "2027-01-01"

# ── 25개 핵심 항목 (id · 묶음 g · 항목명 n · 검색 보조 키워드 q) ────────────────
# 세부 코드(npayDtlDivCd)는 원본에서 읽는다(심평원이 코드를 바꾸는 경우가 있어 하드코딩하지 않음).
ITEMS = [
    {"id": "shingles", "g": "예방접종", "n": "대상포진", "q": "대상포진 조스타 스카이조스터 싱그릭스 예방접종 백신 주사"},
    {"id": "flu", "g": "예방접종", "n": "독감(인플루엔자)", "q": "독감 인플루엔자 예방접종 백신 주사"},
    {"id": "hepa", "g": "예방접종", "n": "A형간염", "q": "A형간염 예방접종 백신 하브릭스 박타 아박심"},
    {"id": "hepb", "g": "예방접종", "n": "B형간염", "q": "B형간염 예방접종 백신 헤파뮨 유박스비"},
    {"id": "pneumo", "g": "예방접종", "n": "폐렴구균", "q": "폐렴구균 예방접종 백신 프리베나 신플로릭스 프로디악스 박스뉴반스"},
    {"id": "hpv", "g": "예방접종", "n": "HPV(가다실)", "q": "HPV 사람유두종바이러스 가다실 서바릭스 예방접종 백신"},
    {"id": "mri_brain", "g": "검사·영상", "n": "MRI 뇌", "q": "MRI 뇌 자기공명영상 뇌혈관 두통"},
    {"id": "mri_cspine", "g": "검사·영상", "n": "MRI 경추(목)", "q": "MRI 경추 목 자기공명영상 디스크"},
    {"id": "mri_lspine", "g": "검사·영상", "n": "MRI 요천추(허리)", "q": "MRI 요천추 허리 자기공명영상 디스크"},
    {"id": "mri_knee", "g": "검사·영상", "n": "MRI 무릎(슬관절)", "q": "MRI 무릎 슬관절 자기공명영상"},
    {"id": "mri_shoulder", "g": "검사·영상", "n": "MRI 어깨(견관절)", "q": "MRI 어깨 견관절 자기공명영상 회전근개"},
    {"id": "us_abdomen", "g": "검사·영상", "n": "초음파 상복부", "q": "초음파 상복부 복부 간 담낭 췌장"},
    {"id": "us_thyroid", "g": "검사·영상", "n": "초음파 갑상선", "q": "초음파 갑상선 경부"},
    {"id": "us_breast", "g": "검사·영상", "n": "초음파 유방", "q": "초음파 유방 액와부"},
    {"id": "manual", "g": "재활·통증", "n": "도수치료", "q": "도수치료 재활 물리치료"},
    {"id": "eswt", "g": "재활·통증", "n": "체외충격파치료", "q": "체외충격파 충격파 치료 근골격"},
    {"id": "prolo", "g": "재활·통증", "n": "증식치료", "q": "증식치료 프롤로 사지관절 척추"},
    {"id": "cert_general", "g": "제증명", "n": "일반진단서", "q": "일반진단서 진단서 제증명"},
    {"id": "cert_eng", "g": "제증명", "n": "영문진단서", "q": "영문진단서 진단서 제증명"},
    {"id": "cert_injury", "g": "제증명", "n": "상해진단서", "q": "상해진단서 진단서 3주"},
    {"id": "cert_employ", "g": "제증명", "n": "채용신체검사서", "q": "채용신체검사서 신체검사서 채용"},
    {"id": "record_copy", "g": "제증명", "n": "진료기록사본", "q": "진료기록사본 진료기록 제증명"},
    {"id": "implant", "g": "치과·한방", "n": "임플란트", "q": "임플란트 치과 보철"},
    {"id": "crown", "g": "치과·한방", "n": "크라운", "q": "크라운 치과 보철 금니 지르코니아"},
    {"id": "chuna", "g": "치과·한방", "n": "추나요법", "q": "추나 추나요법 한방"},
]

# 시·도 표준 순서 17개: (id, 표시명, 원본 sidoCd) — 전남광주(36)는 광주/전남으로 나눈다.
SIDOS = [
    ("seoul", "서울", "11"), ("busan", "부산", "21"), ("daegu", "대구", "23"), ("incheon", "인천", "22"),
    ("gwangju", "광주", "36"), ("daejeon", "대전", "25"), ("ulsan", "울산", "26"), ("sejong", "세종시", "41"),
    ("gyeonggi", "경기", "31"), ("gangwon", "강원", "32"), ("chungbuk", "충북", "33"), ("chungnam", "충남", "34"),
    ("jeonbuk", "전북", "35"), ("jeonnam", "전남", "36"), ("gyeongbuk", "경북", "37"), ("gyeongnam", "경남", "38"),
    ("jeju", "제주", "39"),
]
SIDO_BY_CODE_NAME = {n: i for i, (_, n, _) in enumerate(SIDOS)}
# 심평원 종별(clCdNm) 표시 순서
CL_ORDER = ["상급종합", "종합병원", "병원", "의원", "한의원", "한방병원", "치과병원", "치과의원", "요양병원", "정신병원"]

# 세부 코드 이름 정리 규칙 (구 /nonpay/ 표기와 동일)
SHORTEN = [
    ("(프리필드시린지)", ""),
    ("프리필드시린지", "PF"),
    ("프리필드", "PF"),
    ("인트라나잘스프레이", "비강스프레이"),
]
SRC = "건강보험심사평가원 비급여 진료비용 공개(의원급 포함)"


def norm(s):
    return re.sub(r"[^0-9A-Za-z가-힣]", "", s or "").lower()


def clean_code_name(item_name, sdiv, dtl):
    """심평원 소분류/세부명 → 화면 표시용 짧은 세부 코드 이름.
    · dtl 이 '일반' 이면 '소분류 · 일반' (예: 뇌 · 일반, 진단서 · 일반)
    · dtl 이 소분류와 같으면 dtl (예: 도수치료)
    · 그 외에는 dtl 만 (예: 싱그릭스주 → 싱그릭스, PFM, 3주 미만)
    """
    sdiv = (sdiv or "").strip()
    dtl = (dtl or "").strip()
    if not dtl:
        base = sdiv
    elif norm(dtl) == norm(sdiv):
        base = dtl
    elif norm(dtl) == "일반":
        base = (sdiv + " · " + dtl) if sdiv else dtl
    else:
        base = dtl
    s = base
    for a, b in SHORTEN:
        s = s.replace(a, b)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) > 3 and s.endswith("주"):
        s = s[:-1]
    return s.strip()


def sidx_of(raw_sido_cd, raw_sido_nm, sggu_nm):
    """원본 시·도 → 17개 시·도 인덱스 (전남광주는 시군구 이름으로 광주/전남 분리)."""
    if raw_sido_cd == "36" or raw_sido_nm == "전남광주":
        return SIDO_BY_CODE_NAME["광주" if (sggu_nm or "").startswith("광주") else "전남"]
    if raw_sido_nm == "세종":
        return SIDO_BY_CODE_NAME["세종시"]
    return SIDO_BY_CODE_NAME.get(raw_sido_nm)


def build(work: Path, out_dir: Path):
    raw_dir = work / "raw"
    out_dir.mkdir(parents=True, exist_ok=True)

    # ── 1) 기관 사전 (ykiho → 속성) ───────────────────────────────────────
    inst = {}  # ykiho -> dict
    item_rows_raw = {}  # id -> [ (ykiho, code, lo, hi, adt) ]  (0원 제외)
    item_zero = Counter()
    code_names = {}  # code -> Counter(display name) / sdiv
    code_total = Counter()
    # 항목별 코드 표시 이름 (같은 코드라도 항목마다 소분류가 다를 수 있어 항목 기준 이름을 우선)
    item_code_name = {}  # (id, code) -> 표시 이름

    for it in ITEMS:
        p = raw_dir / f"{it['id']}.json"
        if not p.is_file():
            raise SystemExit(f"원본 없음: {p}")
        d = json.loads(p.read_text(encoding="utf-8"))
        rows_out = []
        seen_code_names = {}
        for r in d["rows"]:
            yk = r.get("ykiho") or ""
            name = (r.get("yadmNm") or "").strip()
            if not name or not yk:
                continue
            try:
                lo = int(float(r.get("minPrc") or 0))
                hi = int(float(r.get("maxPrc") or 0))
            except Exception:
                continue
            cd = str(r.get("npayDtlDivCd") or "")
            if not cd:
                continue
            sggu_nm = (r.get("sgguCdNm") or "").strip()
            si = sidx_of(str(r.get("sidoCd") or ""), (r.get("sidoCdNm") or "").strip(), sggu_nm)
            if si is None:
                raise SystemExit(f"알 수 없는 시·도: {r.get('sidoCd')} {r.get('sidoCdNm')}")
            # 0원만 신고한 기관도 사전에는 남긴다(전국 기관 수 70,383곳 유지) — 가격 행만 뺀다.
            if yk not in inst:
                x = r.get("xaxsWgs84Cordnt")
                y = r.get("yaxsWgs84Cordnt")
                try:
                    x = round(float(x), 6) if x not in (None, "") else 0
                    y = round(float(y), 6) if y not in (None, "") else 0
                except Exception:
                    x, y = 0, 0
                inst[yk] = {
                    "n": name,
                    "cl": (r.get("clCdNm") or "").strip(),
                    "si": si,
                    "sg": sggu_nm,
                    "a": (r.get("addr") or "").strip(),
                    "x": x, "y": y,
                    "t": (r.get("yadmGdTelnoTxt") or "").strip(),
                }
            if lo <= 0 or hi <= 0:
                # 0원 신고 행은 최저가 비교에서 제외 (무료/미신고)
                item_zero[it["id"]] += 1
                continue
            if hi < lo:
                lo, hi = hi, lo
            adt = int(r.get("adtFrDd") or 0)
            rows_out.append((yk, cd, lo, hi, adt))
            code_total[cd] += 1
            if cd not in seen_code_names:
                seen_code_names[cd] = clean_code_name(it["n"], r.get("npaySdivCdNm"), r.get("npayDtlDivCdNm"))
        for cd, nm in seen_code_names.items():
            item_code_name[(it["id"], cd)] = nm
        item_rows_raw[it["id"]] = rows_out

    # ── 2) 색인 목록: 종별 · 시군구 · 세부코드 ─────────────────────────────
    cl_vals = [i["cl"] for i in inst.values()]
    cl_cnt = Counter(cl_vals)
    cl_list = [c for c in CL_ORDER if c in cl_cnt] + [c for c in sorted(cl_cnt) if c not in CL_ORDER]
    cl_idx = {c: i for i, c in enumerate(cl_list)}

    sggu_cnt = Counter(i["sg"] for i in inst.values())
    # 시군구는 시·도 순서 → 같은 시·도 안에서는 이름순
    sg_keys = sorted({(i["si"], i["sg"]) for i in inst.values()})
    sg_list = []
    sg_idx = {}
    for si, sg in sg_keys:
        sg_idx[(si, sg)] = len(sg_list)
        sg_list.append(sg)

    # 세부코드: ITEMS 순서 → 항목 안에서는 신고 건수 많은 순
    code_list = []  # [code, display]
    code_idx = {}
    for it in ITEMS:
        cds = [cd for cd, _ in Counter(c for (_, c, _, _, _) in item_rows_raw[it["id"]]).most_common()]
        for cd in cds:
            if cd not in code_idx:
                code_idx[cd] = len(code_list)
                code_list.append([cd, item_code_name.get((it["id"], cd), cd)])

    # ── 3) 시·도별 기관 사전 파일 ─────────────────────────────────────────
    by_sido = [[] for _ in SIDOS]
    for yk, v in inst.items():
        by_sido[v["si"]].append(yk)
    dict_pos = {}  # ykiho → 그 시·도 사전 안의 인덱스
    dict_out = []
    for si, (sid, snm, _) in enumerate(SIDOS):
        yks = sorted(by_sido[si], key=lambda k: (inst[k]["sg"], inst[k]["n"], k))
        arr = []
        for j, yk in enumerate(yks):
            dict_pos[yk] = j
            v = inst[yk]
            arr.append([v["n"], cl_idx[v["cl"]], sg_idx[(si, v["sg"])], v["a"], v["x"], v["y"], v["t"], yk])
        dict_out.append((sid, snm, arr))

    # ── 4) 항목별 가격 행 ────────────────────────────────────────────────
    # 행: [sidoIdx, dictIdx, codeIdx, minPrc, (maxPrc if different), adtFrDd]
    items_idx = []
    item_files = []
    for it in ITEMS:
        rows = []
        seen_inst = set()
        bs = [0] * len(SIDOS)       # 시·도별 행 수
        bi = [0] * len(SIDOS)       # 시·도별 기관 수
        bl = [0] * len(SIDOS)       # 시·도별 최저가
        bi_set = [set() for _ in SIDOS]
        mids = []
        lo_all, hi_all = 0, 0
        codes_of_item = []
        for yk, cd, lo, hi, adt in item_rows_raw[it["id"]]:
            v = inst[yk]
            si = v["si"]
            ci = code_idx[cd]
            if ci not in codes_of_item:
                codes_of_item.append(ci)
            r = [si, dict_pos[yk], ci, lo] if lo == hi else [si, dict_pos[yk], ci, lo, hi]
            r.append(adt)
            rows.append(r)
            seen_inst.add(yk)
            bs[si] += 1
            bi_set[si].add(yk)
            if bl[si] == 0 or lo < bl[si]:
                bl[si] = lo
            mids.append((lo + hi) // 2 if (lo + hi) % 2 == 0 else (lo + hi) / 2)
            if lo_all == 0 or lo < lo_all:
                lo_all = lo
            if hi > hi_all:
                hi_all = hi
        for si in range(len(SIDOS)):
            bi[si] = len(bi_set[si])
        # 시·도 → 가격 낮은순(같으면 이름순은 화면에서) 정렬
        rows.sort(key=lambda r: (r[0], r[3], r[1], r[2]))
        mids.sort()
        n = len(mids)
        if n:
            med = mids[n // 2] if n % 2 else (mids[n // 2 - 1] + mids[n // 2]) / 2
            med = int(round(med))
        else:
            med = 0
        items_idx.append({
            "id": it["id"], "n": it["n"], "g": it["g"], "q": it["q"],
            "c": codes_of_item,
            "rows": len(rows), "insts": len(seen_inst),
            "med": med, "lo": lo_all, "hi": hi_all,
            "bs": bs, "bi": bi, "bl": bl,
            "z": item_zero.get(it["id"], 0),
        })
        item_files.append((it["id"], rows))

    # ── 5) 쓰기 ─────────────────────────────────────────────────────────
    # 시군구 → 시·도 인덱스 (같은 이름이 여러 시·도에 있으면 배열, 예: 고성군 → 강원/경남)
    sg_sidos = {sg: [] for sg in sg_list}
    for si, sg in sg_keys:
        sg_sidos[sg].append(si)
    sgs = []
    for sg in sg_list:
        v = sg_sidos[sg]
        sgs.append(v[0] if len(v) == 1 else v)
    sido_counts = [len(a) for _, _, a in dict_out]
    # pubYm 은 원본에서 확인한 대표값(202608) — 상세 분포는 DESIGN.md 참고
    index = {
        "u": BUILD_VER,
        "src": SRC,
        "pub": "202608",
        "adt": "20260903",
        "nt": len(inst),
        "s": [{"id": sid, "n": snm, "f": f"hira_dict_{sid}", "c": sido_counts[i]} for i, (sid, snm, _) in enumerate(dict_out)],
        "k": cl_list,
        "sg": sg_list,
        "sgs": sgs,
        "c": code_list,
        "items": items_idx,
    }

    written = []

    def write(name, js):
        p = out_dir / name
        p.write_text(js, encoding="utf-8")
        raw_b = p.stat().st_size
        gz_b = len(gzip.compress(js.encode("utf-8"), 9))
        written.append((name, raw_b, gz_b))

    write("hira_index.js",
          "/* 💉 심평원 비급여 — 분할 인덱스 (25개 항목 · 17개 시·도) · %s 생성 · 수기 수정 금지 */\n"
          "window.HIRA_IDX=%s;\n" % (BUILD_VER, json.dumps(index, ensure_ascii=False, separators=(",", ":"))))

    for sid, snm, arr in dict_out:
        write(f"hira_dict_{sid}.js",
              "/* 💉 심평원 비급여 — 기관 사전:%s (%d곳) · %s 생성 · 수기 수정 금지 */\n"
              "window.HIRA_DICT=window.HIRA_DICT||{};window.HIRA_DICT['%s']=%s;\n"
              % (snm, len(arr), BUILD_VER, sid, json.dumps(arr, ensure_ascii=False, separators=(",", ":"))))

    for item_id, rows in item_files:
        write(f"hira_{item_id}.js",
              "/* 💉 심평원 비급여 — 가격 행:%s (%d행) · %s 생성 · 수기 수정 금지 */\n"
              "window.HIRA_ITEMS=window.HIRA_ITEMS||{};window.HIRA_ITEMS['%s']=%s;\n"
              % (item_id, len(rows), BUILD_VER, item_id, json.dumps(rows, ensure_ascii=False, separators=(",", ":"))))

    return index, dict_out, item_files, written


def print_sizes(written):
    print("\n📦 생성 파일 용량 (raw / gzip-9)")
    tot_r = tot_g = 0
    for name, r, g in written:
        tot_r += r
        tot_g += g
        print(f"  {name:<28} {r/1024:9.1f} KB   {g/1024:8.1f} KB gz")
    print(f"  {'합계 (' + str(len(written)) + '개)':<28} {tot_r/1024:9.1f} KB   {tot_g/1024:8.1f} KB gz")
    return tot_r, tot_g


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=".", help="사이트 루트 (parenting-info-site)")
    ap.add_argument("--work-dir", default="../tmp-work/npay-hira", help="원본(raw/<id>.json) 폴더")
    ap.add_argument("--out", default="assets/data/nonpay", help="출력 폴더 (사이트 기준)")
    ap.add_argument("--check", action="store_true", help="빌드 후 서산시 대상포진 검증 출력")
    args = ap.parse_args()

    site = Path(args.site).resolve()
    work = Path(args.work_dir)
    if not work.is_absolute():
        work = (site / work).resolve()
    out_dir = Path(args.out)
    if not out_dir.is_absolute():
        out_dir = site / out_dir

    index, dict_out, item_files, written = build(work, out_dir)
    print_sizes(written)
    print(f"\n항목 {len(index['items'])}개 · 시·도 {len(index['s'])}개 · 세부코드 {len(index['c'])}개 · 시군구 {len(index['sg'])}개 · 종별 {len(index['k'])}개")
    tot_rows = sum(it['rows'] for it in index['items'])
    tot_inst = sum(len(a) for _, _, a in dict_out)
    print(f"행 {tot_rows:,} · 기관 사전 {tot_inst:,}곳 · 0원 제외 {sum(it['z'] for it in index['items'])}행")
    for it in index['items']:
        print(f"  · {it['id']:<13} {it['n']:<12} {it['rows']:>7,}행  {it['insts']:>6,}곳  중간값 {it['med']:>8,}  {it['lo']:,}~{it['hi']:,}  z={it['z']}")

    if args.check:
        # 충남 서산시 대상포진: 57곳(의원 53 + 종합병원 2 + 병원 1 + 한방병원 1) · 싱그릭스 43곳 최저 220,000
        si = next(i for i, s in enumerate(index['s']) if s['id'] == 'chungnam')
        sg_idx = index['sg'].index('서산시')
        dict_arr = next(a for sid, _, a in dict_out if sid == 'chungnam')
        rows = next(r for iid, r in item_files if iid == 'shingles')
        codes = index['c']
        sh = [r for r in rows if r[0] == si and dict_arr[r[1]][2] == sg_idx]
        insts = {r[1] for r in sh}
        cls = Counter(dict_arr[di][1] for di in insts)
        print("\n✅ 검증 — 충남 서산시 대상포진")
        print("  기관", len(insts), "· 행", len(sh), "· 종별", {index['k'][k]: v for k, v in cls.items()})
        per_code = _count_insts_per_code(sh)
        print("  세부코드별 기관 수:", {codes[ci][1]: len(v) for ci, v in per_code.items()})
        single = [r for r in sh if codes[r[2]][1] == '싱그릭스']
        single.sort(key=lambda r: r[3])
        print("  싱그릭스 최저 5곳:", [(dict_arr[r[1]][0], r[3]) for r in single[:5]])


def _count_insts_per_code(rows):
    out = {}
    for r in rows:
        out.setdefault(r[2], set()).add(r[1])
    return out


if __name__ == "__main__":
    main()
