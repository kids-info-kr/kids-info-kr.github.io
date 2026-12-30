#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🌸 aT 화훼유통정보시스템(flower.at.or.kr) 꽃 시세 갱신 스크립트.

`assets/data/flower_prices.js` (window.FLOWER_PRICES)를 만든다.
  - 주간 경매정산통계(stat_<공판장코드>.xls) → 부류(절화·관엽·난·기타) 매핑 + 공판장×부류별 '최근 경매일' 결정
  - 일자별 경매동향(<YYYYMMDD>_<공판장코드>.xls) → 품목·품종·등급별 속수량/최저·최고·평균 단가

flower.at.or.kr 은 해외 IP 를 막아서(타임아웃) 이 작업환경 shell 에서는 직접 내려받을 수 없다.
원격 브라우저(한국 IP)로 아래 URL 을 열어 downloads/ 에 받은 뒤 raw-dir 로 옮기고 build 한다.

  1) 주간 통계 (공판장 7곳 · 최근 8일):
     https://flower.at.or.kr/excel/excelDownLoadHaa00_new.do?excelNm=경매정산통계&type=day
       &searchStrDate=YYYY-MM-DD&searchEndDate=YYYY-MM-DD
       &gubn[]=2&flower[]=1&flower[]=2&flower[]=3&flower[]=4&flower[]=5&market[]=<공판장코드>
     → downloads/경매정산통계.xls 를 `stat_<공판장코드>.xls` 로 옮긴다 (내용은 xlsx).
  2) 일자별 경매동향 (공판장×날짜) — `plan` 이 출력하는 URL:
     https://flower.at.or.kr/excel/excelDownLoad.do?excelNm=일자별 경매동향&saleDate=YYYY-MM-DD&cmpCd=<공판장코드>
     → downloads/일자별 경매동향.xls 를 `<YYYYMMDD>_<공판장코드>.xls` 로 옮긴다 (BIFF xls).

사용법:
  python3 scripts/update_flower_prices.py plan  --raw-dir tmp-work/flower-refresh
  python3 scripts/update_flower_prices.py build --raw-dir tmp-work/flower-refresh --elapsed-sec 180 --bust 20261230fl
  python3 scripts/update_flower_prices.py fetch --raw-dir tmp-work/flower-refresh   # 한국 IP 전용 (타임아웃 15초)

