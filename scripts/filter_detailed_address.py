#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""육아온 데이터에서 상세주소(도로명 건물번호·지번)가 없는 항목을 제외한다.

- `hasDetailedAddress(address)`:
  1. `[*미고시]`, `(미고시)`, `(동문동, 아파트명)` 같은 괄호 주석을 안쪽부터 반복해서 지운다.
  2. 남은 주소에 도로명 건물번호(예: `문화마을3로 5-5`, `대학로 65번길 19`, `성대로17길 지하 52`)
     또는 지번(예: `가구리 123-4`, `산 12`, `동문동 361-3`, `1번지`)이 있는 경우에만
     상세주소가 있는 것으로 본다.
  3. `충청남도 서산시 동문동`, `충청남도 서산시 고북면 가구리`, `충청남도 계룡시`처럼
     시·도/시·군·구/읍·면·동·리에서 끝나고 번지가 없는 주소, 도로명만 있고 건물번호가 없는
     주소(예: `서울특별시 강남구 논현로 131길`)는 상세주소가 없는 것으로 본다.
- 필터링한 결과에 맞춰 `counts`(탭 배지·허브 타일), `districts`(지역 칩),
  그리고 `common.js`의 `REGIONS` 메타(counts·districts)를 다시 계산한다.
- 입장료·이용요금 비교(`prices`) 탭 항목은 주소 필드가 없으므로 그대로 둔다.
"""
import argparse
import copy
import json
import os
import re
import shutil
import sys

HANGUL = "가-힣"
ROAD_SUFFIX = r"(?:번길|번로|대로|로|길)"

# 도로명 + 건물번호: '...로 31', '...번영3길 7', '...문화마을3로 5-5', '...대학로 65번길 19',
# '...성대로17길 지하 52' 등. 뒤에 '로/길/대로/번길/번로'가 이어지면 건물번호가 아니라
# 도로명의 일부('논현로 131길', '테헤란로69길')이므로 제외한다.
RE_ROAD_NUMBER = re.compile(
    r"(?:대로|로|길)\s*(?:지하\s*)?\d+(?:-\d+)?(?![0-9])"
    r"(?!\s*" + ROAD_SUFFIX + r"(?![" + HANGUL + r"]))"
)
# 지번: '가구리 123-4', '동문동 361-3', '동문동252-2', '대로리 276-49',
# '중앙동7가 302-338'(동7가의 7은 번지가 아니므로 '가'가 바로 뒤에 오면 제외) 등.
RE_LOT_NUMBER = re.compile(
    r"(?:동|리|읍|면)\s*(?:산\s*)?\d+(?:-\d+)?(?![0-9])"
    r"(?!\s*(?:가|" + ROAD_SUFFIX + r")(?![" + HANGUL + r"]))"
)
# '가' 뒤의 번지: '칠성동2가 302-338'
RE_GA_NUMBER = re.compile(
    r"가\s*\d+(?:-\d+)?(?![0-9])(?!\s*" + ROAD_SUFFIX + r"(?![" + HANGUL + r"]))"
)
# 임야번호: '산 12', '산12-15', '산38번지'
RE_SAN_NUMBER = re.compile(r"(?:^|\s)산\s*\d+(?:-\d+)?(?![0-9])")
# '1번지', '790번지', '361-3번지'
RE_BUNJI = re.compile(r"(?<![0-9])\d+(?:-\d+)?\s*번지")
# 동/리 이름 없이 숫자만 남은 지번·블록 표기: '장안구 2162-6', '영종구 1631-9',
# '강동산하지구 37B 1L'(블록·로트), '황등 8길 -7' 등.
RE_STANDALONE_NUMBER = re.compile(r"^-?\d+(?:-\d+)?[A-Za-z]?$")

BRACKET_NOTE = re.compile(r"[\[\(（【][^\[\]\(\)（）【】]*[\]\)）】]")


def stripBracketedNotes(address):
    """주소에서 `[...]`, `(...)`, `（...）`, `【...】` 괄호 주석을 안쪽부터 반복해서 지운다."""
    s = "" if address is None else str(address)
    prev = None
    while prev != s:
        prev = s
        s = BRACKET_NOTE.sub(" ", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def hasDetailedAddress(address):
    """도로명 건물번호나 지번이 있는 상세주소인지 확인한다."""
    s = stripBracketedNotes(address)
    if not s:
        return False
    if (
        RE_ROAD_NUMBER.search(s)
        or RE_LOT_NUMBER.search(s)
        or RE_GA_NUMBER.search(s)
        or RE_SAN_NUMBER.search(s)
        or RE_BUNJI.search(s)
    ):
        return True
    # 주소 안의 공백/쉼표로 나눈 토큰 중에 숫자(또는 블록 문자)만 있는 토큰이 있으면
    # 번지·블록 번호로 본다. '78-503호', '140호'처럼 호수가 붙은 토큰은 제외한다.
    for token in re.split(r"[\s,]+", s):
        if RE_STANDALONE_NUMBER.match(token):
            return True
    return False


def load_js_data(path, var_name):
    """`var DATA = {...};` / `var EXTRA = {...};` 줄에서 JSON 객체를 읽고 원래 줄 위치를 반환한다."""
    with open(path, encoding="utf-8") as f:
        text = f.read()
    lines = text.split("\n")
    prefix = "  var %s = " % var_name
    for i, line in enumerate(lines):
        if line.startswith(prefix) and line.endswith(";"):
            obj = json.loads(line[len(prefix):-1])
            return lines, i, prefix, obj
    raise ValueError("데이터 줄을 찾을 수 없습니다: %s" % path)


def save_js_data(path, lines, idx, prefix, obj):
    new_line = prefix + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ";"
    lines = list(lines)
    lines[idx] = new_line
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))


def filter_region_tabs(tabs, removed_log, region_id, kind_label):
    """탭 항목에서 상세주소가 없는 항목을 제외하고, 제외 내역을 기록한다."""
    stats = {}
    for tab_id, tab in tabs.items():
        if not isinstance(tab, dict):
            continue
        items = tab.get("items")
        if not isinstance(items, list):
            continue
        kept = []
        removed = 0
        for item in items:
            address = item.get("address")
            if hasDetailedAddress(address):
                kept.append(item)
            else:
                removed += 1
                removed_log.append({
                    "region": region_id,
                    "file": kind_label,
                    "tab": tab_id,
                    "district": item.get("district"),
                    "name": item.get("name"),
                    "address": address,
                })
        if removed:
            tab["items"] = kept
        stats[tab_id] = {"before": len(items), "after": len(kept), "removed": removed}
    return stats


def recompute_counts(data, extra, stats_base, stats_extra):
    """필터링된 항목 수에 맞춰 counts·districts 를 다시 계산한다."""
    tabs = data.get("tabs", {})
    counts = data.get("counts", {})

    def tab_len(key):
        return len((tabs.get(key) or {}).get("items", []) or [])

    play_items = (tabs.get("play") or {}).get("items", []) or []
    prices_tab = tabs.get("prices") or {}
    prices_count = sum(len(g.get("items", []) or []) for g in prices_tab.get("groups", []) or [])

    counts["play"] = len(play_items)
    counts["free"] = sum(1 for it in play_items if it.get("tier") == "free")
    counts["paid"] = sum(1 for it in play_items if it.get("tier") == "paid")
    counts["medical"] = tab_len("medical")
    counts["prices"] = prices_count
    counts["food"] = tab_len("food")
    counts["parking"] = tab_len("parking")

    extra_tabs = (extra or {}).get("tabs", {}) or {}
    extra_counts = (extra or {}).get("counts", {}) if extra is not None else None
    for key in ("park", "library", "tour", "vet"):
        n = len((extra_tabs.get(key) or {}).get("items", []) or [])
        counts[key] = n
        if extra_counts is not None:
            extra_counts[key] = n
    data["counts"] = counts
    if extra is not None:
        extra["counts"] = extra_counts

    # 상세주소 필터 후 항목이 하나도 남지 않은 지역 칩은 빼서 빈 결과 칩이 남지 않게 한다.
    kept_districts = set()
    for tab in list(tabs.values()) + list(extra_tabs.values()):
        if not isinstance(tab, dict):
            continue
        for it in tab.get("items", []) or []:
            d = it.get("district")
            if d:
                kept_districts.add(d)
    old_districts = data.get("districts", []) or []
    new_districts = [d for d in old_districts if d in kept_districts]
    # 혹시 기존 목록에 없던 지역 값이 남아 있으면 뒤에 붙인다.
    for d in sorted(kept_districts):
        if d not in new_districts:
            new_districts.append(d)
    data["districts"] = new_districts
    return old_districts, new_districts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "data"))
    ap.add_argument("--report", default="")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    data_dir = os.path.abspath(args.data_dir)

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    files = sorted(f for f in os.listdir(data_dir) if f.endswith(".js") and f != "common.js")
    region_ids = []
    for f in files:
        rid = f[:-3]
        if rid.endswith("_extra"):
            rid = rid[:-6]
        if rid not in region_ids:
            region_ids.append(rid)

    removed_log = []
    report = {"regions": {}, "removed": removed_log}
    all_before = {}
    all_after = {}
    loaded = {}

    for rid in region_ids:
        base_path = os.path.join(data_dir, rid + ".js")
        extra_path = os.path.join(data_dir, rid + "_extra.js")
        blines, bidx, bprefix, data = load_js_data(base_path, "DATA")
        elines = eidx = eprefix = extra = None
        if os.path.exists(extra_path):
            elines, eidx, eprefix, extra = load_js_data(extra_path, "EXTRA")

        before_counts = copy.deepcopy(data.get("counts", {}))
        before_districts = list(data.get("districts", []) or [])
        stats_base = filter_region_tabs(data.get("tabs", {}), removed_log, rid, "base")
        stats_extra = filter_region_tabs((extra or {}).get("tabs", {}), removed_log, rid, "extra") if extra is not None else {}
        old_d, new_d = recompute_counts(data, extra, stats_base, stats_extra)
        after_counts = copy.deepcopy(data.get("counts", {}))

        for tab_id, st in list(stats_base.items()) + list(stats_extra.items()):
            all_before[tab_id] = all_before.get(tab_id, 0) + st["before"]
            all_after[tab_id] = all_after.get(tab_id, 0) + st["after"]

        report["regions"][rid] = {
            "counts_before": before_counts,
            "counts_after": after_counts,
            "tabs": {**stats_base, **stats_extra},
            "districts_removed": [d for d in old_d if d not in new_d],
        }
        loaded[rid] = {"data_path": base_path, "data_lines": blines, "data_idx": bidx, "data_prefix": bprefix,
                       "data": data, "extra_path": extra_path if extra is not None else None,
                       "extra_lines": elines, "extra_idx": eidx, "extra_prefix": eprefix, "extra": extra}

    # common.js의 REGIONS 메타도 같은 counts·districts로 맞춘다.
    common_path = os.path.join(data_dir, "common.js")
    with open(common_path, encoding="utf-8") as f:
        common_text = f.read()
    common_lines = common_text.split("\n")
    region_line_idx = None
    reg_prefix = "  var REGIONS = "
    regions = None
    for i, line in enumerate(common_lines):
        if line.startswith(reg_prefix) and line.endswith(";"):
            region_line_idx = i
            regions = json.loads(line[len(reg_prefix):-1])
            break
    if regions is None:
        raise ValueError("common.js에서 REGIONS를 찾을 수 없습니다: %s" % common_path)
    for reg in regions:
        rid = reg.get("id")
        if rid in loaded:
            reg["counts"] = copy.deepcopy(loaded[rid]["data"]["counts"])
            reg["districts"] = list(loaded[rid]["data"]["districts"])

    report["totals"] = {
        "before": all_before,
        "after": all_after,
        "removed": {k: all_before[k] - all_after[k] for k in all_before},
    }

    # 전체(가격표 포함) 합계
    for rid, item in loaded.items():
        if "prices" not in report["regions"][rid]["tabs"]:
            pass

    if not args.dry_run:
        for rid, item in loaded.items():
            save_js_data(item["data_path"], item["data_lines"], item["data_idx"], item["data_prefix"], item["data"])
            if item["extra"] is not None:
                save_js_data(item["extra_path"], item["extra_lines"], item["extra_idx"], item["extra_prefix"], item["extra"])
        common_lines[region_line_idx] = reg_prefix + json.dumps(regions, ensure_ascii=False, separators=(",", ":")) + ";"
        with open(common_path, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(common_lines))

    if args.report:
        with open(args.report, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=1)

    # 요약 출력
    print("== 카테고리별 (전국) ==")
    total_b = total_a = 0
    for tab_id in all_before:
        b, a = all_before[tab_id], all_after[tab_id]
        total_b += b; total_a += a
        print("  %-8s %6d -> %6d (제외 %d)" % (tab_id, b, a, b - a))
    print("  %-8s %6d -> %6d (제외 %d)" % ("합계", total_b, total_a, total_b - total_a))
    for rid in ("chungnam",):
        r = report["regions"][rid]
        print("\n== %s ==" % rid)
        for tab_id, st in r["tabs"].items():
            print("  %-8s %6d -> %6d (제외 %d)" % (tab_id, st["before"], st["after"], st["removed"]))
        print("  counts after:", r["counts_after"])
        print("  districts removed:", r["districts_removed"])
    print("\n제외 항목 로그: %d건" % len(removed_log))


if __name__ == "__main__":
    main()