build 는 같은 폴더의 두 사이트(kids-info-kr.github.io · parenting-info-site)에 기록하고,
--bust 를 주면 market/index.html 의 `flower_prices.js?v=...` 캐시버스터도 갱신한다.
파일 쓰기는 tmp + fsync + os.replace + 재판독 JSON 검증을 거친다.
"""
import argparse
import collections
import datetime
import io
import json
import os
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import warnings

warnings.filterwarnings('ignore')

SCRIPT = os.path.realpath(__file__)
REPO = os.path.dirname(os.path.dirname(SCRIPT))            # .../kids-info-kr.github.io
MIRROR = os.path.join(os.path.dirname(REPO), 'parenting-info-site')

# (공판장코드, 짧은이름, 전체이름) — 화면·드롭다운 순서
MARKETS = [
    ('0000000001', '양재', 'aT화훼공판장(양재)'),
    ('1508500020', '부산엄궁', '부산화훼공판장(엄궁)'),
    ('6068207466', '부경강동', '부산경남화훼농협(강동)'),
    ('4108212335', '광주풍암', '광주원예농협(풍암)'),
    ('3848200087', '음성', '한국화훼농협(음성)'),
    ('6158209828', '김해', '영남화훼(김해)'),
    ('7368200686', '고양', '한국화훼농협(고양)'),
]
CATS = ['절화', '관엽', '난', '기타']
# 품목 단위 매칭 실패 시 보완 (기존 build2.py 규칙 그대로)
FALLBACK_CAT = {'장미': '절화', '튜울립': '절화', '튤립': '절화', '천일홍': '절화'}

NOTE = ('공판장·부류별 최근 경매일(1주일 내 · 거래가 1~2품목뿐인 날은 직전 경매일로 대체) '
        '일자별 경매결과 — 속수량(단/속)과 최저·최고·평균 단가(원)')
SOURCE = 'aT 화훼유통정보시스템 (flower.at.or.kr)'
SOURCE_URL = 'https://flower.at.or.kr/main/flowerMain.do'
LIST_URL = 'https://flower.at.or.kr/hab09/hab09.do'
HEADER = ('/* 자동 생성: aT 화훼유통정보시스템 (flower.at.or.kr) 일자별 경매결과 — '
          '공판장 7곳 × 절화·관엽·난 최근 경매일 품목·품종·등급별 속수량/최저·최고·평균 단가 */\n')
KST = datetime.timezone(datetime.timedelta(hours=9))

STAT_URL = ('https://flower.at.or.kr/excel/excelDownLoadHaa00_new.do'
            '?excelNm=%EA%B2%BD%EB%A7%A4%EC%A0%95%EC%82%B0%ED%86%B5%EA%B3%84&type=day'
            '&searchStrDate={start}&searchEndDate={end}'
            '&gubn[]=2&flower[]=1&flower[]=2&flower[]=3&flower[]=4&flower[]=5&market[]={code}')
DAILY_URL = ('https://flower.at.or.kr/excel/excelDownLoad.do'
             '?excelNm=%EC%9D%BC%EC%9E%90%EB%B3%84%20%EA%B2%BD%EB%A7%A4%EB%8F%99%ED%96%A5'
             '&saleDate={date}&cmpCd={code}')


# ────────────────────────── 파일 찾기 ──────────────────────────
def stat_path(raw_dir, code):
    for name in (f'stat_{code}.xls', f'stat_{code}.xlsx', f'{code}.xls', f'{code}.xlsx'):
        p = os.path.join(raw_dir, name)
        if os.path.exists(p):
            return p
    if code == '0000000001':  # 2026-12-27 수집 당시 양재 통계 파일 이름
        p = os.path.join(raw_dir, 'yangjae_all_week.xlsx')
        if os.path.exists(p):
            return p
    return None


def daily_path(raw_dir, code, date):
    ymd = date.replace('-', '')
    for name in (f'{ymd}_{code}.xls', f'{ymd}_{code}.xlsx'):
        p = os.path.join(raw_dir, name)
        if os.path.exists(p):
            return p
    return None


# ────────────────────────── 엑셀 읽기 ──────────────────────────
def load_stat(path):
    """주간 경매정산통계 xlsx → [{gb,pm,gm,qty,dt}] (날짜 없는 계 행 제외)."""
    import openpyxl
    with open(path, 'rb') as f:
        wb = openpyxl.load_workbook(io.BytesIO(f.read()), data_only=True)
    ws = wb.active
    out = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        if not r or not r[0] or r[0] == '부류':
            continue
        gb = str(r[0]).strip()
        pm = str(r[1]).strip() if r[1] else ''
        gm = str(r[2]).strip() if r[2] else ''
        qty = r[3] or 0
        dt = r[8] if len(r) > 8 else None
        if not dt:
            continue
        out.append(dict(gb=gb, pm=pm, gm=gm, qty=float(qty), dt=str(dt)[:10]))
    return out


def load_daily(path):
    """일자별 경매동향 xls → [{pm,gm,lv,qty,mn,mx,avg}]."""
    import xlrd
    sh = xlrd.open_workbook(path).sheet_by_index(0)
    out = []
    for r in range(1, sh.nrows):
        v = [sh.cell_value(r, c) for c in range(min(7, sh.ncols))]
        if not v or not str(v[0]).strip():
            continue
        out.append(dict(pm=str(v[0]).strip(), gm=str(v[1]).strip(), lv=str(v[2]).strip(),
                        qty=float(v[3] or 0), mn=float(v[4] or 0), mx=float(v[5] or 0),
                        avg=float(v[6] or 0)))
    return out


# ────────────────────────── 날짜 결정 & 빌드 ──────────────────────────
def compute_picks(stat_rows):
    """공판장 1곳의 주간 통계 → {부류: 최근 경매일}. 거래가 미미한 날(행<10·수량<500)은 직전 경매일로 대체."""
    agg = collections.defaultdict(lambda: [0, 0.0])
    for s in stat_rows:
        a = agg[(s['gb'], s['dt'])]
        a[0] += 1
        a[1] += s['qty']
    bycat = collections.defaultdict(list)
    for (gb, dt), a in agg.items():
        bycat[gb].append((dt, a[0], a[1]))
    picks = {}
    for gb in CATS:
        ds = sorted(bycat.get(gb, []))
        if not ds:
            continue
        pick = None
        for dt, rows, qty in reversed(ds):
            if rows >= 10 or qty >= 500:
                pick = dt
                break
        picks[gb] = pick or ds[-1][0]
    return picks


def build_data(raw_dir):
    """raw_dir 의 통계·일자별 엑셀로 window.FLOWER_PRICES 데이터(dict)를 만든다."""
    markets_out = []
    items = []
    missing = []
    unmatched = []
    anomalies = []          # 원본 단가 모순(최저>평균 또는 평균>최고 등) → 제외
    daily_cache = {}
    for mi, (code, nm, full) in enumerate(MARKETS):
        sp = stat_path(raw_dir, code)
        if not sp:
            missing.append(f'stat_{code}.xls')
            continue
        stat = load_stat(sp)
        picks = compute_picks(stat)
        gbmap = collections.defaultdict(list)     # (pm,gm,dt) -> [gb]
        itemptgb = collections.defaultdict(set)   # pm -> {gb}
        for s in stat:
            gbmap[(s['pm'], s['gm'], s['dt'])].append(s['gb'])
            itemptgb[s['pm']].add(s['gb'])
        dates = {}
        by = collections.OrderedDict()
        count = 0
        for gb in CATS:
            dt = picks.get(gb)
            if not dt:
                continue
            dp = daily_path(raw_dir, code, dt)
            if not dp:
                missing.append(f'{dt.replace("-", "")}_{code}.xls')
                continue
            if dp not in daily_cache:
                daily_cache[dp] = load_daily(dp)
            rows = daily_cache[dp]
            n = 0
            for x in rows:
                cand = gbmap.get((x['pm'], x['gm'], dt))
                if cand:
                    gb_of = cand[0]
                else:
                    c2 = itemptgb.get(x['pm'])
                    if c2 and len(c2) == 1:
                        gb_of = list(c2)[0]
                    elif x['pm'] in FALLBACK_CAT:
                        gb_of = FALLBACK_CAT[x['pm']]
                    else:
                        unmatched.append((nm, dt, gb, x['pm'], x['gm'], x['lv']))
                        continue
                if gb_of != gb:
                    continue
                q = int(round(x['qty']))
                lo = int(round(x['mn']))
                hi = int(round(x['mx']))
                a = int(round(x['avg']))
                if lo <= 0 or hi <= 0 or a <= 0 or lo > a or hi < a:
                    # flower.at.or.kr 원본 엑셀의 단가 모순 행(예: 12-30 부경강동 국화 금수 보통 평균 1,557 < 최저 3,300)
                    # — 화면에 최저>평균 모순이 노출되므로 넣지 않는다.
                    anomalies.append((nm, dt, gb, x['pm'], x['gm'], x['lv'], q, lo, hi, a))
                    continue
                n += 1
                it = collections.OrderedDict()
                it['m'] = mi
                it['b'] = gb
                it['p'] = x['pm']
                it['g'] = x['gm']
                if x['lv'] and x['lv'] != '없음':
                    it['l'] = x['lv']
                it['q'] = q
                if lo != a:
                    it['mn'] = lo
                if hi != a:
                    it['mx'] = hi
                it['a'] = a
                it['d'] = dt
                items.append(it)
            if n:
                dates[gb] = dt
                by[gb] = n
                count += n
        if count:
            markets_out.append(collections.OrderedDict([
                ('id', code), ('nm', nm), ('full', full), ('dates', dates), ('count', count), ('by', by),
            ]))
        else:
            missing.append(f'{nm} 경매자료 0건')
    if missing:
        raise SystemExit('❗ 내려받지 않은 원본 파일이 있습니다:\n  ' + '\n  '.join(missing))
    cat_order = {c: i for i, c in enumerate(CATS)}
    items.sort(key=lambda it: (it['m'], cat_order.get(it['b'], 9), it['p'], it['g'], it.get('l', ''), it['d']))
    updated = max((it['d'] for it in items), default='')
    return collections.OrderedDict([
        ('updatedAt', updated),
        ('elapsedSec', 0),       # 호출자가 채움
        ('generatedAt', ''),
        ('source', SOURCE),
        ('sourceUrl', SOURCE_URL),
        ('listUrl', LIST_URL),
        ('note', NOTE),
        ('markets', markets_out),
        ('items', items),
    ]), len(unmatched), unmatched, anomalies


# ────────────────────────── 안전한 파일 쓰기 ──────────────────────────
def atomic_write(path, text):
    """tmp 파일에 쓰고 fsync → os.replace. 같은 폴더에 원자적으로 교체."""
    d = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(prefix='.' + os.path.basename(path) + '.', suffix='.tmp', dir=d)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    try:
        dfd = os.open(d, os.O_RDONLY)
        try:
            os.fsync(dfd)
        finally:
            os.close(dfd)
    except OSError:
        pass


def atomic_write_bytes(path, data):
    d = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(prefix='.' + os.path.basename(path) + '.', suffix='.tmp', dir=d)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def js_text(data):
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    return HEADER + 'window.FLOWER_PRICES = ' + payload + ';\n'


def write_js(paths, data):
    text = js_text(data)
    for p in paths:
        atomic_write(p, text)
        # 재판독 JSON 검증
        back = open(p, encoding='utf-8').read()
        m = re.search(r'window\.FLOWER_PRICES\s*=\s*(\{.*\})\s*;\s*$', back, re.S)
        if not m:
            raise SystemExit(f'❗ 재판독 실패(형식): {p}')
        d2 = json.loads(m.group(1))
        if len(d2['items']) != len(data['items']) or len(d2['markets']) != len(data['markets']):
            raise SystemExit(f'❗ 재판독 실패(건수 불일치): {p}')
        if d2['updatedAt'] != data['updatedAt']:
            raise SystemExit(f'❗ 재판독 실패(기준일 불일치): {p}')
        n = sum(mk['count'] for mk in d2['markets'])
        if n != len(d2['items']):
            raise SystemExit(f'❗ 검증 실패(markets.count 합 {n} ≠ items {len(d2["items"])})')
    return text


def update_bust(paths, bust):
    pat = re.compile(r'(flower_prices\.js\?v=)[0-9A-Za-z]+')
    for p in paths:
        if not os.path.exists(p):
            continue
        s = open(p, encoding='utf-8').read()
        s2, n = pat.subn(lambda m: m.group(1) + bust, s)
        if n:
            atomic_write(p, s2)


# ────────────────────────── 명령 ──────────────────────────
def cmd_plan(args):
    raw = args.raw_dir
    need = []
    seen = set()
    for mi, (code, nm, full) in enumerate(MARKETS):
        sp = stat_path(raw, code)
        if not sp:
            print(f'[통계 없음] {nm}({code}) → stat_{code}.xls 를 먼저 받으세요:')
            print('   ' + STAT_URL.format(start=args.start, end=args.end, code=code))
            continue
        stat = load_stat(sp)
        picks = compute_picks(stat)
        print(f'== {nm} ({code}) [{os.path.basename(sp)}]')
        for gb in CATS:
            dt = picks.get(gb)
            if not dt:
                continue
            dp = daily_path(raw, code, dt)
            mark = 'OK' if dp else '필요'
            print(f'   {gb:3s} pick={dt}  일자별 엑셀 {mark}')
            if not dp and (code, dt) not in seen:
                seen.add((code, dt))
                need.append((code, nm, dt))
    if need:
        print('\n# 원격 브라우저(한국 IP)로 열어 downloads/ 에 받은 뒤 파일명을 바꿔 raw-dir 로 옮기세요:')
        for code, nm, dt in need:
            print(f'{dt.replace("-", "")}_{code}.xls  <-  ' + DAILY_URL.format(date=dt, code=code))
    else:
        print('\n모든 일자별 엑셀이 준비되었습니다. build 를 실행하세요.')


def cmd_fetch(args):
    raw = args.raw_dir
    os.makedirs(raw, exist_ok=True)
    today = datetime.datetime.now(KST).date()
    end = args.end or today.isoformat()
    start = args.start or (today - datetime.timedelta(days=7)).isoformat()
    timeout = args.timeout
    t0 = time.time()

    def get(url, out_path, label):
        t = time.time()
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                data = r.read()
        except Exception as e:  # noqa
            raise SystemExit(f'❗ {label} 다운로드 실패({time.time()-t:.1f}s, timeout={timeout}s): {e}\n'
                             f'   url: {url}')
        atomic_write_bytes(out_path, data)
        print(f'  dd {label} {len(data):,}B {time.time()-t:.1f}s')

    print(f'# flower.at.or.kr 직접 내려받기 (기간 {start}~{end}, 타임아웃 {timeout}s)')
    for code, nm, full in MARKETS:
        get(STAT_URL.format(start=start, end=end, code=code),
            os.path.join(raw, f'stat_{code}.xls'), f'stat {nm}')
    for code, nm, full in MARKETS:
        sp = stat_path(raw, code)
        if not sp:
            continue
        for gb, dt in compute_picks(load_stat(sp)).items():
            out = os.path.join(raw, f'{dt.replace("-", "")}_{code}.xls')
            if os.path.exists(out):
                continue
            get(DAILY_URL.format(date=dt, code=code), out, f'daily {nm} {dt} {gb}')
    print(f'완료: {time.time()-t0:.1f}초')


def cmd_build(args):
    raw = args.raw_dir
    data, n_unmatched, unmatched, anomalies = build_data(raw)
    elapsed = args.elapsed_sec
    if elapsed is None:
        out0 = args.out[0] if args.out else os.path.join(REPO, 'assets', 'data', 'flower_prices.js')
        try:
            m = re.search(r'window\.FLOWER_PRICES\s*=\s*(\{.*\})\s*;\s*$', open(out0, encoding='utf-8').read(), re.S)
            elapsed = json.loads(m.group(1)).get('elapsedSec', 0) if m else 0
        except Exception:
            elapsed = 0
    data['elapsedSec'] = int(elapsed)
    data['generatedAt'] = datetime.datetime.now(KST).isoformat(timespec='seconds')
    outs = args.out or [os.path.join(REPO, 'assets', 'data', 'flower_prices.js'),
                        os.path.join(MIRROR, 'assets', 'data', 'flower_prices.js')]
    text = write_js(outs, data)
    if args.bust:
        htmls = [os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(o))), 'market', 'index.html') for o in outs]
        update_bust(htmls, args.bust)
    total = len(data['items'])
    print(f'✅ flower_prices.js 기록 완료 — {len(text.encode("utf-8")):,}B · {total:,}건 · 기준일 {data["updatedAt"]} · '
          f'elapsedSec {data["elapsedSec"]}s · 매칭실패 {n_unmatched}행 · 단가이상치 제외 {len(anomalies)}행')
    for mk in data['markets']:
        print(f'   {mk["nm"]:5s} {mk["count"]:5d}  ' + ' '.join(f'{k}:{v}' for k, v in mk["by"].items()) +
              '  (' + ' '.join(f'{k}={v}' for k, v in mk["dates"].items()) + ')')
    if args.bust:
        print(f'   캐시버스터 → flower_prices.js?v={args.bust}')
    if n_unmatched:
        print('   매칭실패 샘플:', unmatched[:10])
    if anomalies:
        print('   단가이상치(최저>평균 또는 평균>최고) 제외:', anomalies[:10])


def main():
    ap = argparse.ArgumentParser(description='🌸 aT 화훼공판장 꽃 시세 갱신')
    sub = ap.add_subparsers(dest='cmd', required=True)

    p = sub.add_parser('plan', help='주간 통계에서 최근 경매일을 골라 필요한 일자별 엑셀 URL 출력')
    p.add_argument('--raw-dir', required=True)
    p.add_argument('--start', default=(datetime.datetime.now(KST).date() - datetime.timedelta(days=7)).isoformat(),
                   help='통계 검색 시작일(참고용, URL 안내에만 쓰임)')
    p.add_argument('--end', default=datetime.datetime.now(KST).date().isoformat())
    p.set_defaults(func=cmd_plan)

    p = sub.add_parser('fetch', help='(한국 IP 전용) 통계·일자별 엑셀 직접 다운로드')
    p.add_argument('--raw-dir', required=True)
    p.add_argument('--start')
    p.add_argument('--end')
    p.add_argument('--timeout', type=float, default=15.0, help='요청당 타임아웃(초), 기본 15')
    p.set_defaults(func=cmd_fetch)

    p = sub.add_parser('build', help='raw-dir → flower_prices.js 생성(+동기화·캐시버스터)')
    p.add_argument('--raw-dir', required=True)
    p.add_argument('--elapsed-sec', type=int, default=None,
                   help='이번 수집 소요 시간(초) 실측값. 생략하면 기존 파일 값 유지')
    p.add_argument('--bust', default=None, help='market/index.html 캐시버스터 값 (예: 20261230fl)')
    p.add_argument('--out', action='append', help='출력 경로(여러 번 지정 가능). 기본: 두 사이트 폴더')
    p.set_defaults(func=cmd_build)

    args = ap.parse_args()
    args.func(args)


if __name__ == '__main__':
    main()
