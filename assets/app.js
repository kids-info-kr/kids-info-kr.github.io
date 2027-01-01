/* ==========================================================================
   오늘 뭐하고 놀지? — 전국 생활정보 (실제 공공데이터 + 공식 홈페이지 확인판 v0.4, 2026-12-20)
   공통 스크립트:
   - 지역별 데이터(assets/data/<region_id>.js) 동적 로딩
   - 지역 상세 페이지: 탭·시·군·구 필터·검색·가격 2단(무료·유료)·현재 운영 상태·입장료 비교표
   - 카드 한 줄 공간 설명 + 지도/사진/리뷰 검색 버튼 + 이미지 필드 지원
   - 상단 통계 칩 클릭 → 해당 탭 이동
   - 허브: 시·도 + 시·군·구 검색 바로가기
   - 💬 기능·장소 요청 모달 (Google 설문 링크 / 복사)
   ========================================================================== */
(function () {
  'use strict';

  var SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
  if (!SCRIPT_SRC) {
    var sc = document.querySelector('script[src*="app.js"]');
    SCRIPT_SRC = sc ? sc.src : '';
  }
  var DATA_BASE = SCRIPT_SRC ? SCRIPT_SRC.replace(/app\.js(\?.*)?$/, 'data/') : 'assets/data/';
  /* 2026-12-29 좌표(lat/lng) 보강 — 수정된 지역 데이터 파일만 캐시버스터를 올린다(지역별 버전 맵). */
    var REGION_DATA_VER = {"chungnam":"20270101spa1","seoul":"20270101spa1","gyeonggi":"20270101ds2","incheon":"20270101ds1","busan":"20270101spa1","daegu":"20270101spa1","daejeon":"20270101ds1","gwangju":"20270101spa1","ulsan":"20270102pr10","sejong":"20270101fa","gangwon":"20270101spa1","chungbuk":"20270101spa1","jeonbuk":"20270101ds1","jeonnam":"20270101spa1","gyeongbuk":"20270101ds1","gyeongnam":"20270101spa1","jeju":"20270101spa1"};

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* 홈페이지 주소(home) 정규화 — 일부 지역 데이터에 스킴 없는 도메인(예: www.gaplib.go.kr)이 있어
     그대로 href에 쓰면 /region/ 기준 상대 경로(404)가 된다. 스킴이 없으면 https://를 붙이고,
     빈 값·'-' 같은 자리표시자는 링크를 만들지 않는다. (2026-12-31 QA) */
  function homeHref(value) {
    var h = String(value == null ? '' : value).trim();
    if (!h || h === '-' || h === '#') return '';
    if (/^https?:\/\//i.test(h)) return h;
    if (h.indexOf('//') === 0) return 'https:' + h;
    if (/^(mailto:|tel:)/i.test(h)) return h;
    return 'https://' + h.replace(/^\/+/, '');
  }

  function normalize(str) {
    return String(str == null ? '' : str).toLowerCase();
  }

  function getQueryParam(name) {
    var m = new RegExp('[?&]' + name + '=([^&]*)').exec(window.location.search);
    if (!m) return '';
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
  }

  /* ---------- 토스트 ---------- */
  var toastTimer = null;
  function showToast(message) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-show');
    }, 3000);
  }

  /* ---------- 복사 도우미 (지도 링크 복사 등) ----------
     피클 미니앱 화면에서는 브라우저 클립보드 API 가 동작하지 않으므로 쓰지 않는다.
     navigator.clipboard 를 먼저 쓰고, 실패하면 textarea + execCommand('copy') 로 시도한다. */
  function copyViaTextarea(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) {
      return false;
    }
  }
  /* 클립보드 복사: navigator.clipboard 우선, 안 되면 textarea + execCommand */
  function copyTextToClipboard(text, done) {
    function finish(ok) { done(!!ok); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { finish(true); }).catch(function () {
          finish(copyViaTextarea(text));
        });
        return;
      }
    } catch (e) { /* 아래 textarea 방식으로 이어서 시도 */ }
    finish(copyViaTextarea(text));
  }

  /* ---------- 링크 자리 클릭 안내 ---------- */
  function initPlaceholderLinks() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('[data-placeholder-link]') : null;
      if (!link) return;
      event.preventDefault();
      showToast(link.getAttribute('data-placeholder-link') || '링크 연결 자리입니다.');
    });
  }

  /* ---------- 🗺️ 네이버 지도: 안드로이드에서는 네이버 지도 앱으로 바로 열기 ----------
     - DOM 의 href 는 표준 https:// 그대로 두어 📋 복사·길게 누르기·iOS/PC 는 기존 https 링크를 그대로 쓴다.
     - 안드로이드에서 🗺️ 네이버 지도 버튼(.btn-map)을 누를 때만 네이버 지도 공식 intent:// 로 이동하고,
       앱이 없으면 browser_fallback_url 로 같은 https 주소를 브라우저에서 연다. */
  function naverMapIntentUrl(href) {
    if (!/Android/i.test(navigator.userAgent || '')) return '';
    href = String(href || '');
    if (!/^https:\/\/(m\.place\.naver\.com\/place\/|m\.map\.naver\.com\/)/.test(href)) return '';
    var fallback = encodeURIComponent(href);
    var place = href.match(/^https:\/\/m\.place\.naver\.com\/place\/(\d+)/);
    if (place) {
      return 'intent://place?id=' + place[1] +
        '&appname=kids-info-kr.github.io#Intent;scheme=nmap;package=com.nhn.android.nmap;S.browser_fallback_url=' +
        fallback + ';end';
    }
    var q = href.match(/[?&]query=([^&#]*)/);
    if (q) {
      return 'intent://search?query=' + q[1] +
        '&appname=kids-info-kr.github.io#Intent;scheme=nmap;package=com.nhn.android.nmap;S.browser_fallback_url=' +
        fallback + ';end';
    }
    return '';
  }
  function initNaverMapIntent() {
    window.YookaonNaverMapIntent = naverMapIntentUrl;
    document.addEventListener('click', function (event) {
      var link = event.target && event.target.closest
        ? event.target.closest('a.btn-map, a.btn-map-place, .np-links a, .price-map-links a') : null;
      if (!link) return;
      var intent = naverMapIntentUrl(link.getAttribute('href'));
      if (!intent) return;
      event.preventDefault();
      window.location.href = intent;
    });
  }

  /* ---------- 문자열 테이블 도우미 ---------- */
  var STRING_TABLE = window.YOOKAON_STRINGS || [];
  function sval(v) {
    if (typeof v === 'number') return STRING_TABLE[v] || '';
    return v == null ? '' : v;
  }

  /* ---------- 가격 2단(무료·유료) 분류 · 운영 상태 도우미 ---------- */
  var TIER_LIST = window.YOOKAON_TIERS || [];
  var TIER_MAP = {};
  TIER_LIST.forEach(function (t) { TIER_MAP[t.id] = t; });
  var KIND_LIST = window.YOOKAON_KINDS || [];

  /* ---------- 전국 병·의원(국립중앙의료원, lazy-load) · 진료과 분류 ----------
     clinics 데이터 파일은 진료과를 인덱스로 저장하므로 순서가 add_all_clinics.py 의 DEPTS 와 같아야 한다. */
  var CLINIC_DEPTS = ['소아청소년과', '내과', '이비인후과', '정형외과', '피부과', '치과', '안과',
    '산부인과', '한의원', '신경외과·재활', '비뇨기과·외과', '정신건강·가정의학과', '기타 의원'];
  var CLINIC_NOTE = '국립중앙의료원 전국 병·의원 찾기 서비스(2026-12-22 조회)에 등록된 병·의원이고, 운영시간은 같은 조회 결과 기준이에요. 실제 진료시간·휴진은 방문 전 병원에 확인하세요.';
  var CLINIC_SOURCE = '공공데이터포털 · 국립중앙의료원 전국 병·의원 찾기 서비스(2026-12-22 조회)';
  /* 병원·약국 탭 필터 3그룹(2027-01-01 med1) — '운영' / '유형' / '진료과'.
     · 운영(단일 선택): 영업 상태·시간 조건만 — 전체 · 🟢 영업중 병원 · 🟢 영업중 약국 · 🌙 야간 · 📅 일요일·공휴일
       ('주말' 칩은 운영시간표 기준 '📅 일요일·공휴일'로, '🌙 야간'은 운영시간표(저녁 8시 이후까지) 기준 — 2026-12-31 gd1) */
  var MED_FILTERS = [
    { id: 'all', label: '전체' },
    { id: 'openHospital', label: '🟢 영업중 병원' },
    { id: 'openPharmacy', label: '🟢 영업중 약국' },
    { id: 'night', label: '🌙 야간' },
    { id: 'sunhol', label: '📅 일요일·공휴일' }
  ];
  /* 유형(단일 선택): 급한 순서 우선 — 🚨 응급(24시간) · 종합·어린이병원 · 소아치과 · 약국(진료과 줄에서 위로 이동). */
  var MED_TYPE_FILTERS = [
    { id: 'all', label: '전체' },
    { id: '응급', label: '🚨 응급(24시간)' },
    { id: '병원', label: '종합·어린이병원' },
    { id: '소아치과', label: '소아치과' },
    { id: '약국', label: '약국' }
  ];
  /* 진료과(단일 선택): 자주 찾는 9개(약국은 유형으로 이동)에 산부인과를 더해 바로 보여 주고,
     나머지 4개는 '더보기 ▾'로 펼친다. */
  var MED_DEPT_CHIPS = [
    { id: 'all', label: '전체' },
    { id: '소아청소년과', label: '소아과' },
    { id: '내과', label: '내과' },
    { id: '치과', label: '치과' },
    { id: '정형외과', label: '정형외과' },
    { id: '이비인후과', label: '이비인후과' },
    { id: '피부과', label: '피부과' },
    { id: '안과', label: '안과' },
    { id: '한의원', label: '한의원' },
    { id: '산부인과', label: '산부인과' }
  ];
  var MED_DEPT_MORE = [
    { id: '신경외과·재활', label: '신경외과·재활' },
    { id: '비뇨기과·외과', label: '비뇨기과·외과' },
    { id: '정신건강·가정의학과', label: '정신건강·가정의학과' },
    { id: '기타 의원', label: '기타 의원' }
  ];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function minutesToHHMM(m) {
    if (m === 1440) return '24:00';
    return pad2(Math.floor(m / 60) % 24) + ':' + pad2(m % 60);
  }
  function fmtRange(range) {
    if (!range) return '휴진';
    return minutesToHHMM(range[0]) + '~' + minutesToHHMM(range[1]);
  }
  function scheduleIntervalForDay(schedule, dayIndex) {
    if (!schedule) return null;
    if (schedule.daily && schedule.daily.length === 7 && schedule.daily[dayIndex] !== undefined) {
      return schedule.daily[dayIndex] || null;
    }
    if (dayIndex === 0) return schedule.sun || null;
    if (dayIndex === 6) return schedule.sat || null;
    return schedule.weekday || null;
  }
  function scheduleBreakForDay(schedule, dayIndex) {
    if (!schedule || !schedule.breaks || schedule.breaks.length !== 7) return null;
    return schedule.breaks[dayIndex] || null;
  }

  /* 기기 시간대와 관계없이 한국(Asia/Seoul) 벽시계 기준으로 계산한 Date.
     → getDay()/getHours()/getMinutes() 가 한국 시각을 돌려준다. */
  function nowSeoul() {
    var d = new Date();
    return new Date(d.getTime() + 9 * 3600000 + d.getTimezoneOffset() * 60000);
  }

  /* 관공서 공휴일 — 우주항공청 「2027년 월력요항」·「관공서의 공휴일에 관한 규정」(대체공휴일 포함).
     (2026-12-31 기준, 2027년 공휴일만 수록 — 해가 바뀌면 이 표만 늘리면 된다.)
     병원·약국 '🟢 지금 영업 중' 판정에서 공휴일에는 운영시간표의 '공휴일' 칸을 쓴다. */
  var KR_HOLIDAYS = {
    '2027-01-01': '신정',
    '2027-02-06': '설 연휴', '2027-02-07': '설날', '2027-02-08': '설 연휴', '2027-02-09': '설날 대체공휴일',
    '2027-03-01': '삼일절',
    '2027-05-01': '노동절', '2027-05-03': '노동절 대체공휴일', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날',
    '2027-06-06': '현충일',
    '2027-07-17': '제헌절', '2027-07-19': '제헌절 대체공휴일',
    '2027-08-15': '광복절', '2027-08-16': '광복절 대체공휴일',
    '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
    '2027-10-03': '개천절', '2027-10-04': '개천절 대체공휴일', '2027-10-09': '한글날', '2027-10-11': '한글날 대체공휴일',
    '2027-12-25': '성탄절', '2027-12-27': '성탄절 대체공휴일'
  };
  function holidayNameOf(d) {
    if (!d) return '';
    return KR_HOLIDAYS[d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())] || '';
  }

  /*
    지금 시각(now) 기준 영업 상태를 계산합니다.
    반환: { state: 'open'|'closing'|'break'|'open24'|'closed'|'unknown', isOpen, label, cls, detail }
    · schedule 이 없고 hoursUnknown 인 항목(심평원 병원·약국)은 운영시간을 지어내지 않고
      '운영시간 확인 필요 (낮 진료/영업)' 로 표시합니다.
    · detail 에는 오늘의 점심시간(있으면)과 오늘 마감 시각을 함께 표시합니다.
  */
  function nextOpenText(sch, now) {
    for (var step = 1; step <= 7; step++) {
      var idx = (now.getDay() + step) % 7;
      var next = scheduleIntervalForDay(sch, idx);
      if (next) return (step === 1 ? '내일 ' : step + '일 후 ') + minutesToHHMM(next[0]) + ' 오픈';
    }
    return '';
  }
  /* 카드·칩 개수 계산에서 같은 항목의 운영 상태를 여러 번 다시 계산하지 않도록
     같은 분(한국 시각 기준 분 단위) 안에서는 결과를 항목에 캐시한다. */
  function getOpenStatus(item, now, ignoreHoliday) {
    if (!item) return null;
    now = now || nowSeoul();
    var ck = (ignoreHoliday ? 'N' : (holidayNameOf(now) ? 'H' : '')) + (now.getDay() * 1440 + now.getHours() * 60 + now.getMinutes());
    if (item._osk === ck && item._ost) return item._ost;
    var st = computeOpenStatus(item, now, ignoreHoliday);
    if (st) { item._osk = ck; item._ost = st; }
    return st;
  }
  function computeOpenStatus(item, now, ignoreHoliday) {
    var sch = item && item.schedule;
    if (!sch) {
      if (item && item.hoursUnknown) {
        var isPharm = (item.tags || []).indexOf('약국') !== -1;
        return {
          state: 'unknown', isOpen: false,
          label: isPharm ? '🕘 운영시간 확인 필요 (낮 영업)' : '🕘 운영시간 확인 필요 (낮 진료)',
          cls: 'status-unknown', detail: ''
        };
      }
      return null;
    }
    now = now || nowSeoul();
    var cur = now.getHours() * 60 + now.getMinutes();
    var holiday = ignoreHoliday ? '' : holidayNameOf(now);

    if (sch.is24h) {
      return { state: 'open24', isOpen: true, label: '🟢 24시간 영업', cls: 'status-open', detail: holiday ? '공휴일(' + holiday + ')에도 24시간 운영' : '' };
    }

    /* 공휴일에는 운영시간표의 '공휴일' 칸을 쓴다. 공휴일 칸이 없으면 휴진(일요일과 겹치면 일요일 시간). */
    var today = holiday
      ? (sch.holiday || (now.getDay() === 0 ? scheduleIntervalForDay(sch, 0) : null))
      : scheduleIntervalForDay(sch, now.getDay());
    var prev = holiday ? null : scheduleIntervalForDay(sch, (now.getDay() + 6) % 7);
    var brk = holiday ? null : scheduleBreakForDay(sch, now.getDay());
    var dayWord = holiday ? '공휴일' : '오늘';
    var lunchTxt = brk ? '점심시간 ' + minutesToHHMM(brk[0]) + '~' + minutesToHHMM(brk[1]) : '';
    var active = null;
    if (today && cur >= today[0] && cur < today[1]) active = today;
    else if (prev && prev[1] > 1440 && cur < prev[1] - 1440) active = [0, prev[1] - 1440];
    if (active) {
      var remain = active[1] - cur;
      var closeTxt = active[1] > 1440 ? '내일 ' + minutesToHHMM(active[1]) : dayWord + ' ' + minutesToHHMM(active[1]);
      if (brk && cur >= brk[0] && cur < brk[1]) {
        /* 점심시간 중: 배지를 주황색으로 강조하고, 점심시간대·재개 시각·오늘 마감 시각을 함께 보여 준다. */
        return {
          state: 'break', isOpen: false,
          label: '🍽️ 점심시간 ' + fmtRange(brk) + ' (' + minutesToHHMM(brk[1]) + ' 재개)',
          cls: 'status-break', detail: closeTxt + '까지'
        };
      }
      if (remain <= 30) {
        return {
          state: 'closing', isOpen: true, label: '🟡 곧 마감 (' + remain + '분 전)',
          cls: 'status-closing', detail: (lunchTxt ? lunchTxt + ' · ' : '') + closeTxt + '까지'
        };
      }
      return {
        state: 'open', isOpen: true, label: '🟢 영업 중',
        cls: 'status-open', detail: (lunchTxt ? lunchTxt + ' · ' : '') + closeTxt + '까지'
      };
    }

    var detail = '';
    if (today && cur < today[0]) {
      var todayClose = today[1] > 1440 ? '내일 ' + minutesToHHMM(today[1]) : dayWord + ' ' + minutesToHHMM(today[1]);
      detail = dayWord + ' ' + minutesToHHMM(today[0]) + ' 오픈' + (holiday ? ' (' + holiday + ')' : '') + (lunchTxt ? ' · ' + lunchTxt : '') + ' · ' + todayClose + '까지';
    } else if (today) {
      var nextAfter = nextOpenText(sch, now);
      detail = dayWord + ' ' + minutesToHHMM(today[1]) + ' 마감' + (nextAfter ? ' · ' + nextAfter : '');
    } else {
      var nextOnly = nextOpenText(sch, now);
      detail = (holiday ? '공휴일(' + holiday + ') 휴진' : '오늘 휴진') + (nextOnly ? ' · ' + nextOnly : '');
    }
    return { state: 'closed', isOpen: false, label: '⚪ 영업 종료', cls: 'status-closed', detail: detail };
  }

  /* 점심시간(곧 재개)도 '영업 중'으로 묶어 센다 — 영업 중인 병원/약국 필터·상단 개수에 포함. */
  function isServingStatus(st) {
    return !!(st && (st.isOpen || st.state === 'break'));
  }

  /* 병원·약국 정렬 순위: 영업 중(곧 마감·24시간 포함) 0 → 점심시간 1 → 영업 종료 2 → 운영시간 확인 필요 3 */
  function medStatusRank(item, now) {
    var st = getOpenStatus(item, now);
    if (!st) return 3;
    if (st.isOpen) return 0;
    if (st.state === 'break') return 1;
    if (st.state === 'closed') return 2;
    return 3;
  }

  function statusNow(d) {
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ---------- 운영시간 요약: 같은 요일·같은 시간끼리 묶어서 간결하게 ----------
     예) 월~금 08:00~20:00 / 토·일 08:00~19:00
         월~토·공휴일 08:00~21:00 / 일 08:00~13:00
         월~금 08:00~18:00 (휴게 13:00~14:00) / 토 08:00~13:00 / 일 휴진
     · 연속된 같은 시간대는 3일 이상이면 '월~금', 2일은 '토·일', 하루는 '일' 로 표시
     · 공휴일 시간이 있으면 같은 시간대 묶음에 '·공휴일' 로 붙이거나 따로 한 줄 추가 */
  var WEEK_ORDER = [[1, '월'], [2, '화'], [3, '수'], [4, '목'], [5, '금'], [6, '토'], [0, '일']];
  function scheduleSignature(range, brk) {
    if (!range) return 'off';
    return range[0] + '-' + range[1] + ((brk && brk.length) ? '/' + brk[0] + '-' + brk[1] : '');
  }
  function scheduleRangeText(range, brk) {
    if (!range) return '휴진';
    var txt = fmtRange(range);
    if (brk && brk.length) txt += ' (휴게 ' + minutesToHHMM(brk[0]) + '~' + minutesToHHMM(brk[1]) + ')';
    return txt;
  }
  function groupedScheduleRows(sch) {
    if (!sch) return [];
    if (sch.is24h) {
      return [{ days: '월~일' + (sch.holiday ? '·공휴일' : ''), text: '24시간 영업' }];
    }
    var groups = [];
    WEEK_ORDER.forEach(function (p) {
      var range = scheduleIntervalForDay(sch, p[0]);
      var brk = scheduleBreakForDay(sch, p[0]);
      var sig = scheduleSignature(range, brk);
      var last = groups[groups.length - 1];
      if (last && last.sig === sig) last.labels.push(p[1]);
      else groups.push({ sig: sig, labels: [p[1]], text: scheduleRangeText(range, brk), holiday: false });
    });
    if (sch.holiday) {
      var hSig = scheduleSignature(sch.holiday, null);
      var matched = null;
      groups.forEach(function (g) { if (!matched && g.sig === hSig) matched = g; });
      if (matched) matched.holiday = true;
      else groups.push({ sig: hSig, labels: [], text: scheduleRangeText(sch.holiday, null), holiday: true });
    }
    return groups.map(function (g) {
      var days = g.labels.length >= 3
        ? (g.labels[0] + '~' + g.labels[g.labels.length - 1])
        : g.labels.join('·');
      if (g.holiday) days = days ? days + '·공휴일' : '공휴일';
      return { days: days, text: g.text };
    });
  }
  function formatGroupedSchedule(schedule) {
    var rows = groupedScheduleRows(schedule);
    if (!rows.length) return '';
    return '<div class="hours-grouped">' + rows.map(function (r) {
      return '<div class="hours-line"><span class="hours-days">' + esc(r.days) + '</span>' +
        '<span class="hours-time">' + esc(r.text) + '</span></div>';
    }).join('') + '</div>';
  }

  function hoursBoxHtml(item, now) {
    var st = getOpenStatus(item, now || nowSeoul());
    if (!st) return '';
    return '<div class="hours-box" role="group" aria-label="운영 시간 및 현재 운영 상태">' +
      '<div class="hours-head">' +
        '<span class="open-status ' + esc(st.cls) + '">' + esc(st.label) + '</span>' +
        (st.detail ? '<span class="hours-detail">' + esc(st.detail) + '</span>' : '') +
      '</div>' +
      (item.schedule ? formatGroupedSchedule(item.schedule) : '') +
      '</div>';
  }

  /* ---------- 💰 비급여 진료비 접이식 박스 (병원급 이상 · 심평원 비급여진료비정보) ---------- */
  function fmtWon(n) {
    if (n == null || isNaN(Number(n))) return '-';
    return Number(n).toLocaleString('ko-KR') + '원';
  }
  function fmtCnt(n) {
    if (n == null || n === '' || isNaN(Number(n))) return '-';
    return Number(n).toLocaleString('ko-KR');
  }
  function npayBoxHtml(item) {
    var np = item && item.npay;
    if (!np || !np.i || !np.i.length) return '';
    var rows = np.i.map(function (it) {
      var label = it[0], lo = it[1], hi = it[2];
      var amt = (hi != null && hi !== lo) ? fmtWon(lo) + '~' + fmtWon(hi) : fmtWon(lo);
      return '<li><span class="npay-name">' + esc(label) + '</span><span class="npay-amt">' + esc(amt) + '</span></li>';
    }).join('');
    var url = np.u
      ? '<a class="npay-link" href="' + esc(np.u) + '">병원 공식 비급여 진료비 안내 보기 →</a>'
      : '';
    var cnt = fmtCnt(np.n) + '건' + (np.g ? ' · ' + fmtCnt(np.g) + '종' : '');
    return '<details class="npay-box">' +
      '<summary><span class="npay-title">💰 비급여 진료비 보기</span><span class="npay-count">' + esc(cnt) + '</span></summary>' +
      '<div class="npay-body">' +
        '<ul class="npay-list">' + rows + '</ul>' +
        '<p class="npay-note">대표 비급여 항목 ' + np.i.length + '개와 금액 범위예요 · 건강보험심사평가원 비급여진료비정보(2026-12-22 조회) 기준. 실제 금액·적용 여부는 진료 전 병원에 확인하세요.</p>' +
        url +
      '</div>' +
    '</details>';
  }

  /* ---------- 🏥 병원·약국 '더보기' 안 진료 정보 복원 (2026-12-26) ----------
     카드 슬림화 때 뺐던 특징(features) 중 실제로 구별되는 정보만 되살린다.
     · '의사 33명 (심평원 신고 기준)' → 병원 규모를 가늠하는 알짜 (0명은 뺀다)
     · '소아 야간진료 운영' · '취약지 소아 야간·휴일 진료기관' · '달빛어린이병원 (평일 야간·주말·공휴일 소아 진료)'
     · 달빛어린이병원 진료비 메모(priceNote)의 '만 18세 이하 소아 경증 진료'처럼 기준이 적힌 한 줄도 되살린다
     · 카드 상단 유형(type)과 같은 말(소아청소년과 진료·응급실 운영·병원 기관…), '기관구분: …'(유형에 같은 말이 있음),
       '처방전 조제 가능 여부는 방문 전 확인' 같은 빈 안내 문구는 넣지 않는다. */
  var MED_FEATURE_BOILERPLATE = {
    '소아청소년과 진료 (심평원 병원정보 기준)': 1, '동네 외래 진료': 1, '건강보험심사평가원 약국정보 등록': 1,
    '처방전 조제 가능 여부는 방문 전 확인': 1, '처방전 조제 가능 여부는 약국 확인': 1,
    '병원 기관': 1, '종합병원 기관': 1, '상급종합 기관': 1, '보건의료원 기관': 1,
    '소아청소년과 진료': 1, '응급실 운영': 1, '권역응급의료센터': 1, '지역응급의료센터': 1,
    '지역응급의료기관': 1, '소아전문 응급의료기관': 1, '심야(22시 이후) 운영 약국': 1
  };
  function medicalFeatureList(item) {
    var typeText = String((item && item.type) || '');
    var out = [];
    ((item && item.features) || []).forEach(function (f) {
      var t = String(f == null ? '' : f).trim();
      if (!t || MED_FEATURE_BOILERPLATE[t]) return;
      if (/^기관구분\s*:/.test(t)) return;
      var doc = t.match(/^의사\s*(\d+)\s*명/);
      if (doc) { if (Number(doc[1]) > 0) out.push(t); return; }
      if (typeText.indexOf(t) !== -1) return;
      out.push(t);
    });
    /* 진료비 메모(priceNote)는 대부분 '항목별 상이' 같은 반복 문구라 빼고,
       달빛어린이병원처럼 실제 기준이 적힌 경우('만 18세 이하 소아 경증 진료')만 되살린다. */
    var nightNote = String((item && item.priceNote) || '').match(/^달빛어린이병원 지정 기관\s*·\s*(.+)$/);
    if (nightNote && nightNote[1] && out.indexOf(nightNote[1].trim()) === -1) out.push(nightNote[1].trim());
    return out;
  }

  /* 맛집·카페 후기 필터: '전체 (Blog+영수증) 1,000↑' / 'Blog+영수증 2,000↑' / 'Blog 리뷰 3,000↑' */
  function foodReviewMatch(id, it) {
    if (!id || id === 'all') return true;
    var blog = (it && it.blogReviews) || 0;
    var vis = (it && it.visitorReviews) || 0;
    if (id === 'total2000' || id === '2000') return blog + vis >= 2000;
    if (id === 'blog3000' || id === '3000') return blog >= 3000;
    if (id === 'total3000') return blog + vis >= 3000;
    if (id === '1000') return blog >= 1000;
    if (id === 'visitor1000') return vis >= 1000;
    return true;
  }

  /* 병원·약국 구분: 약국인지 여부 */
  function isPharmacyItem(it) {
    if (!it) return false;
    if ((it.tags || []).indexOf('약국') !== -1) return true;
    if (it.clCdNm === '약국') return true;
    return String(it.type || '').indexOf('약국') !== -1;
  }

  /* 운영시간표 기준 '🌙 야간': 어느 요일이든 저녁 8시(20:00) 이후까지 진료·영업하거나 24시간 운영 */
  var MED_NIGHT_FROM = 20 * 60;
  function scheduleHasNight(schedule) {
    if (!schedule) return false;
    if (schedule.is24h) return true;
    for (var d = 0; d < 7; d++) {
      var iv = scheduleIntervalForDay(schedule, d);
      if (iv && iv[1] >= MED_NIGHT_FROM) return true;
    }
    return false;
  }
  /* 운영시간표 기준 '📅 일요일·공휴일': 일요일 칸 또는 공휴일 칸에 시간이 있거나 24시간 운영 */
  function scheduleHasSunHol(schedule) {
    if (!schedule) return false;
    if (schedule.is24h) return true;
    if (schedule.holiday) return true;
    return !!scheduleIntervalForDay(schedule, 0);
  }

  /* 병원·약국 '운영' 필터: 전체 / 🟢 영업중 병원 / 🟢 영업중 약국 / 🌙 야간 · 📅 일요일·공휴일(운영시간표 기준)
     · 점심시간(곧 재개)·곧 마감·24시간 영업도 '영업 중'에 포함한다.
     · 'open'은 상단 '영업 중인 병원·약국' 통계 칩으로 들어올 때 쓰는 내부 상태(병원+약국 전체). */
  function medFilterMatch(id, it, now) {
    if (!id || id === 'all') return true;
    if (id === 'open' || id === 'openHospital' || id === 'openPharmacy') {
      var st = getOpenStatus(it, now || nowSeoul());
      if (!isServingStatus(st)) return false;
      if (id === 'openHospital') return !isPharmacyItem(it);
      if (id === 'openPharmacy') return isPharmacyItem(it);
      return true;
    }
    if (id === 'night') return scheduleHasNight(it.schedule);
    if (id === 'sunhol') return scheduleHasSunHol(it.schedule);
    /* 예전 '조건' 줄에 있던 유형 칩(병원·소아치과·응급)은 medTypeMatch가 맡는다. */
    return medTypeMatch(id, it);
  }
  /* 병원·약국 '유형' 필터(2027-01-01 med1): 🚨 응급(24시간) · 종합·어린이병원 · 소아치과는 태그,
     약국은 약국 항목(태그/종별/유형 — isPharmacyItem)으로 판별한다. */
  function medTypeMatch(id, it) {
    if (!id || id === 'all') return true;
    if (id === '약국') return isPharmacyItem(it);
    return (it.tags || []).indexOf(id) !== -1;
  }

  /* 병원·약국 진료과 필터 ('진료과' 칩 그룹)
     · 새로 불러온 전국 병·의원(<region>_clinics.js)은 item.dept, 기존 심평원·E-Gen 병원(소아청소년과)은 태그로 판별한다.
     · '약국' 칩은 약국 항목(태그/종별/유형)을 모은다. 치과에는 소아치과도 포함된다. */
  function medDeptOf(it) {
    if (!it) return '';
    if (it.dept) return it.dept;
    if ((it.tags || []).indexOf('약국') !== -1) return '';
    if ((it.tags || []).indexOf('소아과') !== -1) return '소아청소년과';
    return '';
  }
  function medDeptMatch(id, it) {
    if (!id || id === 'all') return true;
    if (id === '약국') return isPharmacyItem(it);
    return medDeptOf(it) === id;
  }

  function tierBadgeHtml(tierId) {
    var t = TIER_MAP[tierId];
    if (!t) return '';
    return '<span class="tier-badge ' + esc(t.tone) + '">' + esc(t.emoji + ' ' + t.label) + '</span>';
  }

  /* ---------- 카드 한 줄 공간 설명 ---------- */
  function spaceDescription(item) {
    if (item.desc) return item.desc;
    var typ = item.type || '';
    var kind = item.kind || '';
    var feats = (item.features || []).filter(Boolean);
    if (item.tier) {
      if (kind === '공공 놀이터') {
        if (typ.indexOf('물놀이') !== -1) return '여름철 물놀이와 놀이시설을 함께 즐기는 하천·물놀이형 공공 놀이터예요.';
        if (typ.indexOf('휴양림') !== -1) return '자연휴양림 안에서 숲과 함께 즐기는 무료 어린이 놀이시설이에요.';
        if (typ.indexOf('야영장') !== -1) return '야영·캠핑장에 함께 있는 무료 어린이 놀이시설이에요.';
        return '공원이나 야외에 설치된 미끄럼틀·그네·조합놀이대에서 무료로 뛰어노는 공공 놀이터예요.';
      }
      if (kind === '일반 놀이터') {
        return '실외 놀이터에서 미끄럼틀·그네·모래놀이 등 기본 놀이시설을 즐길 수 있는 곳이에요.';
      }
      if (kind === '실내 키즈카페') {
        var h = feats.slice(0, 3).join('·');
        if (item.private || typ.indexOf('민간') !== -1 || (item.tier === 'paid' && typ.indexOf('공공') === -1)) {
          return '실내에서 ' + (h || '다양한 놀이시설') + '을(를) 즐기는 유료 실내 키즈카페예요.';
        }
        return '비 오는 날에도 아이가 실내에서 놀 수 있는 공공·실내 키즈카페예요' + (h ? ' (' + h + ')' : '') + '.';
      }
      if (typ.indexOf('수목원') !== -1 || typ === '정원' || typ.indexOf('정원') !== -1) {
        return '정원과 숲길을 걸으며 산책하고, 아이와 자연·피크닉을 즐기기 좋은 곳이에요.';
      }
      if (typ.indexOf('유아숲') !== -1) {
        return '숲에서 자연 놀이와 체험 프로그램을 즐기는 무료 숲놀이터예요.';
      }
      if (typ.indexOf('직업체험') !== -1) {
        return '아이가 다양한 직업을 직접 체험하며 노는 직업체험 테마파크예요.';
      }
      if (typ.indexOf('들락날락') !== -1) {
        return '도서관·놀이·체험을 함께 즐기는 부산형 어린이 복합문화공간이에요.';
      }
      if (typ.indexOf('트램폴린') !== -1 || typ.indexOf('바운스') !== -1) {
        return '트램폴린·클라이밍·볼풀 같은 액티비티 놀이시설을 즐기는 실내 테마파크예요.';
      }
      var h3 = feats.slice(0, 3).join('·');
      return '아이들이 직접 보고·만지고·체험하며 노는 체험형 놀이공간이에요' + (h3 ? ' (' + h3 + ')' : '') + '.';
    }
    if ((item.tags || []).indexOf('약국') !== -1) {
      return '처방전 조제와 일반 의약품 구매가 가능한 동네 약국이에요. 방문 전 영업시간을 확인하세요.';
    }
    if (typ.indexOf('달빛') !== -1) return '평일 야간과 주말·공휴일에 소아 진료를 보는 달빛어린이병원이에요.';
    if (typ.indexOf('응급') !== -1) return '소아 응급 진료와 야간·휴일 진료를 확인할 수 있는 응급의료기관이에요.';
    if (typ.indexOf('의원') !== -1) return '동네에서 소아청소년과 진료를 보는 의원이에요. 방문 전 진료시간을 확인하세요.';
    return '소아청소년과 진료가 가능한 의료기관이에요. 방문 전 진료시간을 확인하세요.';
  }

  /* ---------- 공공 놀이터(무료·공공데이터) 카드 초슬림 도우미 ----------
     공공 놀이터는 대부분 같은 안내 문구(소개·무료 박스·운영/대상·출처·특징 필·안내문·해시태그)가
     반복돼 카드 하나가 휴대폰 화면을 다 차지했다. 반복 문구는 덜어내고
     시설면적·특이 시설처럼 실제로 구별되는 값만 남긴다. */
  var PUBLIC_PLAY_FEATURE_BOILERPLATE = {
    '어린이 놀이시설': 1, '공공 운영': 1, '실외 놀이시설': 1, '실내 놀이시설': 1
  };
  function isPublicPlayItem(item) {
    return !!(item && item.tier && item.kind === '공공 놀이터');
  }
  /* '공공 어린이놀이터 (도시공원)'처럼 '서산시 · 공공 놀이터'와 같은 말만 반복하는 유형 */
  function isGenericPublicPlayType(type) {
    var t = String(type || '').trim();
    return /^(공공 )?어린이놀이(터|시설)$/.test(t) ||
      /^(공공 )?어린이놀이터 \(도시공원\)$/.test(t) ||
      /^도시공원 어린이놀이터$/.test(t) ||
      /^공원 어린이놀이터$/.test(t) ||
      /^어린이공원$/.test(t);
  }
  function publicPlaySubType(type) {
    var t = String(type || '').trim();
    if (!t || isGenericPublicPlayType(t)) return '';
    /* '공공 어린이놀이터 (도시공원) (실내)'처럼 반복 유형에 꼬리만 구별되는 경우 꼬리만 남긴다. */
    var m = t.match(/^(?:공공 )?어린이놀이터 \(도시공원\) \((.+)\)$/);
    if (m) return m[1].trim();
    return t;
  }
  function publicPlayExtras(item) {
    var area = '', extras = [];
    ((item && item.features) || []).forEach(function (f) {
      if (f == null) return;
      var t = String(f).trim();
      if (!t || PUBLIC_PLAY_FEATURE_BOILERPLATE[t]) return;
      var m = t.match(/^시설면적\s*(.+)$/);
      if (m) { area = m[1].trim(); return; }
      extras.push(t);
    });
    return { area: area, extras: extras };
  }
  /* ---------- 실내 키즈카페 카드 정리 도우미 (2026-12-24) ----------
     · '민간 실내 키즈카페 (키즈카페·실내놀이터)' → '민간 실내 키즈카페' 부제 한 줄
     · 모든 카드에 똑같이 붙는 '대상: 영유아~초등 저학년' 은 뺀다
     · #유료·#무료·#실내 키즈카페 해시태그는 배지·상단 분류와 겹쳐서 뺀다
     · '놀이방'처럼 뻔한 특징 필은 빼고 나머지 편의시설은 한 줄 글자로 압축한다 */
  var GENERIC_KIDS_CAFE_TARGETS = { '영유아~초등 저학년': 1, '영유아~초등 어린이': 1, '영유아~초등': 1 };
  var KIDS_CAFE_OBVIOUS_FEATURES = {
    '놀이방': 1, '어린이 놀이시설': 1, '실내 놀이시설': 1, '영업 신고 실내 놀이시설': 1,
    '실내 키즈카페': 1, '공공 운영': 1
  };
  function kidsCafeSubType(type) {
    var raw = String(type == null ? '' : type).trim();
    var t = raw.replace(/\s*\([^()]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    return t || raw;
  }
  function kidsCafeTags(tags) {
    return (tags || []).filter(function (t) {
      var s = String(t == null ? '' : t).trim();
      return s && s !== '유료' && s !== '무료' && s !== '실내 키즈카페';
    });
  }
  function kidsCafeAmenities(features) {
    var out = [];
    (features || []).forEach(function (f) {
      var t = String(f == null ? '' : f).trim();
      if (!t || KIDS_CAFE_OBVIOUS_FEATURES[t]) return;
      out.push(t);
    });
    return out;
  }
  /* 카드 안내글(note)이 '출처: …' 같은 순수 출처 안내인지 판별.
     출처만 적힌 안내 박스는 카드에서 빼고, 예약·임시휴무·주의사항·연령 제한 같은
     실제 방문 안내만 남긴다. */
  function isSourceOnlyNote(text) {
    var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!t) return true;
    return /^(출처|자료\s*:|source\s*:)/i.test(t);
  }

  /* ---------- 지도·사진·리뷰 검색 링크 ---------- */
  var CURRENT_META = null;
  /* 🔍 헤더 '검색창으로 이동' 버튼 표시 갱신 훅 (initSearchJump에서 채운다) */
  var refreshSearchJump = null;
  /* 지도 검색어: 시설명만 넣으면 같은 이름의 다른 지역 시설(예: 서울 강남 청담약국)이
     먼저 나와서, 주소의 시·도 + 시·군·구 + 동·읍·면(주소에 없으면 도로명)을 앞에 붙인다.
     예) 청담약국(충청남도 서산시 석림동) → "충청남도 서산시 석림동 청담약국"
     · 시설명에 이미 들어 있는 지역명은 겹쳐서 붙이지 않는다.
     · 시설명에 시·군·구 이름이 들어 있거나(예: '금산군 도심속 유아숲체험원')
       동 이름이 들어 있으면(예: '쌍문2동 공립 작은도서관') 그 이름으로 이미 지역이 잡히므로
       시·군·구·동·도로명은 더 붙이지 않는다. */
  function mapQueryText(item) {
    var name = String(item && item.name != null ? item.name : '').trim();
    if (!name) return '';
    var district = String(item && item.district != null ? item.district : '')
      .replace(/\s+/g, ' ').trim();
    var addr = String(item && item.address != null ? item.address : '')
      .replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
    var toks = addr ? addr.split(' ') : [];
    var parts = [];
    function add(tok) {
      if (!tok || name.indexOf(tok) !== -1 || parts.indexOf(tok) !== -1) return;
      parts.push(tok);
    }
    /* 시·도 — 정식 명칭(충청남도 · 서울특별시 · 전남광주통합특별시)과 약칭(충남 · 경기 등) */
    if (toks.length && (/(특별시|광역시|특별자치시|특별자치도|도)$/.test(toks[0]) ||
        /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$/.test(toks[0]))) {
      add(toks[0]);
    }
    /* 시·군·구 — item.district, 없으면 주소 앞 두 토큰 */
    var distToks = district ? district.split(' ') : toks.slice(0, 2);
    var distInName = !!distToks.length && name.indexOf(distToks[0]) !== -1;
    if (!distInName) {
      for (var i = 0; i < distToks.length; i++) add(distToks[i]);
      /* 동·읍·면(주소에 있으면) 또는 도로명 — 같은 시·군·구 안에 같은 이름이 더 있을 때 구분해 준다. */
      var areaRe = /^[가-힣][가-힣0-9]{0,5}(?:동|읍|면)$/;
      var roadRe = /^[가-힣0-9]+(?:로|길)$/;
      var nameToks = name.split(/\s+/);
      var nameHasDong = false;
      for (var n = 0; n < nameToks.length; n++) {
        if (areaRe.test(nameToks[n]) && nameToks[n] !== '상가동' && nameToks[n] !== '아파트동') { nameHasDong = true; break; }
      }
      if (!nameHasDong) {
        var dong = '', road = '';
        for (var t = 0; t < toks.length; t++) {
          var tk = toks[t];
          if (!dong && areaRe.test(tk) && tk !== '상가동' && tk !== '아파트동') dong = tk;
          if (!road && roadRe.test(tk)) road = tk;
        }
        add(dong || road);
      }
    }
    parts.push(name);
    return parts.join(' ');
  }
  /* ---------- 공공데이터 시설의 지도 검색: 깨끗한 도로명·지번 주소 ----------
     공공 놀이터·공원·주차장·도서관은 정부 공공데이터의 시설명이 네이버·카카오 지도에
     등록된 이름과 달라 시설명으로 검색하면 결과가 0건일 때가 많다.
     (예: '곰나루어린이물놀이장' → 0건 / '충청남도 공주시 백제큰길 2110-16' → 6건)
     네이버 플레이스 ID 가 없는 이런 시설은 괄호 주석·층·필지 꼬리를 떼어 낸
     도로명/지번 주소로 지도를 검색한다. 병원·약국·맛집·카페·관광지·축제·마트·유료
     키즈카페처럼 이름이 곧 지도 등록명인 곳은 기존처럼 '지역명 + 시설명'을 쓴다. */
  function isAddressSearchItem(item) {
    if (!item) return false;
    if (item.kind === '공공 놀이터') return true;   /* 놀이터 탭의 공공 놀이터만(유료 키즈카페 제외) */
    if (item.parkType != null) return true;         /* 공원 탭 */
    if (item.ptype != null) return true;            /* 주차장 탭 */
    if (item.ltype != null) return true;            /* 도서관 탭 */
    return false;
  }
  /* 주소에서 지도 검색에 방해되는 꼬리를 떼어 낸다.
     · 괄호 주석: '(웅진동)', '(명지동, 엘크루솔마레)', '[*미고시]', '(지하 1층 …)'
     · 꼬리 말: '일원', '번지', '… 외 2필지', '~', '+', '외7', 지목(전·답·대·임·공·잡…)
     · 도로명/지번 번호 뒤에 붙은 층·동·아파트 이름 */
  function cleanAddressForMap(address) {
    var s = String(address == null ? '' : address);
    var inner = /[\[\(（【][^\[\]\(\)（）【】]*[\]\)）】]/g;
    var prev;
    do { prev = s; s = s.replace(inner, ' '); } while (s !== prev);
    s = s.replace(/[\[\]\(\)（）【】]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/\s*,\s*/g, ', ');
    s = s.replace(/\s*,?\s*(?:일원|일대)\s*$/, '').trim();
    s = s.replace(/\s*번지\s*$/, '').trim();
    s = s.replace(/[\s,]+$/, '').trim();
    var toks = s.split(' ');
    var cut = -1;
    var i, j, tt, nx;
    /* 도로명 주소: '…대로/로/길 + 번호' (번호가 붙어 있거나 다음 토큰) */
    for (i = 0; i < toks.length; i++) {
      tt = toks[i].replace(/,$/, '');
      if (!/(?:로|길)\d*$/.test(tt)) continue;
      if (/^(.*(?:로|길))\d+(?:-\d+)?$/.test(tt)) { cut = i + 1; break; }
      j = i + 1;
      if (j < toks.length && toks[j] === '지하') j++;
      if (j < toks.length && /^(?:산)?\d+(?:-\d+)?/.test(toks[j].replace(/,$/, ''))) { cut = j + 1; break; }
    }
    /* 지번 주소: '…동/읍/면/리/가 + 번호' */
    if (cut < 0) {
      for (i = 0; i < toks.length; i++) {
        tt = toks[i].replace(/,$/, '');
        /* 번호가 동 이름에 붙어 있는 경우: '…동1326-1', '…동206-21' */
        if (/^(.*(?:동|읍|면|리|가)\d*가?)(?:산)?\d+(?:-\d+)?(?:외.*|등.*|~.*|\+.*|\..*|[과답전대임공잡창학유종장목구도]|번지|번|,.*)?$/.test(tt) && !/(?:로|길)\d*$/.test(tt)) { cut = i + 1; break; }
        if (!(/(?:동|읍|면|리|가)\d*(?:가)?$/.test(tt) && !/(?:로|길)\d*$/.test(tt))) continue;
        j = i + 1;
        if (j < toks.length && toks[j] === '산') j++;
        if (j < toks.length) {
          nx = toks[j].replace(/,$/, '');
          /* '대의동 2가 1-127'의 '2가'는 동 이름의 일부라 번호로 보지 않는다 */
          if (/^(?:산)?\d+(?:-\d+)?/.test(nx) && !/^\d+가$/.test(nx)) { cut = j + 1; break; }
        }
      }
    }
    if (cut > 0) s = toks.slice(0, cut).join(' ').split(',')[0].trim();
    s = s.replace(/(\d)(?:외.*|등.*|~.*|\+.*|\.[^0-9].*|\.)$/, '$1').trim();
    s = s.replace(/(\d)[과답전대임공잡창학유종장목구도]$/, '$1').trim();
    s = s.replace(/\s*(?:번지|번)$/, '').trim();
    s = s.replace(/(\d)-\s*$/, '$1').trim();
    s = s.replace(/[\s,]+$/, '').trim();
    return s;
  }
  /* 정제한 주소에 지도에서 찾을 수 있는 '번호'가 남아 있는지 */
  function hasAddressNumber(addr) {
    var s = String(addr || '');
    if (!s) return false;
    if (/(?:로|길)\s*(?:지하\s*)?\d/.test(s)) return true;
    if (/(?:동|가|읍|면|리)\s*산?\s*\d+(?:-\d+)?(?:대|임)?$/.test(s)) return true;
    if (/(?:동|가|읍|면|리)\d+(?:-\d+)?(?:대|임)?$/.test(s)) return true;
    return false;
  }
  function addressSearchQuery(item) {
    if (!isAddressSearchItem(item)) return '';
    var addr = cleanAddressForMap(item.address);
    return hasAddressNumber(addr) ? addr : '';
  }
  /* 네이버 플레이스 ID가 확인된 곳(맛집·카페, 키즈카페, 확인된 놀이터 등)은
     검색 결과 목록이 아니라 장소 상세 페이지(m.place.naver.com/place/<id>/home)로 바로 연다. */
  function naverPlaceIdOf(item) {
    if (!item) return '';
    var raw = item.naverPlaceId || item.placeId || '';
    if (!raw && item.placeUrl) {
      var m = String(item.placeUrl).match(/place\/(\d+)/);
      if (m) raw = m[1];
    }
    return String(raw || '').replace(/[^0-9]/g, '');
  }
  function naverPlaceUrl(item) {
    var pid = naverPlaceIdOf(item);
    return pid ? ('https://m.place.naver.com/place/' + pid + '/home') : '';
  }
  /* 모바일 네이버 지도 검색 (m.map.naver.com/search2/search.naver?query=… → m.map.naver.com/search?query=…)
     ※ m.map.naver.com 새 모바일 지도는 주소에 x/y 좌표를 붙여도 무시하고 서울 중구를 기준으로 검색하므로
        검색어에 시·도·시·군·구·동을 넣어 지역을 잡는다. */
  function naverSearchUrl(query) {
    return 'https://m.map.naver.com/search2/search.naver?query=' + encodeURIComponent(query);
  }
  function kakaoSearchUrl(query) {
    return 'https://map.kakao.com/link/search/' + encodeURIComponent(query);
  }
  function naverMapUrl(item) {
    /* 플레이스 ID가 있으면 장소 상세 페이지로 직링크 (1순위, 그대로 유지) */
    var direct = naverPlaceUrl(item);
    if (direct) return direct;
    /* 공공데이터 시설(공공 놀이터·공원·주차장·도서관)은 깨끗한 도로명/지번 주소로 검색 */
    var addrQuery = addressSearchQuery(item);
    if (addrQuery) return naverSearchUrl(addrQuery);
    /* 없으면 모바일 네이버 지도 검색 (지역명 + 시설명) */
    return naverSearchUrl(mapQueryText(item));
  }
  function kakaoMapUrl(item) {
    /* 카카오맵 공식 검색 링크 (map.kakao.com/link/search/<검색어>) */
    var addrQuery = addressSearchQuery(item);
    return kakaoSearchUrl(addrQuery || mapQueryText(item));
  }
  function mapActionsHtml(item, compact) {
    var n = esc(naverMapUrl(item));
    var k = esc(kakaoMapUrl(item));
    var cc = compact ? ' is-compact' : '';
    /* 피클 미니앱에서는 외부로 나가는 평범한 <a href="https://…"> 링크만 동작하므로
       target(새 창)이나 rel, JS preventDefault 없이 같은 창을 쓰는 링크로 둔다.
       지도 버튼과 복사 아이콘 4개를 한 줄에 둔다: [🗺️ 네이버 지도] [📋] [카카오맵] [📋] */
    return '<div class="card-actions card-actions-map' + cc + '">' +
      '<a class="btn btn-outline btn-map" href="' + n + '">🗺️ 네이버 지도</a>' +
      '<button type="button" class="map-copy-icon" data-copy-url="' + n + '" data-copy-label="네이버 지도" aria-label="네이버 지도 링크 복사" title="네이버 지도 링크 복사">📋</button>' +
      '<a class="btn btn-outline btn-map-kakao" href="' + k + '">카카오맵</a>' +
      '<button type="button" class="map-copy-icon" data-copy-url="' + k + '" data-copy-label="카카오맵" aria-label="카카오맵 링크 복사" title="카카오맵 링크 복사">📋</button>' +
      '</div>';
  }

  /* ---------- 거리 계산 (하버사인) · 1km 주변 주차장 ---------- */
  function distanceMeters(lat1, lng1, lat2, lng2) {
    var R = 6371000;
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /* ======================================================================
     메인 허브 페이지
     ====================================================================== */
  function initHub(root) {
    root = root || document;
    var grid = $('#regionGrid', root);
    if (!grid) return;

    var input = $('#regionFilter', root);
    var heroForm = $('#heroSearchForm', root);
    var heroInput = $('#heroSearch', root);
    var countEl = $('#regionCount', root);
    var emptyEl = $('#regionEmpty', root);
    var quickEl = $('#districtQuickLinks', root);
    var cards = $$('.region-card', grid);
    var total = cards.length;
    var store = window.YookaonData || {};
    var regions = store.regions || [];
    var metaById = {};
    regions.forEach(function (r) { metaById[r.id] = r; });

    function renderQuickLinks(matches, q) {
      if (!quickEl) return;
      if (!q || !matches.length) {
        quickEl.hidden = true;
        quickEl.innerHTML = '';
        return;
      }
      var spa = !!document.getElementById('view-region');
      var html = '<p class="quick-title">🔎 시·군·구 바로가기 <small>' + matches.length + '곳</small></p><div class="quick-links">';
      matches.forEach(function (m) {
        var href = spa
          ? ('#region-' + m.region.id)
          : ('region/index.html?id=' + encodeURIComponent(m.region.id) + '&district=' + encodeURIComponent(m.district));
        html += '<a class="quick-link" href="' + esc(href) + '" data-region-id="' + esc(m.region.id) +
          '" data-region-district="' + esc(m.district) + '">' + esc(m.region.name) + ' · ' + esc(m.district) + ' 바로가기 →</a>';
      });
      html += '</div>';
      quickEl.innerHTML = html;
      quickEl.hidden = false;
    }

    function applyFilter(query) {
      var q = String(query || '').trim().toLowerCase();
      var visible = 0;

      var districtMatches = [];
      if (q) {
        regions.forEach(function (reg) {
          (reg.districts || []).forEach(function (d) {
            if (d.toLowerCase().indexOf(q) !== -1) districtMatches.push({ region: reg, district: d });
          });
        });
        districtMatches.sort(function (a, b) {
          var ai = a.district.toLowerCase().indexOf(q);
          var bi = b.district.toLowerCase().indexOf(q);
          if (ai !== bi) return ai - bi;
          return a.district.length - b.district.length;
        });
        districtMatches = districtMatches.slice(0, 24);
      }

      cards.forEach(function (card) {
        var haystack = (card.getAttribute('data-region') || card.textContent || '').toLowerCase();
        var rid = card.getAttribute('data-region-id') || '';
        var reg = metaById[rid];
        var districtHit = false;
        if (q && reg) {
          districtHit = (reg.districts || []).some(function (d) { return d.toLowerCase().indexOf(q) !== -1; });
        }
        var match = !q || haystack.indexOf(q) !== -1 || districtHit;
        card.hidden = !match;
        if (match) visible += 1;
      });

      if (countEl) {
        countEl.textContent = q ? visible + ' / ' + total + '개 시·도' : total + '개 시·도';
      }
      if (emptyEl) emptyEl.hidden = visible !== 0 || districtMatches.length !== 0;
      renderQuickLinks(districtMatches, q);
    }

    if (input) {
      input.addEventListener('input', function () { applyFilter(input.value); });
    }

    if (heroForm && heroInput) {
      heroForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var q = heroInput.value.trim();
        if (input) input.value = q;
        applyFilter(q);
        var target = (quickEl && !quickEl.hidden) ? quickEl : document.getElementById('regions');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  /* ======================================================================
     지역 상세 페이지 (17개 시·도 공통)
     ====================================================================== */
  /* 지역 페이지 탭 순서 — 이 배열 하나가 모든 시·도에 적용되는 단일 순서다.
     1 놀이터·키즈카페 · 2 맛집·카페 · 3 관광지 · 4 축제·공연 · 5 사진관 · 6 요금비교 ·
     7 병원·약국 · 8 반려동물(동물병원·애견카페·애견호텔) · 9 복합몰·마트·시장 · 10 공원 · 11 도서관 · 12 주차장 */
  var REGION_TABS = [
    { id: 'play-all', kind: 'play' },
    { id: 'food', kind: 'food' },
    { id: 'tour', kind: 'tour' },
    { id: 'festival', kind: 'festival' },
    { id: 'studio', kind: 'studio' },
    { id: 'prices', kind: 'prices' },
    { id: 'medical', kind: 'medical' },
    { id: 'vet', kind: 'vet' },
    { id: 'mart', kind: 'mart' },
    { id: 'park', kind: 'park' },
    { id: 'library', kind: 'library' },
    { id: 'parking', kind: 'parking' }
  ];
  var TAB_MAP = {};
  var TAB_ORDER = [];
  REGION_TABS.forEach(function (t) { TAB_MAP[t.id] = t; TAB_ORDER.push(t.id); });

  /* 공원·도서관·관광지·반려동물(동물병원·애견카페·애견호텔)은 <region>_extra.js 로 나누어 두고 해당 탭을 열 때 불러온다. */
  var EXTRA_KINDS = { park: true, library: true, tour: true, festival: true, vet: true };
  var EXTRA_PLACEHOLDERS = {
    park: '공원 검색 (예: 어린이공원, 근린공원, 그네, 화장실)',
    library: '도서관 검색 (예: 공공도서관, 어린이도서관, 작은도서관)',
    tour: '관광지 검색 (예: 수유실, 유모차, 박물관, 해수욕장, 전망대)',
    festival: '축제·공연 검색 (예: 아동공연, 뮤지컬, 연극, 불꽃, 무료)',
    vet: '반려동물 검색 (예: 동물병원, 애견카페, 애견미용, 애견용품점)'
  };
  var extraScriptWaiters = {};
  function loadExtraScript(regionId, cb) {
    var store = window.YookaonData;
    var region = store && store.getRegion(regionId);
    if (region && region.tabs && region.tabs.park) { cb(true); return; }
    if (extraScriptWaiters[regionId]) { extraScriptWaiters[regionId].push(cb); return; }
    extraScriptWaiters[regionId] = [cb];
    var finish = function (ok) {
      var list = extraScriptWaiters[regionId] || [];
      delete extraScriptWaiters[regionId];
      list.forEach(function (fn) { try { fn(ok); } catch (e) { /* noop */ } });
    };
    var s = document.createElement('script');
    var extraVer = REGION_DATA_VER[regionId] || (regionId === 'jeju' ? '20261228g18' : '20261228g18');
    s.src = (window.YookaonData && window.YookaonData.dataBase) ? (window.YookaonData.dataBase + regionId + '_extra.js?v=' + extraVer) : (DATA_BASE + regionId + '_extra.js?v=' + extraVer);
    s.async = true;
    s.onload = function () {
      var r = window.YookaonData && window.YookaonData.getRegion(regionId);
      finish(!!(r && r.tabs && r.tabs.park));
    };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }

  /* ======================================================================
     🛒 복합몰·마트 — 전국 대형마트·SSM 9개 브랜드(이마트·트레이더스·홈플러스·롯데마트·코스트코 + 이마트 에브리데이·롯데슈퍼·GS더프레시·홈플러스 익스프레스) + 복합몰·아울렛
     · 전국 매장 데이터는 assets/data/marts_all.js 한 파일에 모아 두고,
       첫 화면이 뜬 뒤에 조용히 미리 불러와 12칸 탭 숫자(count)가 비어 보이지 않게 한다.
     ====================================================================== */
  var MART_BRAND_ORDER = ['E', 'T', 'H', 'L', 'C', '이마트 에브리데이', '롯데슈퍼', 'GS더프레시', '홈플러스 익스프레스'];
  var MART_BRAND_LABEL = {
    E: '이마트', T: '트레이더스', H: '홈플러스', L: '롯데마트', C: '코스트코',
    '이마트 에브리데이': '이마트 에브리데이', '롯데슈퍼': '롯데슈퍼',
    'GS더프레시': 'GS더프레시', '홈플러스 익스프레스': '홈플러스 익스프레스'
  };
  var MART_BRAND_SOURCE = {
    E: '이마트 공식 점포찾기(store.emart.com)', T: '이마트 공식 점포찾기(store.emart.com)',
    H: '홈플러스 공식 매장찾기(my.homeplus.co.kr)', L: '롯데마트 공식 매장찾기(company.lottemart.com)',
    C: '코스트코 코리아 공식 매장찾기(costco.co.kr)',
    '이마트 에브리데이': '이마트 공식 점포찾기(store.emart.com)',
    '롯데슈퍼': '롯데ON 공식 매장 안내(lotteon.com)',
    'GS더프레시': 'GS리테일 공식 GS THE FRESH 매장찾기(gsretail.com)',
    '홈플러스 익스프레스': '홈플러스 공식 매장찾기(my.homeplus.co.kr)'
  };
  var MART_FILTERS = [{ id: 'all', label: '전체' }, { id: 'open', label: '🟢 영업 중' }, { id: 'MALL', label: '🏬 복합몰·아울렛' }].concat(
    MART_BRAND_ORDER.map(function (b) { return { id: b, label: MART_BRAND_LABEL[b] }; }));
  var MART_DATA_VERSION = '20261225r';
  var martsScriptWaiters = null;
  function loadMartsScript(regionId, cb) {
    if (window.YOOKAON_MARTS && window.YOOKAON_MARTS.regions) { cb(true); return; }
    if (martsScriptWaiters) { martsScriptWaiters.push(cb); return; }
    martsScriptWaiters = [cb];
    var finish = function (ok) {
      var list = martsScriptWaiters || [];
      martsScriptWaiters = null;
      list.forEach(function (fn) { try { fn(ok); } catch (e) { /* noop */ } });
    };
    var s = document.createElement('script');
    s.src = (window.YookaonData && window.YookaonData.dataBase) ? (window.YookaonData.dataBase + 'marts_all.js?v=' + MART_DATA_VERSION) : (DATA_BASE + 'marts_all.js?v=' + MART_DATA_VERSION);
    s.async = true;
    s.onload = function () { finish(!!(window.YOOKAON_MARTS && window.YOOKAON_MARTS.regions)); };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }
  function martItemFromRaw(raw) {
    return {
      name: raw.n, brand: MART_BRAND_LABEL[raw.b] || raw.b, brandCode: raw.b,
      district: raw.d, address: raw.a, phone: raw.p || '',
      lat: raw.y, lng: raw.x, hours: raw.h || '',
      rule: raw.r || [], monthDays: raw.m || [], uncertain: !!raw.u, status: raw.s || '', note: raw.nt || '',
      blogReviews: raw.blogReviews, visitorReviews: raw.visitorReviews, naverPlaceId: raw.naverPlaceId,
      mall: !!raw.mall, real: true
    };
  }
  function attachMartData(regionId) {
    var store = window.YookaonData;
    var d = store && store.getRegion(regionId);
    var all = window.YOOKAON_MARTS;
    if (!d || !all || !all.regions) return false;
    var raw = all.regions[regionId] || [];
    var items = raw.map(martItemFromRaw);
    d.tabs = d.tabs || {};
    d.tabs.mart = {
      tabLabel: '🛒 복합몰·마트',
      placeholder: '마트·아울렛 검색 (예: 이마트, 에브리데이, 스타필드, 아울렛, 서산)',
      emptyText: '이 지역에는 등록된 대형마트가 없어요. 위의 네이버 지도 바로가기로 근처 편의점·마트를 확인해 보세요.',
      items: items,
      updatedAt: all.updatedAt || ''
    };
    d.counts = d.counts || {};
    d.counts.martOnly = items.length;
    d.counts.mart = items.length + (d.counts.market || 0);
    return true;
  }

  /* ======================================================================
     🏮 시장·5일장 — 전국 전통시장·5일장 1,403곳(assets/data/traditional_markets.js)을
     그대로 읽어 현재 지역(regionId)만 골라 쓴다(추가 수집 없음).
     · 장날 계산은 /markets/ 페이지와 같은 KST 날짜 끝자리 규칙을 쓴다.
     · '복합몰·마트·시장' 탭 안의 두 번째 분류(🏬 복합몰·마트 / 🏮 시장·5일장)로 보여 준다.
     ====================================================================== */
  var MARKETS_DATA_VERSION = '20261227tm1';
  var marketsScriptWaiters = null;
  function loadMarketsScript(cb) {
    if (window.TRADITIONAL_MARKETS && window.TRADITIONAL_MARKETS.items) { cb(true); return; }
    if (marketsScriptWaiters) { marketsScriptWaiters.push(cb); return; }
    marketsScriptWaiters = [cb];
    var finish = function (ok) {
      var list = marketsScriptWaiters || [];
      marketsScriptWaiters = null;
      list.forEach(function (fn) { try { fn(ok); } catch (e) { /* noop */ } });
    };
    var s = document.createElement('script');
    s.src = (window.YookaonData && window.YookaonData.dataBase) ? (window.YookaonData.dataBase + 'traditional_markets.js?v=' + MARKETS_DATA_VERSION) : (DATA_BASE + 'traditional_markets.js?v=' + MARKETS_DATA_VERSION);
    s.async = true;
    s.onload = function () { finish(!!(window.TRADITIONAL_MARKETS && window.TRADITIONAL_MARKETS.items)); };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }
  function marketItemFromRaw(raw) {
    return {
      name: raw.n, type: raw.t || '', cycle: raw.c || '',
      district: raw.sg || '', address: raw.a || '',
      lat: raw.la, lng: raw.lo,
      stores: raw.s, products: raw.p || '', home: raw.h || '',
      wc: raw.w === 1, park: raw.k === 1, opened: raw.y || '',
      market: true, real: true
    };
  }
  function attachMarketData(regionId) {
    var store = window.YookaonData;
    var d = store && store.getRegion(regionId);
    var all = window.TRADITIONAL_MARKETS;
    if (!d || !all || !all.items) return false;
    var items = [];
    for (var i = 0; i < all.items.length; i++) {
      if (all.items[i].r === regionId) items.push(marketItemFromRaw(all.items[i]));
    }
    d.tabs = d.tabs || {};
    d.tabs.market = {
      tabLabel: '🏮 시장·5일장',
      placeholder: '시장 검색 (예: 남대문, 수산물, 서산)',
      items: items,
      updatedAt: all.updatedAt || ''
    };
    d.counts = d.counts || {};
    d.counts.market = items.length;
    var martOnly = d.counts.martOnly != null ? d.counts.martOnly : ((d.tabs.mart && d.tabs.mart.items) ? d.tabs.mart.items.length : 0);
    d.counts.mart = martOnly + items.length;
    return true;
  }

  /* 맛집·카페 '후기' 필터 칩 — 360px에서 '합산 1,000↑'과 '합산 2,000↑'이 한 줄에,
     '블로그 단독 3,000↑'은 아래 줄에 따로 놓이도록 짧은 라벨(id는 그대로 유지).
     '블로그 단독 3,000↑'은 블로그 리뷰만 3,000건 이상인 곳이라 신뢰도가 높은 기준 → ⭐ + 골드 강조(is-trust). */
  var FOOD_REVIEW_SHORT_LABELS = {
    all: '합산 1,000↑',
    total2000: '합산 2,000↑',
    blog3000: '⭐ 블로그 단독 3,000↑'
  };
  var FOOD_REVIEW_TRUST_ID = 'blog3000';

  /* ↕️ 맛집·카페 정렬 칩(2026-12-31 fs1): 합산순(기본) · 블로그순 · 방문자순.
     어느 종류(전체·맛집·카페)·후기 필터·검색어·시·군·구에서도 고른 정렬이 바로 적용되고 유지된다.
       합산순  = (블로그+방문자) 내림차순 → 동점 시 블로그 내림차순 (기존 기본 정렬 그대로)
       블로그순 = 블로그 내림차순 → 동점 시 방문자 내림차순
       방문자순 = 방문자 내림차순 → 동점 시 블로그 내림차순 */
  var FOOD_SORT_LIST = [
    { id: 'sum', label: '합산순' },
    { id: 'blog', label: '블로그순' },
    { id: 'visitor', label: '방문자순' }
  ];

  /* ↕️ 리뷰 정렬 칩 공통 도우미(2027-01-01 rs1) — 놀이터·키즈카페 · 관광지 · 반려동물 · 사진관 탭.
     맛집·카페 정렬 칩(9758e62)과 같은 알약 스타일을 쓰되, 이 4개 탭은 '기본순'이 기본값이라 칩이 4개다.
     기본값 '기본순'은 기존 순서를 그대로 둔다(무료·공공형 등 기존 탐색 흐름 유지).
       합산순   = (블로그+방문자) 내림차순 → 동점 시 블로그 내림차순
       블로그순 = 블로그 내림차순 → 동점 시 방문자 내림차순
       방문자순 = 방문자 내림차순 → 동점 시 블로그 내림차순
     리뷰가 0·null·undefined 인 곳은 값 0으로 보므로 어떤 정렬에서도 맨 뒤로 간다. */
  var REVIEW_SORT_LIST = [
    { id: 'base', label: '기본순' },
    { id: 'sum', label: '합산순' },
    { id: 'blog', label: '블로그순' },
    { id: 'visitor', label: '방문자순' }
  ];
  function reviewSortChipsHtml(groupKey, current) {
    var cur = current || 'base';
    return '<div class="chip-group review-sort-group" data-chip-group="' + esc(groupKey) + '">' +
      '<span class="chip-group-label">정렬</span>' +
      '<div class="chip-row review-sort-row" role="group" aria-label="정렬" data-chip-group="' + esc(groupKey) + '">' +
      REVIEW_SORT_LIST.map(function (s) {
        var on = cur === s.id;
        return '<button type="button" class="chip review-sort-chip' + (on ? ' is-active' : '') + '" data-filter-group="' + esc(groupKey) + '" data-filter="' + s.id +
          '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(s.label) + '</button>';
      }).join('') + '</div></div>';
  }
  function reviewSortItems(items, mode) {
    if (!mode || mode === 'base') return items;
    return items.slice().sort(function (a, b) {
      var ab = Number(a.blogReviews) || 0, av = Number(a.visitorReviews) || 0;
      var bb = Number(b.blogReviews) || 0, bv = Number(b.visitorReviews) || 0;
      if (mode === 'blog') {
        if (bb !== ab) return bb - ab;
        return bv - av;
      }
      if (mode === 'visitor') {
        if (bv !== av) return bv - av;
        return bb - ab;
      }
      var ta = ab + av;
      var tb = bb + bv;
      if (tb !== ta) return tb - ta;
      return bb - ab;
    });
  }

  /* ======================================================================
     📸 사진관 — 전국 사진관(사진관 · 셀프사진관 · 베이비·가족) 데이터는
     assets/data/studios_all.js 한 파일에 지역(시·도)별로 모아 두고
     '사진관' 탭을 처음 열 때만 불러온다(첫 로딩 속도 유지).
     전국 배치 2~4는 studios_all.js의 regions.<지역id>에 이어 붙이면 된다.
     ====================================================================== */
  var STUDIO_DATA_VERSION = '20261227a';
  var STUDIO_FILTERS_DEFAULT = [
    { id: 'all', label: '전체' },
    { id: '사진관', label: '사진관' },
    { id: '셀프사진관', label: '셀프사진관' },
    { id: '베이비·가족', label: '베이비·가족' }
  ];
  var studiosScriptWaiters = null;
  function loadStudiosScript(regionId, cb) {
    if (window.YOOKAON_STUDIOS && window.YOOKAON_STUDIOS.regions) { cb(true); return; }
    if (studiosScriptWaiters) { studiosScriptWaiters.push(cb); return; }
    studiosScriptWaiters = [cb];
    var finish = function (ok) {
      var list = studiosScriptWaiters || [];
      studiosScriptWaiters = null;
      list.forEach(function (fn) { try { fn(ok); } catch (e) { /* noop */ } });
    };
    var s = document.createElement('script');
    s.src = (window.YookaonData && window.YookaonData.dataBase) ? (window.YookaonData.dataBase + 'studios_all.js?v=' + STUDIO_DATA_VERSION) : (DATA_BASE + 'studios_all.js?v=' + STUDIO_DATA_VERSION);
    s.async = true;
    s.onload = function () { finish(!!(window.YOOKAON_STUDIOS && window.YOOKAON_STUDIOS.regions)); };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }
  function attachStudioData(regionId) {
    var store = window.YookaonData;
    var d = store && store.getRegion(regionId);
    var all = window.YOOKAON_STUDIOS;
    if (!d || !all || !all.regions) return false;
    var raw = all.regions[regionId] || [];
    var items = raw.map(function (r) {
      return {
        name: r.name, district: r.district, address: r.address || '', phone: r.phone || '',
        hours: r.hours || '', priceLine: r.priceLine || '',
        blogReviews: r.blogReviews, visitorReviews: r.visitorReviews, naverPlaceId: r.naverPlaceId,
        lat: r.lat, lng: r.lng, sub: r.sub || '사진관',
        placeUrl: r.placeUrl || (r.naverPlaceId ? 'https://m.place.naver.com/place/' + r.naverPlaceId + '/home' : ''),
        real: true
      };
    });
    d.tabs = d.tabs || {};
    d.tabs.studio = {
      tabLabel: '사진관',
      placeholder: '사진관 검색 (예: 여권, 증명사진, 셀프사진관, 가족사진, 아기사진)',
      emptyText: items.length
        ? '검색어나 필터를 바꿔 다시 찾아보세요.'
        : '이 지역은 아직 사진관 정보를 준비 중이에요. 충청남도부터 차례로 채우고 있어요.',
      filters: all.filters || STUDIO_FILTERS_DEFAULT,
      items: items,
      updatedAt: all.updatedAt || ''
    };
    /* 이 지역에 사진관 데이터가 있을 때만 탭 개수를 채운다(없는 지역은 빈칸). */
    if (raw.length) {
      d.counts = d.counts || {};
      d.counts.studio = items.length;
    }
    return true;
  }

  var regionScriptWaiters = {};
  function loadRegionScript(regionId, cb) {
    var store = window.YookaonData;
    if (!store) { cb(false); return; }
    if (store.hasRegion(regionId)) { cb(true); return; }
    if (!store.getMeta(regionId)) { cb(false); return; }
    if (regionScriptWaiters[regionId]) { regionScriptWaiters[regionId].push(cb); return; }
    regionScriptWaiters[regionId] = [cb];
    var finish = function (ok) {
      var list = regionScriptWaiters[regionId] || [];
      delete regionScriptWaiters[regionId];
      list.forEach(function (fn) { try { fn(ok); } catch (e) { /* noop */ } });
    };
    var s = document.createElement('script');
    var mainVer = REGION_DATA_VER[regionId] || '20261229er18';
    s.src = (window.YookaonData && window.YookaonData.dataBase) ? (window.YookaonData.dataBase + regionId + '.js?v=' + mainVer) : (DATA_BASE + regionId + '.js?v=' + mainVer);
    s.async = true;
    s.onload = function () { finish(!!(window.YookaonData && window.YookaonData.hasRegion(regionId))); };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }

  /* 전국 병·의원(~7.6만 곳)은 <region>_clinics.js 로 나누어 두고,
     병원·약국 탭을 처음 열 때만 불러온다(허브·지역 첫 로딩 속도 유지). */
  var clinicsScriptWaiters = {};
  function loadClinicsScript(regionId, cb) {
    if (window.YOOKAON_CLINICS && window.YOOKAON_CLINICS[regionId]) { cb(true); return; }
    if (clinicsScriptWaiters[regionId]) { clinicsScriptWaiters[regionId].push(cb); return; }
    clinicsScriptWaiters[regionId] = [cb];
    var finish = function (ok) {
      var list = clinicsScriptWaiters[regionId] || [];
      delete clinicsScriptWaiters[regionId];
      list.forEach(function (fn) { try { fn(ok); } catch (e) { /* noop */ } });
    };
    var s = document.createElement('script');
    s.src = (window.YookaonData && window.YookaonData.dataBase) ? (window.YookaonData.dataBase + regionId + '_clinics.js?v=20261229er19') : (DATA_BASE + regionId + '_clinics.js?v=20261229er19');
    s.async = true;
    s.onload = function () { finish(!!(window.YOOKAON_CLINICS && window.YOOKAON_CLINICS[regionId])); };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }

  /* ======================================================================
     🍽️ 맛집·카페 지연 로딩 — tabs.food.items 는 <region>_food.js(맛집) · <region>_cafe.js(카페)
     두 파일로 나누어 두고, 맛집·카페 탭을 처음 열 때만 불러와 원래 순서대로 병합한다.
     (지역 첫 로딩 때 받는 <region>.js 에서 맛집·카페 88,134곳을 덜어 파일을 크게 줄였다.
      counts.food 와 탭 메타는 <region>.js 에 그대로 남아 있어 탭 숫자는 로딩 전에도 같다.)
     ====================================================================== */
  var FOOD_SPLIT_VER = '20261231fs1';
  var foodPartWaiters = {};
  function loadFoodPartScript(regionId, part, cb) {
    var R = window.YOOKAON_FOOD && window.YOOKAON_FOOD[regionId];
    if (R && R[part]) { cb(true); return; }
    var key = regionId + '|' + part;
    if (foodPartWaiters[key]) { foodPartWaiters[key].push(cb); return; }
    foodPartWaiters[key] = [cb];
    var finish = function (ok) {
      var list = foodPartWaiters[key] || [];
      delete foodPartWaiters[key];
      list.forEach(function (fn) { try { fn(ok); } catch (e) { /* noop */ } });
    };
    var s = document.createElement('script');
    s.src = (window.YookaonData && window.YookaonData.dataBase)
      ? (window.YookaonData.dataBase + regionId + '_' + part + '.js?v=' + FOOD_SPLIT_VER)
      : (DATA_BASE + regionId + '_' + part + '.js?v=' + FOOD_SPLIT_VER);
    s.async = true;
    s.onload = function () {
      var r = window.YOOKAON_FOOD && window.YOOKAON_FOOD[regionId];
      finish(!!(r && r[part]));
    };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }
  /* 두 파일을 tabs.food.items 에 원래 순서(foodPos/cafePos)대로 병합한다. */
  function mergeFoodSplit(regionId) {
    var store = window.YookaonData;
    var d = store && store.getRegion(regionId);
    var tab = d && d.tabs && d.tabs.food;
    if (!tab) return 0;
    var items = tab.items || (tab.items = []);
    if (d._foodSplit) return items.length;
    /* 분리 전 <region>.js 캐시(맛집·카페가 이미 다 들어 있음)라면 중복으로 넣지 않는다. */
    if (items.length && items.length >= ((d.counts && d.counts.food) || 0)) { d._foodSplit = true; return items.length; }
    var R = window.YOOKAON_FOOD && window.YOOKAON_FOOD[regionId];
    if (!R || !R.food || !R.cafe) return 0;
    var food = R.food, cafe = R.cafe, fp = R.foodPos || [], cp = R.cafePos || [];
    var out = [];
    var i = 0, j = 0;
    if (fp.length === food.length && cp.length === cafe.length) {
      while (i < food.length || j < cafe.length) {
        if (j >= cafe.length || (i < food.length && fp[i] < cp[j])) out.push(food[i++]);
        else out.push(cafe[j++]);
      }
    } else {
      out = food.concat(cafe);
    }
    for (var k = 0; k < out.length; k++) items.push(out[k]);
    d._foodSplit = true;
    return items.length;
  }

  function createRegionController(root) {
    root = root || document;

    var tabsEl = $('#tabbar', root);
    var tabBtns = tabsEl ? $$('.tab', tabsEl) : [];
    /* 탭 버튼을 REGION_TABS 순서대로 다시 붙여, HTML 순서가 달라도 모든 지역이 같은 순서로 보이게 한다. */
    (function applyTabOrder() {
      if (!tabsEl) return;
      var bar = tabsEl.querySelector('.tabbar') || tabsEl;
      var byId = {};
      $$('.tab', bar).forEach(function (btn) { byId[btn.getAttribute('data-tab')] = btn; });
      TAB_ORDER.forEach(function (id) { if (byId[id]) bar.appendChild(byId[id]); });
    })();
    var panel = $('#panel', root);
    var resultArea = $('#resultArea', root);
    var searchInput = $('#itemSearch', root);
    var chipsEl = $('#filterChips', root);
    var martModeEl = $('#martModeToggle', root);
    var regionEl = $('#regionSelect', root);
    var districtEl = $('#districtChips', root);
    var nearbyToggle = $('#nearbyToggle', root);
    var nearbyNote = $('#nearbyNote', root);
    var statEl = $('#statChips', root);
    var countEl = $('#resultCount', root);
    var toolbar = $('#toolbar', root);
    var nonpayShortcutEl = $('#nonpayShortcut', root);
    var hashEnabled = document.body.getAttribute('data-page') === 'region';

    var data = null;
    var meta = null;
    var state = { tab: 'play-all', tier: 'all', kind: 'all', medical: 'all', medType: 'all', dept: 'all', medDeptMore: false, price: 'all', priceTheme: 'all', foodKind: 'all', foodReview: 'all', foodSort: 'sum', playSort: 'base', playSub: 'all', tourSort: 'base', vetSort: 'base', studioSort: 'base', parkingKind: 'all', parkingFee: 'all', parkType: 'all', libraryKind: 'all', tourKind: 'all', tourSub: 'all', tourInfant: 'all', festStatus: 'all', festMonth: 'all', festKind: 'all', martFilter: 'all', martMode: 'mart', marketFilter: 'all', vetKind: 'all', vetSub: 'all', studioKind: 'all', district: 'all', query: '' };
    var parkingIndex = null;
    /* 카드 목록 탭(관광지·주차장·공원·놀이터·맛집·도서관·동물병원·축제·마트·병원·약국)은
       한 번에 수백~수천 장을 그리면 모바일이 버벅여서, 처음 60곳만 그리고
       '더 보기'로 60곳씩 이어서 그린다(모바일 렌더링 지연 방지).
       자르는 것은 화면에 그리는 배열뿐이라 필터 칩 개수·결과 수·정렬은 전체 항목 기준 그대로다. */
    var MED_PAGE_SIZE = 60;
    var LIST_PAGE_SIZE = MED_PAGE_SIZE;
    var listLimit = LIST_PAGE_SIZE;
    var listPageSig = '';
    /* 📍 내 주변순 / 이 장소 기준 가까운 순
       · geo.mode: '' (꺼짐) · 'me' (내 위치) · 'place' (카드에서 고른 기준 장소)
       · 좌표는 이 브라우저 안에서만 거리 계산에 쓰이고 서버로 보내지 않는다. */
    var geo = { mode: '', name: '', lat: null, lng: null };

    function setText(sel, text) {
      var el = $(sel, root);
      if (el) el.textContent = text;
    }

    function matchHay(hay, q) {
      if (!q) return true;
      return q.split(/\s+/).every(function (word) { return hay.indexOf(word) !== -1; });
    }

    function playHay(item) {
      var tier = TIER_MAP[item.tier];
      return normalize([
        item.name, item.type, item.district, item.address, item.hours,
        item.price, item.priceNote, item.target, item.kind, item.tier, item.desc,
        tier ? tier.label : '', (item.tags || []).join(' '),
        (item.features || []).join(' '), sval(item.note), sval(item.source), item.phone
      ].join(' '));
    }

    function medHay(item) {
      if (item._hay != null) return item._hay;
      var npayHay = item.npay ? ('비급여 비급여진료비 ' + (item.npay.i || []).map(function (x) { return x[0]; }).join(' ')) : '';
      item._hay = normalize([
        item.name, item.type, item.district, item.address, item.hours,
        item.price, item.priceNote, item.target, item.category, item.desc, item.dept,
        (item.tags || []).join(' '), (item.features || []).join(' '), sval(item.note), sval(item.source), item.phone, npayHay
      ].join(' '));
      return item._hay;
    }

    function priceHay(item, groupLabel) {
      /* 테마 칩 라벨(키즈카페·관광지·사진관·아동공연)도 검색어에 걸리게 한다. */
      var themeLabel = (item.theme && typeof PRICE_THEME_LABEL !== 'undefined' && PRICE_THEME_LABEL[item.theme]) || '';
      return normalize([item.name, item.district, item.target, item.feature, item.hours, item.feeText, sval(item.source), groupLabel, themeLabel].join(' '));
    }

    function foodHay(item) {
      return normalize([
        item.name, item.type, item.kind, item.kindLabel, item.district, item.address, item.hours, item.phone,
        item.desc, (item.amenities || []).join(' '), (item.conveniences || []).join(' '),
        (item.tags || []).join(' '), sval(item.source), item.reviewBasis, item.id
      ].join(' '));
    }

    function fmtCount(n) {
      if (n == null || n === '' || isNaN(Number(n))) return '-';
      return Number(n).toLocaleString('ko-KR');
    }

    /* ---------- 📝 블로그 후기 · 🧾 방문자 후기 공통 표시 (전 장소 탭 공용) ----------
       · 데이터에 blogReviews / visitorReviews 숫자가 있을 때만 그린다(null·undefined는 숨김 → 빈 0 플레이스홀더 금지).
       · 실제 0이면 0을 그대로 보여 준다. 새 배치(동물병원·소아과·관광지·공원·병원·약국·주차장)가 값을 채우면
         카드 코드를 건드리지 않고 자동으로 이 줄이 나타난다. */
    function reviewCountBits(item) {
      var bits = [];
      if (!item) return bits;
      if (item.blogReviews != null) bits.push('📝 블로그 후기 ' + fmtCount(item.blogReviews));
      if (item.visitorReviews != null) bits.push('🧾 방문자 후기 ' + fmtCount(item.visitorReviews));
      return bits;
    }
    function reviewLineHtml(item) {
      var bits = reviewCountBits(item);
      if (!bits.length) return '';
      return '<p class="price-line is-review-only"><small>' + esc(bits.join(' · ')) + '</small></p>';
    }

    function districtMatch(item) {
      return state.district === 'all' || (item.district || '') === state.district;
    }

    /* ----- 📍 거리 순 정렬 도우미 (내 주변순 · 이 장소 기준 가까운 순) -----
       Haversine 거리(m)로 가까운 순 정렬하고, 좌표가 없는 항목은 맨 뒤로 보낸다. */
    function nearbyActive() {
      return !!(geo.mode && typeof geo.lat === 'number' && typeof geo.lng === 'number' && isFinite(geo.lat) && isFinite(geo.lng));
    }
    function fmtNearDist(m) {
      if (m == null || !isFinite(m)) return '';
      if (m < 1000) {
        var r10 = Math.max(10, Math.round(m / 10) * 10);
        if (r10 >= 1000) return '1.0km';
        return r10 + 'm';
      }
      return (m / 1000).toFixed(1) + 'km';
    }
    function itemNearDistance(item) {
      if (!nearbyActive() || !hasCoord(item)) return null;
      return distanceMeters(geo.lat, geo.lng, item.lat, item.lng);
    }
    function orderByNear(items) {
      if (!nearbyActive()) return items;
      var idx = 0;
      return items.map(function (it) { return { it: it, d: itemNearDistance(it), i: idx++ }; })
        .sort(function (a, b) {
          var da = a.d == null ? Infinity : a.d;
          var db = b.d == null ? Infinity : b.d;
          if (da !== db) return da - db;
          return a.i - b.i;
        }).map(function (x) { return x.it; });
    }
    /* ----- ✓ 가봤어요 표시한 곳은 목록 맨 아래로 -----
       안정 분할(stable partition): 안 간 곳은 원래 순서 그대로 위에,
       가봤어요 표시한 곳은 원래 순서 그대로 맨 아래에 둔다.
       📍 내 주변순 / 이 장소 기준 가까운 순 정렬 뒤에도 이 순서를 지킨다. */
    function savedRegionId() {
      return (data && data.id) || (meta && meta.id) || document.body.getAttribute('data-region') || 'seoul';
    }
    function itemVisited(tabId, item) {
      var e = savedLoad()[savedPlaceKey(savedRegionId(), tabId, item)];
      return !!(e && e.visited);
    }
    function visitedLast(items, tabId) {
      var normal = [], visited = [];
      for (var i = 0; i < items.length; i++) {
        if (itemVisited(tabId, items[i])) visited.push(items[i]);
        else normal.push(items[i]);
      }
      return visited.length ? normal.concat(visited) : items;
    }
    function visitedClass(tabId, item) {
      return itemVisited(tabId, item) ? ' is-visited' : '';
    }
    function nearBadgeHtml(item) {
      if (!nearbyActive()) return '';
      var d = itemNearDistance(item);
      if (d == null) return '';
      return ' <span class="near-badge">📍 ' + esc(fmtNearDist(d)) + '</span>';
    }
    /* 카드에서 이 장소를 기준점으로 삼는 버튼 (좌표가 있는 카드에만).
       ☆ 찜 · 가봤어요와 같은 줄(.save-row)에 나란히 들어가므로 짧게 '📍 가까운 순'으로 쓰고
       aria-label 에 '이 장소 기준 가까운 순'을 남긴다. */
    function cardNearbyBtnHtml(item) {
      if (!hasCoord(item)) return '';
      var on = nearbyActive() && geo.mode === 'place' && geo.name === item.name && geo.lat === item.lat && geo.lng === item.lng;
      return '<button type="button" class="near-base-btn' + (on ? ' is-active' : '') + '"' +
        ' data-near-lat="' + item.lat + '" data-near-lng="' + item.lng + '" data-near-name="' + esc(item.name) + '"' +
        ' aria-label="이 장소 기준 가까운 순" title="이 장소 기준 가까운 순으로 정렬"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '">📍 가까운 순</button>';
    }
    function updateNearbyUi() {
      var on = nearbyActive();
      if (nearbyToggle) {
        nearbyToggle.classList.toggle('is-active', on);
        nearbyToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) {
          var label = geo.mode === 'place' ? (esc(geo.name) + ' 주변순') : '내 위치 가까운 순';
          nearbyToggle.innerHTML = '📍 ' + label + ' <span class="near-clear">· ✕ 해제</span>';
        } else {
          nearbyToggle.innerHTML = '📍 내 주변순';
        }
      }
      if (nearbyNote) {
        if (on) {
          nearbyNote.hidden = false;
          nearbyNote.textContent = (geo.mode === 'place'
            ? '📍 ' + geo.name + ' 기준 가까운 순으로 정렬했어요.'
            : '📍 내 위치 기준 가까운 순으로 정렬했어요.') +
            ' 위치 정보는 이 브라우저 안에서만 거리 계산에 쓰이고 서버로 보내지 않아요.';
        } else {
          nearbyNote.hidden = true;
          nearbyNote.textContent = '';
        }
      }
    }
    function clearNearby() {
      geo = { mode: '', name: '', lat: null, lng: null };
      updateNearbyUi();
      renderResults();
    }
    function requestNearbyMe() {
      if (!navigator.geolocation) {
        showToast('이 기기에서는 위치 정보를 사용할 수 없어요.');
        return;
      }
      if (nearbyToggle) nearbyToggle.classList.add('is-loading');
      navigator.geolocation.getCurrentPosition(function (pos) {
        if (nearbyToggle) nearbyToggle.classList.remove('is-loading');
        geo = { mode: 'me', name: '내 위치', lat: pos.coords.latitude, lng: pos.coords.longitude };
        updateNearbyUi();
        renderResults();
        showToast('📍 내 위치 기준 가까운 순으로 정렬했어요.');
      }, function () {
        if (nearbyToggle) nearbyToggle.classList.remove('is-loading');
        var msg = '위치 권한을 허용하면 가까운 순으로 정렬할 수 있어요.';
        showToast(msg);
        if (nearbyNote) {
          nearbyNote.hidden = false;
          nearbyNote.textContent = msg + ' 위치 정보는 이 브라우저 안에서만 거리 계산에 쓰이고 서버로 보내지 않아요.';
        }
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    }

    /* ----- 전국 병·의원(국립중앙의료원, 7.6만 곳) lazy-load & 병합 ----- */
    function mergeClinics(payload) {
      if (!payload || !payload.i || !data) return 0;
      var types = payload.t || [];
      var dsts = data.districts || [];
      var medTab = data.tabs && data.tabs.medical;
      if (!medTab) return 0;
      var items = medTab.items || (medTab.items = []);
      var pile = [];
      for (var i = 0; i < payload.i.length; i++) {
        var r = payload.i[i];
        var sch = r[8] || null;
        var it = {
          id: 'h' + (r[0] || ''),
          name: r[1],
          type: types[r[2]] || '의료기관',
          dept: CLINIC_DEPTS[r[3]] || '기타 의원',
          district: dsts[r[4]] || '',
          address: r[5] || '',
          phone: r[6] || '',
          tags: r[7] ? String(r[7]).split(' ') : [],
          schedule: sch,
          real: true,
          clinic: true,
          note: CLINIC_NOTE,
          statusNote: CLINIC_NOTE,
          source: CLINIC_SOURCE
        };
        if (r[9] != null && r[10] != null) { it.lat = r[9]; it.lng = r[10]; }
        if (r[11]) { it.pediDent = r[11]; }
        /* 응급의료기관(공식 E-Gen 현황) 행: r[12]=응급실 24시간·외래 … 문구 — type·features·hours 보강 */
        if (r[12]) { it.type = it.type + ' · 응급실'; it.hours = r[12]; it.features = ['응급실 운영(24시간)']; }
        if (!sch) { it.hoursUnknown = true; it.hours = '운영시간 확인 필요 (낮 진료)'; }
        pile.push(it);
      }
      for (var j = 0; j < pile.length; j++) items.push(pile[j]);
      data.counts = data.counts || {};
      data.counts.medical = items.length;
      medTab.clinicsCount = pile.length;
      data._clinicsLoaded = true;
      data._clinicsCount = pile.length;
      return pile.length;
    }
    function startClinicsLoad() {
      if (!data || !meta || data._clinicsLoading) return;
      var reqRegion = meta.id;
      var reqData = data;
      data._clinicsLoading = true;
      renderResults();
      loadClinicsScript(reqRegion, function (ok) {
        if (!data || data !== reqData || meta.id !== reqRegion) return;
        data._clinicsLoading = false;
        var payload = window.YOOKAON_CLINICS && window.YOOKAON_CLINICS[reqRegion];
        if (!ok || !payload) {
          data._clinicsFailed = true;
          if (TAB_MAP[state.tab] && TAB_MAP[state.tab].kind === 'medical') renderResults();
          return;
        }
        data._clinicsFailed = false;
        mergeClinics(payload);
        fillHeader();
        if (TAB_MAP[state.tab] && TAB_MAP[state.tab].kind === 'medical') {
          renderDistrictChips();
          renderChips();
          renderResults();
        }
      });
    }

    /* 🍽️ 맛집·카페 데이터(탭을 처음 열 때 지연 로딩) */
    function foodDataReady() {
      if (!data || !data.tabs || !data.tabs.food) return true;
      if (data._foodSplit) return true;
      var items = data.tabs.food.items || [];
      var want = (data.counts && data.counts.food) || 0;
      if (items.length && items.length >= want) { data._foodSplit = true; return true; }
      return false;
    }
    function startFoodLoad() {
      if (!data || !meta || data._foodLoading) return;
      var reqRegion = meta.id;
      var reqData = data;
      var pending = 2, okFood = false, okCafe = false;
      reqData._foodLoading = true;
      reqData._foodFailed = false;
      var done = function () {
        reqData._foodLoading = false;
        if (!data || data !== reqData || !meta || meta.id !== reqRegion) return;
        if (!okFood || !okCafe) {
          reqData._foodFailed = true;
          if (TAB_MAP[state.tab] && TAB_MAP[state.tab].kind === 'food') renderResults();
          return;
        }
        mergeFoodSplit(reqRegion);
        if (TAB_MAP[state.tab] && TAB_MAP[state.tab].kind === 'food') {
          fillHeader();
          renderDistrictChips();
          renderChips();
          renderResults();
        }
      };
      var tick = function () { if (--pending <= 0) done(); };
      loadFoodPartScript(reqRegion, 'food', function (ok) { okFood = ok; tick(); });
      loadFoodPartScript(reqRegion, 'cafe', function (ok) { okCafe = ok; tick(); });
    }

    /* ----- 🅿️ 주변 1km 주차장 계산 도우미 -----
       주차장을 0.02도(약 1.8~2.2km) 격자로 묶어 두고, 장소 주변 3×3 격자만 확인한다. */
    function parkingItems() {
      return (data && data.tabs && data.tabs.parking && data.tabs.parking.items) || [];
    }
    function buildParkingIndex() {
      if (parkingIndex) return parkingIndex;
      var cells = {};
      var list = parkingItems();
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (typeof p.lat === 'number' && typeof p.lng === 'number' && isFinite(p.lat) && isFinite(p.lng)) {
          var key = Math.floor(p.lat * 50) + '|' + Math.floor(p.lng * 50);
          if (!cells[key]) cells[key] = [];
          cells[key].push(p);
        }
      }
      parkingIndex = { cells: cells };
      return parkingIndex;
    }
    function hasCoord(item) {
      return !!(item && typeof item.lat === 'number' && typeof item.lng === 'number' && isFinite(item.lat) && isFinite(item.lng));
    }
    function nearbyParking(lat, lng) {
      if (typeof lat !== 'number' || typeof lng !== 'number' || !isFinite(lat) || !isFinite(lng)) return [];
      var idx = buildParkingIndex();
      var cy = Math.floor(lat * 50), cx = Math.floor(lng * 50);
      var out = [];
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          var arr = idx.cells[(cy + dy) + '|' + (cx + dx)];
          if (!arr) continue;
          for (var i = 0; i < arr.length; i++) {
            var p = arr[i];
            var d = distanceMeters(lat, lng, p.lat, p.lng);
            if (d <= 1000) out.push({ p: p, d: d });
          }
        }
      }
      out.sort(function (a, b) { return a.d - b.d; });
      return out;
    }
    function fmtDistance(m) {
      return Math.max(10, Math.round(m / 10) * 10) + 'm';
    }
    function parkingFeeSummary(p) {
      return p.fee === '무료' ? '무료' : (p.feeNote || '유료');
    }
    function parkingRowHtml(p, distText) {
      var kindCls = p.kind === '공영' ? 'np-badge is-public' : 'np-badge is-private';
      var meta = parkingFeeSummary(p) + (p.spaces ? ' · 주차장 ' + p.spaces + '면' : '') + (p.hours ? ' · ' + p.hours : '');
      return '<li>' +
        '<div class="np-head">' +
          '<strong>' + esc(p.name) + '</strong>' +
          '<span class="' + kindCls + '">' + esc(p.kind) + '</span>' +
          (distText ? '<span class="np-dist">' + esc(distText) + '</span>' : '') +
        '</div>' +
        '<p class="np-meta">' + esc(meta) + '</p>' +
        (p.address ? '<p class="np-meta">' + esc(p.address) + '</p>' : '') +
        '<div class="np-links">' +
          '<a href="' + esc(naverMapUrl(p)) + '">🗺️ 네이버 지도</a>' +
          '<a href="' + esc(kakaoMapUrl(p)) + '">카카오맵</a>' +
        '</div>' +
      '</li>';
    }
    function findDongToken(item) {
      var a = String(item && item.address || '').replace(/[(),]/g, ' ');
      var parts = a.split(/\s+/);
      for (var i = 0; i < parts.length; i++) {
        var t = parts[i];
        if (/^[가-힣]{1,6}(?:동|읍|면)$/.test(t) && t !== '상가동' && t !== '아파트동') return t;
      }
      return '';
    }
    function dongParkingMatches(district, dong) {
      var list = parkingItems();
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (district && p.district && p.district !== district) continue;
        if (String(p.address || '').indexOf(dong) !== -1) out.push(p);
      }
      return out;
    }
    function nearbyParkingHtml(item) {
      if (!data || !parkingItems().length) return '';
      if (hasCoord(item)) {
        var near = nearbyParking(item.lat, item.lng);
        /* 실제 1km 주차장이 있을 때만 박스를 보여 준다 — 빈 안내 박스는 카드만 길어지게 한다. */
        if (!near.length) return '';
        return '<details class="nearby-parking" data-nearby-lat="' + item.lat + '" data-nearby-lng="' + item.lng + '">' +
          '<summary>🅿️ 주변 1km 주차장 ' + near.length + '곳</summary>' +
          '<div class="nearby-parking-body" data-filled="0"></div>' +
          '</details>';
      }
      var dong = findDongToken(item);
      if (dong) {
        var dm = dongParkingMatches(item.district || '', dong);
        if (dm.length) {
          return '<details class="nearby-parking" data-nearby-dong="' + esc(dong) + '" data-nearby-district="' + esc(item.district || '') + '">' +
            '<summary>🅿️ 같은 동(' + esc(dong) + ') 주차장 ' + dm.length + '곳</summary>' +
            '<div class="nearby-parking-body" data-filled="0"></div>' +
            '</details>';
        }
      }
      /* 좌표가 없고 같은 동 주차장도 없으면 빈 '좌표 정보 준비 중' 박스를 넣지 않는다. */
      return '';
    }
    function fillNearbyParking(det) {
      var body = det.querySelector('.nearby-parking-body');
      if (!body || body.getAttribute('data-filled') === '1') return;
      body.setAttribute('data-filled', '1');
      var latAttr = det.getAttribute('data-nearby-lat');
      var lngAttr = det.getAttribute('data-nearby-lng');
      var html = '';
      if (latAttr !== null && lngAttr !== null) {
        var near = nearbyParking(parseFloat(latAttr), parseFloat(lngAttr));
        html = '<ul class="nearby-parking-list">' +
          near.slice(0, 5).map(function (n) { return parkingRowHtml(n.p, fmtDistance(n.d)); }).join('') +
          '</ul>';
        if (near.length > 5) {
          html += '<p class="nearby-parking-more">가까운 5곳만 표시 · 주변 1km 주차장 ' + near.length + '곳 중 나머지는 주차장 탭에서 확인하세요.</p>';
        }
      } else {
        var dong = det.getAttribute('data-nearby-dong') || '';
        var district = det.getAttribute('data-nearby-district') || '';
        var dm = dongParkingMatches(district, dong);
        html = '<p class="nearby-parking-note">좌표 정보가 없어 같은 동 기준으로 찾았어요.</p>' +
          '<ul class="nearby-parking-list">' +
          dm.slice(0, 5).map(function (p) { return parkingRowHtml(p, ''); }).join('') +
          '</ul>';
        if (dm.length > 5) {
          html += '<p class="nearby-parking-more">같은 동 주차장 ' + dm.length + '곳 중 5곳만 표시했어요. 전체는 주차장 탭에서 확인하세요.</p>';
        }
      }
      body.innerHTML = html || '<p class="nearby-parking-note">표시할 주차장이 없어요.</p>';
    }

    /* ----- 헤더 정보 채우기 ----- */
    function fillHeader() {
      if (!meta || !data) return;
      CURRENT_META = meta;
      /* 관광지·반려동물·요금비교 탭 타일 숫자는 데이터에 박힌 예전 수동 숫자 대신
         지금 불러온 데이터로 다시 센 값으로 맞춘다(extra 파일이 아직 안 왔으면 그대로 둔다). */
      syncDerivedCounts();
      setText('#regionEyebrow', meta.group + ' · ' + meta.fullName);
      setText('#regionTitle', meta.name + ' 생활정보');
      setText('#breadcrumbCurrent', meta.name);
      if (regionEl && regionEl.value !== meta.id) renderRegionSelect();

      /* SEO canonical·og:url 은 지금 열린 지역(?id=<meta.id>)으로 맞춘다.
         정적 기본값은 ?id=seoul 이지만 17개 지역이 region/index.html 하나를 같이 쓰므로
         다른 지역이 열리면 ?id=값을 실제 지역으로 바꿔 색인이 서울로 모이지 않게 한다. */
      if (hashEnabled) {
        var canonUrl = 'https://kids-info-kr.github.io/region/index.html?id=' + encodeURIComponent(meta.id);
        var canonLink = document.querySelector('link[rel="canonical"]');
        if (canonLink) canonLink.setAttribute('href', canonUrl);
        var ogUrlMeta = document.querySelector('meta[property="og:url"]');
        if (ogUrlMeta) ogUrlMeta.setAttribute('content', canonUrl);
      }

      var tabbar = $('#tabbar', root);
      if (tabbar) tabbar.setAttribute('aria-label', meta.name + ' 생활정보 카테고리');
      var content = $('#regionContent', root);
      if (content) content.setAttribute('aria-label', meta.name + ' 상세 정보');
      var stats = $('#statChips', root);
      if (stats) stats.setAttribute('aria-label', meta.name + ' 영업 중 안내 (누르면 병원·약국 탭으로 이동)');

      /* 상단 알약은 '영업 중인 병원·약국' 하나만 남긴다(나머지는 11칸 탭·필터와 중복). */
      updateOpenNowStat();

      var c = data.counts || {};
      if (tabsEl) {
        $$('[data-count]', tabsEl).forEach(function (el) {
          var key = el.getAttribute('data-count');
          var n = key === 'play-all' ? c.play : c[key];
          if (n != null) el.textContent = n;
          else el.textContent = '';
        });
      }

      if (hashEnabled) {
        document.title = meta.name + ' 생활정보 — 놀이터·키즈카페·맛집·카페·병원·약국·주차장·공원·도서관·관광지·축제·공연·복합몰·마트·시장·반려동물·사진관 | 오늘 뭐하고 놀지?';
      }
    }

    /* ----- 맨 위 '영업 중인 병원·약국' 칩 -----
       지금 시각 기준으로 영업 중(점심시간 포함)인 병원·약국 수를 선택한 시·군·구 기준으로 센다. */
    function openNowCount() {
      if (!data || !data.tabs || !data.tabs.medical) return 0;
      var now = nowSeoul();
      var items = data.tabs.medical.items || [];
      var count = 0;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (state.district !== 'all' && (it.district || '') !== state.district) continue;
        var st = getOpenStatus(it, now);
        if (isServingStatus(st)) count++;
      }
      return count;
    }
    function updateOpenNowStat() {
      var el = $('#stat-opennow', root);
      if (el) el.textContent = String(openNowCount());
    }

    /* ----- 시·군·구 선택 드롭다운 -----
       가로 스크롤 칩 줄 대신 한 줄짜리 <select> 드롭다운으로 표시한다.
       옵션마다 현재 탭·필터·검색어 기준의 항목 수를 같이 보여 준다. */
    function districtCountsForCurrentTab() {
      var tabDef = TAB_MAP[state.tab];
      var empty = { total: 0, counts: {} };
      if (!tabDef || !data) return empty;
      var q = normalize(state.query);
      var list = [];
      function collect(items, hayFn, extraOk) {
        if (!items) return;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          if (q && !matchHay(hayFn(it), q)) continue;
          if (extraOk && !extraOk(it)) continue;
          list.push(it);
        }
      }
      var kind = tabDef.kind;
      if (kind === 'play') {
        var activeTier = tabDef.tier || state.tier;
        collect(data.tabs.play && data.tabs.play.items, playHay, function (it) {
          if (activeTier !== 'all' && it.tier !== activeTier) return false;
          return state.kind === 'all' || it.kind === state.kind;
        });
      } else if (kind === 'food') {
        collect(data.tabs.food && data.tabs.food.items, foodHay, function (it) {
          if (state.foodKind !== 'all' && it.kind !== state.foodKind) return false;
          return foodReviewMatch(state.foodReview, it);
        });
      } else if (kind === 'medical') {
        /* 💉 비급여 검색 모드면 시·군·구 개수도 비급여 신고 병원 수로 센다. */
        var npPlan = nonpayPlan();
        if (npPlan && npPlan.kind !== 'pending') {
          var npc = nonpayDistrictCounts(npPlan);
          if (npc) return npc;
        }
        var now = nowSeoul();
        collect(data.tabs.medical && data.tabs.medical.items, medHay, function (it) {
          return medFilterMatch(state.medical, it, now) && medTypeMatch(state.medType, it);
        });
      } else if (kind === 'parking') {
        collect(data.tabs.parking && data.tabs.parking.items, parkingHay, function (it) {
          if (state.parkingKind !== 'all' && it.kind !== state.parkingKind) return false;
          return state.parkingFee === 'all' || it.fee === state.parkingFee;
        });
      } else if (kind === 'park') {
        collect(data.tabs.park && data.tabs.park.items, parkHay, function (it) {
          return state.parkType === 'all' || it.parkType === state.parkType;
        });
      } else if (kind === 'library') {
        collect(data.tabs.library && data.tabs.library.items, libraryHay, function (it) {
          return state.libraryKind === 'all' || it.ltype === state.libraryKind;
        });
      } else if (kind === 'tour') {
        collect(data.tabs.tour && data.tabs.tour.items, tourHay, function (it) {
          if (tourIsPetOnly(it)) return false;
          if (!tourKindMatch(state.tourKind, it)) return false;
          if (!tourSubMatch(state.tourKind, state.tourSub, it)) return false;
          return state.tourInfant !== 'inf' || tourHasInfant(it);
        });
      } else if (kind === 'vet') {
        var petList = petAllItems();
        for (var pj = 0; pj < petList.length; pj++) {
          var pit = petList[pj];
          if (q && !matchHay(petHay(pit), q)) continue;
          if (!petCategoryMatch(state.vetKind, pit)) continue;
          if (!petVetDetailMatch(state.vetSub, pit)) continue;
          list.push(pit);
        }
      } else if (kind === 'festival') {
        var ftoday = festivalToday();
        collect(data.tabs.festival && data.tabs.festival.items, festivalHay, function (it) {
          var fst = festivalStatus(it, ftoday);
          if (fst === 'ended') return false;
          if (state.festKind !== 'all' && festivalKindOf(it) !== state.festKind) return false;
          if (state.festStatus !== 'all' && fst !== state.festStatus) return false;
          if (state.festMonth !== 'all' && festivalMonths(it, ftoday).indexOf(Number(state.festMonth)) === -1) return false;
          return true;
        });
      } else if (kind === 'mart') {
        if (state.martMode === 'market' && data.tabs.market) {
          var mktCal = marketDayCalc(nowSeoul());
          collect(data.tabs.market.items, marketHay, function (it) {
            return marketFilterMatch(state.marketFilter, it, mktCal);
          });
        } else {
          var mNow = nowSeoul();
          collect(data.tabs.mart && data.tabs.mart.items, martHay, function (it) {
            if (state.martFilter === 'all') return true;
            if (state.martFilter === 'MALL') return !!it.mall;
            if (state.martFilter === 'open') return martIsOpenNow(it, mNow);
            return it.brandCode === state.martFilter;
          });
        }
      } else if (kind === 'studio') {
        collect(data.tabs.studio && data.tabs.studio.items, studioHay, function (it) {
          return state.studioKind === 'all' || (it.sub || '사진관') === state.studioKind;
        });
      } else {
        var priceTab = data.tabs.prices || {};
        /* 기존 정리 요금 + 자동 연동 항목(키즈카페·관광지·아동공연)을 모두 센다. */
        collect(priceAllRows(priceTab), function (it) { return priceHay(it, it.groupLabel); }, function (it) {
          if (state.price !== 'all' && it.group !== state.price) return false;
          return state.priceTheme === 'all' || it.theme === state.priceTheme;
        });
      }
      var counts = {};
      for (var i = 0; i < list.length; i++) {
        var d = list[i].district || '';
        counts[d] = (counts[d] || 0) + 1;
      }
      return { total: list.length, counts: counts };
    }

    /* ----- 시·도 선택 드롭다운 ([시·도 ▾] [시·군·구 ▾] 1줄 2단 · 2026-12-31 rg1) -----
       · 17개 시·도는 common.js의 window.YOOKAON_REGIONS(짧은 이름 서울·경기·충남…) 순서 그대로 쓴다.
       · 지금 열린 지역(meta.id)을 자동 선택하고, 다른 시·도를 고르면 지금 보던 탭 해시를 그대로
         달고 region/index.html?id=<새 지역>#<현재 탭> 으로 이동한다(region-switcher.js와 같은 방식).
       · 최근 지역(localStorage yookaon_home_region_v1)도 함께 맞춘다. */
    var REGION_SELECT_FALLBACK = [
      { id: 'seoul', name: '서울' }, { id: 'gyeonggi', name: '경기' }, { id: 'incheon', name: '인천' },
      { id: 'gangwon', name: '강원' },
      { id: 'chungnam', name: '충남' }, { id: 'chungbuk', name: '충북' }, { id: 'daejeon', name: '대전' }, { id: 'sejong', name: '세종' },
      { id: 'jeonbuk', name: '전북' }, { id: 'jeonnam', name: '전남' }, { id: 'gwangju', name: '광주' },
      { id: 'gyeongbuk', name: '경북' }, { id: 'gyeongnam', name: '경남' }, { id: 'busan', name: '부산' }, { id: 'daegu', name: '대구' }, { id: 'ulsan', name: '울산' },
      { id: 'jeju', name: '제주' }
    ];
    function regionSelectList() {
      var list = window.YOOKAON_REGIONS;
      var out = [];
      if (list && list.length) {
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].id && list[i].name) out.push({ id: String(list[i].id).toLowerCase(), name: list[i].name });
        }
      }
      return out.length ? out : REGION_SELECT_FALLBACK;
    }
    function renderRegionSelect() {
      if (!regionEl) return;
      var list = regionSelectList();
      if (!list.length) return;
      if (!regionEl.options.length) {
        var html = '', i;
        for (i = 0; i < list.length; i++) {
          html += '<option value="' + esc(list[i].id) + '">' + esc(list[i].name) + '</option>';
        }
        regionEl.innerHTML = html;
      }
      var curId = (meta && meta.id) || String((document.body && document.body.getAttribute('data-region')) || '').toLowerCase();
      var curName = '';
      for (var j = 0; j < list.length; j++) {
        if (list[j].id === curId) { regionEl.value = curId; curName = list[j].name; break; }
      }
      regionEl.setAttribute('aria-label', '시·도 선택' + (curName ? ' — 현재 ' + curName : ''));
    }

    function renderDistrictChips() {
      if (!districtEl) return;
      if (!data) { districtEl.innerHTML = ''; return; }
      var districts = data.districts || [];
      if (!districts.length) { districtEl.innerHTML = ''; return; }
      var activeDistrict = state.district && state.district !== 'all' ? state.district : 'all';
      if (activeDistrict !== 'all' && districts.indexOf(activeDistrict) === -1) activeDistrict = 'all';
      var dc = districtCountsForCurrentTab();
      var fmtN = function (n) { return Number(n || 0).toLocaleString('ko-KR'); };
      /* 2026-12-31 rg1: 왼쪽에 [시·도 ▾]가 나란히 붙어 1줄 2단이 되므로 '📍 지역' 글자 라벨은 뺀다(폭 절약). */
      var html = '<div class="district-select-box">' +
        '<select id="districtSelect" class="district-select" aria-label="시·군·구 지역 선택">' +
        '<option value="all"' + (activeDistrict === 'all' ? ' selected' : '') + '>전체 (' + fmtN(dc.total) + ')</option>';
      districts.forEach(function (d) {
        html += '<option value="' + esc(d) + '"' + (d === activeDistrict ? ' selected' : '') + '>' +
          esc(d) + ' (' + fmtN(dc.counts[d] || 0) + ')</option>';
      });
      html += '</select><span class="district-select-arrow" aria-hidden="true">▾</span></div>';
      districtEl.innerHTML = html;
    }

    function syncDistrictUrl() {
      if (!hashEnabled || !meta || !window.history || !window.history.replaceState) return;
      var url = '?id=' + encodeURIComponent(meta.id);
      if (state.district && state.district !== 'all') url += '&district=' + encodeURIComponent(state.district);
      url += (window.location.hash || '');
      try { window.history.replaceState(null, '', url); } catch (e) { /* noop */ }
    }

    /* ----- 탭 전환 ----- */
    function activateTab(tabId, opts) {
      opts = opts || {};
      /* 예전 #free / #paid 링크(또는 남은 참조)는 놀이터 탭의 무료/유료 필터로 연결한다. */
      if (tabId === 'free' || tabId === 'paid') {
        opts = { silent: opts.silent, tier: tabId, kind: opts.kind };
        tabId = 'play-all';
      }
      if (!TAB_MAP[tabId]) tabId = 'play-all';
      state.tab = tabId;
      /* 병원·약국 탭을 다시 열면 비급여 데이터 로드 실패 상태를 풀어 다시 시도할 수 있게 한다. */
      if (TAB_MAP[tabId] && TAB_MAP[tabId].kind === 'medical') { nonpayFailed = false; hiraFailed = {}; }
      state.tier = opts.tier || 'all';
      state.kind = opts.kind || 'all';
      state.medical = opts.medical || 'all';
      state.medType = 'all';
      state.dept = 'all';
      state.medDeptMore = false;
      state.price = 'all';
      state.priceTheme = 'all';
      state.foodKind = 'all';
      state.foodReview = 'all';
      state.foodSort = 'sum';
      state.playSort = 'base';
      state.playSub = 'all';
      state.tourSort = 'base';
      state.vetSort = 'base';
      state.studioSort = 'base';
      state.parkingKind = 'all';
      state.parkingFee = 'all';
      state.parkType = 'all';
      state.libraryKind = 'all';
      state.tourKind = 'all';
      state.tourSub = 'all';
      state.tourInfant = 'all';
      state.festStatus = 'all';
      state.festMonth = 'all';
      state.festKind = 'all';
      state.martFilter = 'all';
      state.martMode = 'mart';
      state.marketFilter = 'all';
      state.vetKind = 'all';
      state.vetSub = 'all';
      state.studioKind = 'all';
      state.query = '';
      if (searchInput) searchInput.value = '';

      /* 탭 타일 숫자(관광지·반려동물·요금비교)를 지금 데이터 기준으로 맞춘다. */
      fillHeader();

      tabBtns.forEach(function (tab) {
        var active = tab.getAttribute('data-tab') === tabId;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.tabIndex = active ? 0 : -1;
      });

      if (panel) panel.setAttribute('aria-labelledby', 'tab-' + tabId);

      var tabDef = TAB_MAP[tabId];
      var ph = '';
      var label = '';
      var extraTab = !!(data && data.tabs && data.tabs[tabDef.kind]);
      if (data) {
        if (tabDef.kind === 'play') { ph = data.tabs.play.placeholder; label = '놀이터·키즈카페'; }
        else if (tabDef.kind === 'food') { ph = (data.tabs.food && data.tabs.food.placeholder) || '맛집·카페 검색 (예: 카페, 브런치, 아기의자, 주차)'; label = '맛집·카페'; }
        else if (tabDef.kind === 'medical') { ph = '병원·약국·비급여 (예: 소아과, 대상포진)'; label = '소아과·병원·약국'; }
        else if (tabDef.kind === 'parking') { ph = (data.tabs.parking && data.tabs.parking.placeholder) || '주차장 검색 (예: 공영, 무료, 노외)'; label = '주차장'; }
        else if (tabDef.kind === 'park') { ph = (extraTab && data.tabs.park.placeholder) || EXTRA_PLACEHOLDERS.park; label = '공원'; }
        else if (tabDef.kind === 'library') { ph = (extraTab && data.tabs.library.placeholder) || EXTRA_PLACEHOLDERS.library; label = '도서관'; }
        else if (tabDef.kind === 'tour') { ph = (extraTab && data.tabs.tour.placeholder) || EXTRA_PLACEHOLDERS.tour; label = '관광지'; }
        else if (tabDef.kind === 'festival') { ph = (extraTab && data.tabs.festival.placeholder) || EXTRA_PLACEHOLDERS.festival; label = '축제·공연'; }
        else if (tabDef.kind === 'mart') { ph = (extraTab && data.tabs.mart.placeholder) || '마트 검색 (예: 이마트, 에브리데이, GS더프레시, 롯데슈퍼, 홈플러스, 코스트코)'; label = '복합몰·마트·시장'; }
        else if (tabDef.kind === 'vet') { ph = EXTRA_PLACEHOLDERS.vet; label = '반려동물'; }
        else if (tabDef.kind === 'studio') { ph = (extraTab && data.tabs.studio.placeholder) || '사진관 검색 (예: 여권, 증명사진, 셀프사진관, 가족사진, 아기사진)'; label = '사진관'; }
        else { ph = data.tabs.prices.placeholder; label = '입장료·이용요금 비교'; }
      }
      if (searchInput) {
        searchInput.placeholder = ph || '시설명·지역·키워드로 검색';
        searchInput.setAttribute('aria-label', (label || '') + ' 검색');
      }

      var needsExtra = !!(data && EXTRA_KINDS[tabDef.kind] && !extraTab && meta);
      if (needsExtra) {
        if (chipsEl) chipsEl.innerHTML = '';
        if (countEl) countEl.textContent = '';
        if (resultArea) resultArea.innerHTML = '<div class="loading-state" role="status">⏳ ' + esc(label || '') + ' 데이터를 불러오는 중…</div>';
        var reqRegion = meta.id;
        var reqTab = tabId;
        loadExtraScript(reqRegion, function (ok) {
          if (state.tab !== reqTab || !meta || meta.id !== reqRegion) return;
          if (!ok) {
            if (resultArea) resultArea.innerHTML = emptyStateHtml('추가 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
            return;
          }
          fillHeader();
          renderDistrictChips();
          renderChips();
          renderResults();
        });
      } else if (data && tabDef.kind === 'mart' && !extraTab && meta) {
        if (chipsEl) chipsEl.innerHTML = '';
        if (countEl) countEl.textContent = '';
        if (martModeEl) martModeEl.hidden = true;
        if (resultArea) resultArea.innerHTML = '<div class="loading-state" role="status">⏳ ' + esc(label || '') + ' 데이터를 불러오는 중…</div>';
        var martRegion = meta.id;
        var martTab = tabId;
        /* 대형마트(marts_all.js)와 전통시장(traditional_markets.js)을 함께 불러온 뒤 한 번에 그린다. */
        var martLoaded = { marts: false, markets: false }, martPending = 2;
        var martDone = function () {
          martPending--;
          if (martPending > 0) return;
          if (state.tab !== martTab || !meta || meta.id !== martRegion) return;
          if (!martLoaded.marts || !attachMartData(martRegion)) {
            if (resultArea) resultArea.innerHTML = emptyStateHtml('대형마트 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
            return;
          }
          if (martLoaded.markets) attachMarketData(martRegion);
          fillHeader();
          renderDistrictChips();
          renderChips();
          renderResults();
        };
        loadMartsScript(martRegion, function (ok) { martLoaded.marts = ok; martDone(); });
        loadMarketsScript(function (ok) { martLoaded.markets = ok; martDone(); });
      } else if (data && tabDef.kind === 'studio' && !extraTab && meta) {
        if (chipsEl) chipsEl.innerHTML = '';
        if (countEl) countEl.textContent = '';
        if (resultArea) resultArea.innerHTML = '<div class="loading-state" role="status">⏳ ' + esc(label || '') + ' 데이터를 불러오는 중…</div>';
        var studioRegion = meta.id;
        var studioTab = tabId;
        loadStudiosScript(studioRegion, function (ok) {
          if (state.tab !== studioTab || !meta || meta.id !== studioRegion) return;
          if (!ok || !attachStudioData(studioRegion)) {
            if (resultArea) resultArea.innerHTML = emptyStateHtml('사진관 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
            return;
          }
          fillHeader();
          renderDistrictChips();
          renderChips();
          renderResults();
        });
      } else if (data && tabDef.kind === 'prices' && meta) {
        /* 요금비교는 관광지·축제(extra)의 실제 요금도 모아 오므로
           아직 안 불러온 파일이 있으면 바로 그리고 나서 불러온 뒤 다시 그린다. */
        renderDistrictChips();
        renderChips();
        renderResults();
        ensurePricesSources();
      } else if (data && tabDef.kind === 'food' && meta && !foodDataReady()) {
        /* 🍽️ 맛집·카페는 <region>_food.js · <region>_cafe.js 로 나누어 두고 이 탭을 처음 열 때 불러온다. */
        if (chipsEl) chipsEl.innerHTML = '';
        if (countEl) countEl.textContent = '';
        if (resultArea) resultArea.innerHTML = '<div class="loading-state" role="status">⏳ ' + esc(label || '') + ' 데이터를 불러오는 중…</div>';
        startFoodLoad();
      } else {
        renderDistrictChips();
        renderChips();
        renderResults();
        /* 시장 데이터를 못 불러온 채(예: 첫 로딩 실패) 들어온 경우 탭을 열 때 한 번 더 시도한다. */
        if (data && tabDef.kind === 'mart' && !(data.tabs && data.tabs.market) && meta) {
          var mkRegion = meta.id;
          loadMarketsScript(function (ok) {
            if (!ok || !data || state.tab !== 'mart' || !meta || meta.id !== mkRegion) return;
            if (attachMarketData(mkRegion)) { fillHeader(); renderDistrictChips(); renderChips(); renderResults(); }
          });
        }
        /* 병원·약국 탭을 처음 열 때만 전국 병·의원(clinics) 파일을 불러온다. */
        if (data && tabDef.kind === 'medical' && !data._clinicsLoaded) {
          if (data._clinicsFailed) data._clinicsFailed = false;
          startClinicsLoad();
        }
      }

      if (!opts.silent && hashEnabled && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#' + tabId);
      }
      /* 탭마다 검색창 유무가 다를 수 있어 헤더 🔍 버튼 표시를 다시 계산한다. */
      if (refreshSearchJump) refreshSearchJump();
    }

    /* ----- 필터 칩 ----- */
    function chipGroupHtml(groupLabel, filters, groupKey, current, counts, splitAfter) {
      var buttons = filters.map(function (f) {
        var active = f.id === current;
        var n = counts && counts[f.id] != null ? counts[f.id] : null;
        var countHtml = n != null ? '<span class="chip-count">' + esc(Number(n).toLocaleString('ko-KR')) + '</span>' : '';
        return '<button type="button" class="chip' + (active ? ' is-active' : '') + (f.trust ? ' is-trust' : '') + (f.more ? ' chip-more' : '') +
          '" data-filter-group="' + esc(groupKey) + '" data-filter="' + esc(f.id) +
          '" ' + (f.more ? ('aria-expanded="' + (f.expanded ? 'true' : 'false') + '"') : ('aria-pressed="' + (active ? 'true' : 'false') + '"')) +
          '>' + esc(f.label) + countHtml + '</button>';
      });
      var inner;
      if (splitAfter > 0 && splitAfter < buttons.length) {
        /* 지정한 칸 수 뒤에서 줄을 나눈다(예: 병원·약국 첫 줄 3칸 고정). */
        inner = '<div class="chip-rows" role="group" aria-label="' + esc(groupLabel) + ' 필터">' +
          '<div class="chip-row" data-chip-group="' + esc(groupKey) + '">' + buttons.slice(0, splitAfter).join('') + '</div>' +
          '<div class="chip-row" data-chip-group="' + esc(groupKey) + '">' + buttons.slice(splitAfter).join('') + '</div>' +
          '</div>';
      } else {
        inner = '<div class="chip-row" role="group" aria-label="' + esc(groupLabel) + ' 필터" data-chip-group="' + esc(groupKey) + '">' +
          buttons.join('') + '</div>';
      }
      return '<div class="chip-group" data-chip-group="' + esc(groupKey) + '">' +
        '<span class="chip-group-label">' + esc(groupLabel) + '</span>' + inner + '</div>';
    }

    /* 필터 칩 옵션별 현재 개수 계산:
       선택한 시·군·구와 검색어 기준으로, 다른 필터 그룹의 현재 선택은 반영하고(교차 필터)
       자기 그룹의 선택은 반영하지 않는다. */
    function countChipOptions(baseItems, options, matchOption, matchOther) {
      var counts = {};
      options.forEach(function (o) { counts[o.id] = 0; });
      for (var i = 0; i < baseItems.length; i++) {
        var it = baseItems[i];
        if (matchOther && !matchOther(it)) continue;
        for (var j = 0; j < options.length; j++) {
          if (matchOption(options[j].id, it)) counts[options[j].id]++;
        }
      }
      return counts;
    }
    function districtQueryItems(tabKey, hayFn) {
      var q = normalize(state.query);
      var src = (data && data.tabs && data.tabs[tabKey] && data.tabs[tabKey].items) || [];
      var out = [];
      for (var i = 0; i < src.length; i++) {
        if (!districtMatch(src[i])) continue;
        if (q && !matchHay(hayFn(src[i]), q)) continue;
        out.push(src[i]);
      }
      return out;
    }

    /* 진료과 필터는 '진료과' 칩 그룹(renderChips)으로 보여 준다 — 예전 '전체 진료과 ▾' 드롭다운은 2026-12-31 gd1에서 칩으로 대체. */

    /* 🏬 복합몰·마트·시장 상단 2분류 토글 (🏬 복합몰·마트 / 🏮 시장·5일장)
       · 복합몰·마트 탭에서 시장 데이터까지 불러왔을 때만 보인다(다른 탭에서는 숨김).
       · 숫자는 이 지역의 복합몰·마트 수와 시장 수를 따로 표시한다. */
    function updateMartModeToggle() {
      if (!martModeEl) return;
      var tabDef = TAB_MAP[state.tab];
      var isMartTab = !!(data && tabDef && tabDef.kind === 'mart' && data.tabs && data.tabs.mart);
      var hasMarket = !!(data && data.tabs && data.tabs.market);
      if (!isMartTab || !hasMarket) state.martMode = 'mart';
      martModeEl.hidden = !(isMartTab && hasMarket);
      if (martModeEl.hidden) return;
      var mCount = (data.tabs.mart.items || []).length;
      var kCount = (data.tabs.market.items || []).length;
      var c1 = martModeEl.querySelector('[data-mart-mode-count="mart"]');
      var c2 = martModeEl.querySelector('[data-mart-mode-count="market"]');
      if (c1) c1.textContent = fmtCount(mCount);
      if (c2) c2.textContent = fmtCount(kCount);
      var btns = martModeEl.querySelectorAll('[data-mart-mode]');
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        var on = b.getAttribute('data-mart-mode') === state.martMode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      }
      if (searchInput) {
        var inMarket = state.martMode === 'market';
        searchInput.placeholder = inMarket
          ? (data.tabs.market.placeholder || '시장 검색 (예: 남대문, 수산물, 서산)')
          : (data.tabs.mart.placeholder || '마트 검색 (예: 이마트, 에브리데이, GS더프레시, 롯데슈퍼, 홈플러스, 코스트코)');
        searchInput.setAttribute('aria-label', (inMarket ? '시장·5일장' : '복합몰·마트') + ' 검색');
      }
    }

    /* 이 지역 바로가기 공통 쿼리 — 시·도를 고르고 시·군·구까지 보고 있으면 함께 넘긴다 */
    function regionShortcutQuery() {
      var qs = '?sido=' + encodeURIComponent(meta.id);
      if (state.district && state.district !== 'all') qs += '&sigungu=' + encodeURIComponent(state.district);
      return qs;
    }

    /* 🛒 다이소 바로가기 — 이 지역(시·군·구 포함)의 다이소 매장·영업 중으로 연결 (../daiso/?sido=<지역id>&sigungu=<시군구>) */
    function updateDaisoLink() {
      var link = document.getElementById('martDaisoLink');
      if (!link || !meta) return;
      link.setAttribute('href', '../daiso/' + regionShortcutQuery());
    }

    /* 📅 휴무일 달력 바로가기 — 이 지역(시·군·구 포함)의 대형마트 휴무일 달력으로 연결 (../mart/?sido=<지역id>&sigungu=<시군구>) */
    function updateMartCalLink() {
      var link = document.getElementById('martCalLink');
      if (link && meta) link.setAttribute('href', '../mart/' + regionShortcutQuery());
      updateMartDealsLink();
    }

    /* 🏷️ 마트 할인·전단 바로가기 — ../mart/?sido=<지역id>&sigungu=<시군구>#martDeals
       · 건수는 복합몰·마트 탭을 열 때만 events_today.js(매일 12:00·18:00 자동 갱신)를 지연 로드해 표시한다(다른 탭 초기 로드 부담 0).
       · /mart/ 와 같은 기준: cat:'mart' 중 편의점(CU·GS25·세븐일레븐·이마트24)을 뺀 대형마트 브랜드, endDate >= 오늘(KST). */
    var eventsTodayLoading = false;
    var eventsTodayFailed = false;
    var martConvBrandRe = /^(CU|GS25|세븐일레븐|이마트24|emart24|미니스톱|스토리웨이|바이더웨이)$/i;
    var martConvIdRe = /(^|[-_])(cu|gs25|seven|emart24)([-_]|$)/i;
    function isMartDealEvent(it) {
      if (!it || it.cat !== 'mart') return false;
      var brand = String(it.brand || '').replace(/\s+/g, ' ').trim();
      var id = String(it.id || '');
      if (!brand) return false;
      if (martConvBrandRe.test(brand) || /편의점/.test(brand) || /이마트24|emart24/i.test(brand)) return false;
      if (martConvIdRe.test(id)) return false;
      return /트레이더스|이마트|홈플러스|롯데마트|롯데슈퍼|코스트코|노브랜드|메가마트|하나로마트|농협하나로|GS더프레시|킴스클럽/.test(brand);
    }
    function kstTodayYmd() {
      var d = new Date(Date.now() + 9 * 3600 * 1000);
      var m = d.getUTCMonth() + 1, dd = d.getUTCDate();
      return d.getUTCFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
    }
    function applyMartDealsCount() {
      var cnt = document.getElementById('martDealsCnt');
      if (!cnt) return;
      var ev = window.EVENTS_TODAY;
      if (!ev || !ev.items) return;
      var t = kstTodayYmd(), n = 0;
      for (var i = 0; i < ev.items.length; i++) {
        var it = ev.items[i];
        if (!isMartDealEvent(it)) continue;
        if (!it.endDate || it.endDate < t) continue;
        n++;
      }
      cnt.textContent = n ? (n + '건') : '';
      cnt.hidden = !n;
    }
    function updateMartDealsLink() {
      var link = document.getElementById('martDealsLink');
      if (!link || !meta) return;
      link.setAttribute('href', '../mart/' + regionShortcutQuery() + '#martDeals');
      if (window.EVENTS_TODAY) { applyMartDealsCount(); return; }
      var tabDef = TAB_MAP[state.tab];
      if (!data || !tabDef || tabDef.kind !== 'mart') return; /* 복합몰·마트 탭을 열 때만 지연 로드 */
      if (eventsTodayLoading || eventsTodayFailed) return;
      eventsTodayLoading = true;
      var s = document.createElement('script');
      s.src = '../assets/data/events_today.js?v=20261230md1';
      s.async = true;
      s.onload = function () { eventsTodayLoading = false; applyMartDealsCount(); };
      s.onerror = function () { eventsTodayLoading = false; eventsTodayFailed = true; };
      document.body.appendChild(s);
    }

    function renderChips() {
      if (!chipsEl || !data) return;
      var tabDef = TAB_MAP[state.tab];
      updateMartModeToggle();
      updateMartDealsLink();
      var npPlan = tabDef.kind === 'medical' ? nonpayPlan() : null;
      var html = '';

      if (tabDef.kind === 'play') {
        var playBase = districtQueryItems('play', playHay);
        var activeTier = tabDef.tier || state.tier;
        /* 📂 놀이터·키즈카페 2단 '세부' 칩(2027-01-01 play1) — PLAY_SUB_CFG에 정의된 '종류' 칩(공공 놀이터·실내 키즈카페·체험형 놀이공간)을 골랐을 때만
           바로 아래에 코랄 '세부' 행을 펼친다(관광지 TOUR_SUB_CFG와 같은 패턴). 다른 종류 칩으로 바꾸거나 전체/초기화하면 세부 선택은 all로 돌아가고 행도 숨는다.
           이 지역·검색어·가격 조건에서 실제 갈래(전체 제외)가 2개 이상 있을 때만 행을 보여 주고, 0곳인 세부 칩은 숨기며(고른 칩은 남김) 고른 칩이 0곳이 되면 전체로 되돌린다. */
        var playSubFilters = playSubFiltersFor(state.kind);
        var playSubOpen = false;
        var playSubCounts = null;
        if (playSubFilters) {
          var playSubBase = playBase.filter(function (it) {
            return it.kind === state.kind && (activeTier === 'all' || it.tier === activeTier);
          });
          playSubCounts = countChipOptions(playSubBase, playSubFilters, function (id, it) {
            return playSubMatch(state.kind, id, it);
          });
          var playSubBranches = 0;
          for (var playSubI = 1; playSubI < playSubFilters.length; playSubI++) {
            if (playSubCounts[playSubFilters[playSubI].id] > 0) playSubBranches++;
          }
          var playSubPicked = state.playSub !== 'all' && playSubCounts[state.playSub] > 0;
          if (playSubBranches >= 2 || playSubPicked) {
            playSubOpen = true;
            if (state.playSub !== 'all' && !(playSubCounts[state.playSub] > 0)) state.playSub = 'all';
          } else {
            state.playSub = 'all';
          }
        } else {
          state.playSub = 'all';
        }
        if (!tabDef.tier) {
          var tierFilters = [{ id: 'all', label: '전체' }].concat(TIER_LIST.map(function (t) {
            return { id: t.id, label: t.label };
          }));
          var tierCounts = countChipOptions(playBase, tierFilters,
            function (id, it) { return id === 'all' || it.tier === id; },
            function (it) { return (state.kind === 'all' || it.kind === state.kind) && playSubMatch(state.kind, state.playSub, it); });
          html += chipGroupHtml('가격', tierFilters, 'tier', state.tier, tierCounts);
        }
        var kindFilters = [{ id: 'all', label: '전체' }].concat(KIND_LIST.map(function (k) {
          return { id: k, label: k };
        }));
        var kindCounts = countChipOptions(playBase, kindFilters,
          function (id, it) { return id === 'all' || it.kind === id; },
          function (it) { return activeTier === 'all' || it.tier === activeTier; });
        html += chipGroupHtml('종류', kindFilters, 'kind', state.kind, kindCounts);
        if (playSubOpen) {
          var playSubVisible = playSubFilters.filter(function (f) {
            return f.id === 'all' || f.id === state.playSub || playSubCounts[f.id] > 0;
          });
          html += chipGroupHtml('세부', playSubVisible, 'playSub', state.playSub, playSubCounts);
        }
        /* ↕️ 정렬 칩 1줄(2027-01-01 rs1): 기본순(기본) · 합산순 · 블로그순 · 방문자순 — 맛집·카페 정렬 칩과 같은 알약 스타일.
           가격·종류·검색어·시·군·구 어느 조합에서도 바로 눌러 정렬하고, 고른 정렬은 필터를 바꿔도 유지된다. */
        html += reviewSortChipsHtml('playSort', state.playSort);
      } else if (tabDef.kind === 'food') {
        if (!foodDataReady()) {
          chipsEl.innerHTML = '';
          chipsEl.classList.remove('is-vet-grid');
          return;
        }
        var foodTab = data.tabs.food || {};
        var foodBase = districtQueryItems('food', foodHay);
        var foodKindFilters = (foodTab.filters && foodTab.filters.kind) || [
          { id: 'all', label: '전체' }, { id: 'restaurant', label: '🍽️ 맛집' }, { id: 'cafe', label: '☕ 카페' }
        ];
        var foodReviewFilters = ((foodTab.filters && (foodTab.filters.review || foodTab.filters.blog)) || [
          { id: 'all', label: '전체 (Blog+영수증) 1,000↑' }, { id: 'total2000', label: 'Blog+영수증 2,000↑' }, { id: 'blog3000', label: 'Blog 리뷰 3,000↑' }
        ]).map(function (f) {
          if (!FOOD_REVIEW_SHORT_LABELS[f.id]) return f;
          return { id: f.id, label: FOOD_REVIEW_SHORT_LABELS[f.id], trust: f.id === FOOD_REVIEW_TRUST_ID };
        });
        var foodKindCounts = countChipOptions(foodBase, foodKindFilters,
          function (id, it) { return id === 'all' || it.kind === id; },
          function (it) { return foodReviewMatch(state.foodReview, it); });
        var foodReviewCounts = countChipOptions(foodBase, foodReviewFilters, foodReviewMatch,
          function (it) { return state.foodKind === 'all' || it.kind === state.foodKind; });
        html += chipGroupHtml('종류', foodKindFilters, 'foodKind', state.foodKind, foodKindCounts);
        /* 첫 줄: 합산 1,000↑ · 합산 2,000↑ / 둘째 줄: ⭐ 블로그 단독 3,000↑ (따로 한 줄) */
        html += chipGroupHtml('후기', foodReviewFilters, 'foodReview', state.foodReview, foodReviewCounts, 2);
        /* ↕️ 정렬 칩 1줄(fs1): 합산순(기본) · 블로그순 · 방문자순 — /nonpay/ 1줄 정렬 버튼과 같은 알약 스타일.
           종류·후기 필터·검색어·시·군·구 어느 조합에서도 바로 눌러 정렬하고, 고른 정렬은 필터를 바꿔도 유지된다. */
        html += '<div class="chip-group food-sort-group" data-chip-group="foodSort">' +
          '<span class="chip-group-label">정렬</span>' +
          '<div class="chip-row food-sort-row" role="group" aria-label="정렬" data-chip-group="foodSort">' +
          FOOD_SORT_LIST.map(function (s) {
            var sOn = state.foodSort === s.id;
            return '<button type="button" class="chip food-sort-chip' + (sOn ? ' is-active' : '') + '" data-filter-group="foodSort" data-filter="' + s.id +
              '" aria-pressed="' + (sOn ? 'true' : 'false') + '">' + esc(s.label) + '</button>';
          }).join('') + '</div></div>';
      } else if (tabDef.kind === 'medical') {
        if (!npPlan) {
          var now = nowSeoul();
          var medBase = districtQueryItems('medical', medHay);
          /* 3그룹(2027-01-01 med1): 운영(state.medical) · 유형(state.medType) · 진료과(state.dept).
             세 그룹은 서로 독립으로 교차하고(운영 × 유형 × 진료과), 자기 그룹의 선택은 자기 건수에 반영하지 않는다. */
          var medFilters = MED_FILTERS;
          var medCounts = countChipOptions(medBase, medFilters, function (id, it) {
            return medFilterMatch(id, it, now);
          }, function (it) {
            return medTypeMatch(state.medType, it) && medDeptMatch(state.dept, it);
          });
          html += chipGroupHtml('운영', medFilters, 'medical', state.medical, medCounts);
          var medTypeFilters = MED_TYPE_FILTERS;
          var medTypeCounts = countChipOptions(medBase, medTypeFilters, function (id, it) {
            return medTypeMatch(id, it);
          }, function (it) {
            return medFilterMatch(state.medical, it, now) && medDeptMatch(state.dept, it);
          });
          html += chipGroupHtml('유형', medTypeFilters, 'medType', state.medType, medTypeCounts);
          /* 진료과: 전체 · 소아과 · 내과 · 치과 · 정형외과 · 이비인후과 · 피부과 · 안과 · 한의원 · 산부인과
             + '더보기 ▾'를 누르면 나머지 4개 진료과(신경외과·재활·비뇨기과·외과·정신건강·가정의학과·기타 의원)를 펼친다. */
          var deptMoreOpen = !!state.medDeptMore || MED_DEPT_MORE.some(function (d) { return d.id === state.dept; });
          var deptFilters = MED_DEPT_CHIPS.concat(deptMoreOpen ? MED_DEPT_MORE : [])
            .concat([{ id: '__more', label: deptMoreOpen ? '접기 ▴' : '더보기 ▾', more: true, expanded: deptMoreOpen }]);
          html += chipGroupHtml('진료과', deptFilters, 'medDept', state.dept, null);
        }
      } else if (tabDef.kind === 'parking') {
        var parkingBase = districtQueryItems('parking', parkingHay);
        var pt = data.tabs.parking || {};
        var parkingKindFilters = (pt.filters || [{ id: 'all', label: '전체' }, { id: '공영', label: '공영주차장' }, { id: '민간', label: '민간주차장' }])
          .map(function (f) { return (f.id === '공영' || f.id === '민간') ? { id: f.id, label: f.id } : f; });
        var parkingFeeFilters = pt.feeFilters || [{ id: 'all', label: '전체' }, { id: '무료', label: '무료' }, { id: '유료', label: '유료' }];
        var parkingKindCounts = countChipOptions(parkingBase, parkingKindFilters,
          function (id, it) { return id === 'all' || it.kind === id; },
          function (it) { return state.parkingFee === 'all' || it.fee === state.parkingFee; });
        var parkingFeeCounts = countChipOptions(parkingBase, parkingFeeFilters,
          function (id, it) { return id === 'all' || it.fee === id; },
          function (it) { return state.parkingKind === 'all' || it.kind === state.parkingKind; });
        html += chipGroupHtml('구분', parkingKindFilters, 'parkingKind', state.parkingKind, parkingKindCounts);
        html += chipGroupHtml('요금', parkingFeeFilters, 'parkingFee', state.parkingFee, parkingFeeCounts);
      } else if (tabDef.kind === 'park') {
        var parkBase = districtQueryItems('park', parkHay);
        var parkFilters = (data.tabs.park && data.tabs.park.filters) || [{ id: 'all', label: '전체' }];
        html += chipGroupHtml('공원', parkFilters, 'parkType', state.parkType,
          countChipOptions(parkBase, parkFilters, function (id, it) { return id === 'all' || it.parkType === id; }));
      } else if (tabDef.kind === 'library') {
        var libBase = districtQueryItems('library', libraryHay);
        var libFilters = (data.tabs.library && data.tabs.library.filters) || [{ id: 'all', label: '전체' }];
        html += chipGroupHtml('유형', libFilters, 'libraryKind', state.libraryKind,
          countChipOptions(libBase, libFilters, function (id, it) { return id === 'all' || it.ltype === id; }));
      } else if (tabDef.kind === 'tour') {
        var tourBase = districtQueryItems('tour', tourHay).filter(function (it) { return !tourIsPetOnly(it); });
        var tourFilters = ((data.tabs.tour && data.tabs.tour.filters) || [{ id: 'all', label: '전체' }]).slice();
        tourFilters = tourFilters.concat(tourThemeFiltersFor(data.tabs.tour));
        var tourInfFilters = [{ id: 'all', label: '전체' }, { id: 'inf', label: '👶 영유아 편의' }];
        /* 📂 1단 칩별 2단 '세부' 칩(2027-01-01 spot1) — TOUR_SUB_CFG에 정의된 1단 칩을 골랐을 때만 바로 아래에 펼친다.
           다른 1단 칩으로 바꾸거나 전체/초기화하면 세부 선택은 all로 돌아가고 행도 숨는다.
           이 지역·검색어·영유아 조건에서 실제 갈래(전체 제외)가 2개 이상 있을 때만 행을 보여 주고,
           0곳인 세부 칩은 숨기며(고른 칩은 남김) 고른 칩이 0곳이 되면 전체로 되돌린다. */
        var tourSubFilters = tourSubFiltersFor(state.tourKind);
        var tourSubOpen = false;
        var tourSubCounts = null;
        if (tourSubFilters) {
          var tourSubBase = tourBase.filter(function (it) {
            return tourKindMatch(state.tourKind, it) && (state.tourInfant !== 'inf' || tourHasInfant(it));
          });
          tourSubCounts = countChipOptions(tourSubBase, tourSubFilters, function (id, it) {
            return tourSubMatch(state.tourKind, id, it);
          });
          var tourSubBranches = 0;
          for (var tourSubI = 1; tourSubI < tourSubFilters.length; tourSubI++) {
            if (tourSubCounts[tourSubFilters[tourSubI].id] > 0) tourSubBranches++;
          }
          var tourSubPicked = state.tourSub !== 'all' && tourSubCounts[state.tourSub] > 0;
          if (tourSubBranches >= 2 || tourSubPicked) {
            tourSubOpen = true;
            if (state.tourSub !== 'all' && !(tourSubCounts[state.tourSub] > 0)) state.tourSub = 'all';
          } else {
            state.tourSub = 'all';
          }
        } else {
          state.tourSub = 'all';
        }
        html += chipGroupHtml('구분', tourFilters, 'tourKind', state.tourKind,
          countChipOptions(tourBase, tourFilters, tourKindMatch,
            function (it) { return state.tourInfant !== 'inf' || tourHasInfant(it); }));
        if (tourSubOpen) {
          var tourSubVisible = tourSubFilters.filter(function (f) {
            return f.id === 'all' || f.id === state.tourSub || tourSubCounts[f.id] > 0;
          });
          html += chipGroupHtml('세부', tourSubVisible, 'tourSub', state.tourSub, tourSubCounts);
        }
        html += chipGroupHtml('영유아 편의', tourInfFilters, 'tourInfant', state.tourInfant,
          countChipOptions(tourBase, tourInfFilters, function (id, it) { return id === 'all' || tourHasInfant(it); },
            function (it) { return tourKindMatch(state.tourKind, it) && tourSubMatch(state.tourKind, state.tourSub, it); }));
        /* ↕️ 관광지 정렬 칩 1줄(rs1): 기본순(기본) · 합산순 · 블로그순 · 방문자순 */
        html += reviewSortChipsHtml('tourSort', state.tourSort);
      } else if (tabDef.kind === 'festival') {
        var festBase = districtQueryItems('festival', festivalHay);
        var ftoday = festivalToday();
        var festActive = festBase.filter(function (it) { return festivalStatus(it, ftoday) !== 'ended'; });
        /* 분류 칩: 전체 · 🎉 축제(TourAPI) · 👶 아동공연(KOPIS kidstate=Y) · 🎭 공연(KOPIS) */
        var festKindFilters = [
          { id: 'all', label: '전체' },
          { id: 'festival', label: '🎉 축제' },
          { id: 'kids', label: '👶 아동공연' },
          { id: 'perf', label: '🎭 공연' }
        ];
        var festKindCounts = countChipOptions(festActive, festKindFilters,
          function (id, it) { return id === 'all' || festivalKindOf(it) === id; },
          function (it) {
            if (state.festStatus !== 'all' && festivalStatus(it, ftoday) !== state.festStatus) return false;
            if (state.festMonth !== 'all' && festivalMonths(it, ftoday).indexOf(Number(state.festMonth)) === -1) return false;
            return true;
          });
        html += chipGroupHtml('분류', festKindFilters, 'festKind', state.festKind, festKindCounts);
        var festStatusFilters = [
          { id: 'all', label: '전체' },
          { id: 'ongoing', label: '🟢 진행 중' },
          { id: 'upcoming', label: '📅 예정' }
        ];
        var festStatusCounts = countChipOptions(festActive, festStatusFilters,
          function (id, it) { return id === 'all' || festivalStatus(it, ftoday) === id; },
          function (it) {
            if (state.festKind !== 'all' && festivalKindOf(it) !== state.festKind) return false;
            return state.festMonth === 'all' || festivalMonths(it, ftoday).indexOf(Number(state.festMonth)) !== -1;
          });
        html += chipGroupHtml('일정', festStatusFilters, 'festStatus', state.festStatus, festStatusCounts);
        var festMonthSeen = {};
        festActive.forEach(function (it) {
          if (state.festKind !== 'all' && festivalKindOf(it) !== state.festKind) return;
          festivalMonths(it, ftoday).forEach(function (m) { festMonthSeen[m] = true; });
        });
        var festMonthIds = Object.keys(festMonthSeen).map(Number).sort(function (a, b) {
          return festivalMonthOrder(a, ftoday) - festivalMonthOrder(b, ftoday);
        }).slice(0, 4);
        /* 이번 달부터 4개월초까지만 월 칩을 보여 360px에서 한 줄에 승긴다(장기 상설공연이 끝나는 4~5월 넘어 달은 자연스럽게 빠진다). */
        var festMonthFilters = [{ id: 'all', label: '전체' }].concat(festMonthIds.map(function (m) {
          return { id: String(m), label: m + '월' };
        }));
        var festMonthCounts = countChipOptions(festActive, festMonthFilters,
          function (id, it) { return id === 'all' || festivalMonths(it, ftoday).indexOf(Number(id)) !== -1; },
          function (it) {
            if (state.festKind !== 'all' && festivalKindOf(it) !== state.festKind) return false;
            return state.festStatus === 'all' || festivalStatus(it, ftoday) === state.festStatus;
          });
        html += chipGroupHtml('월', festMonthFilters, 'festMonth', state.festMonth, festMonthCounts);
      } else if (tabDef.kind === 'mart') {
        if (state.martMode === 'market' && data.tabs.market) {
          /* 🏮 시장·5일장: 전체 · 🟢 오늘 장날 · 📅 내일 장날 · 5일장 · 상설장 · 🅿️ 주차장
             이 지역·검색에서 0곳인 칩은 숨기고(고른 칩은 남김), 고른 칩이 0곳이면 전체로 되돌린다. */
          var mktBase = districtQueryItems('market', marketHay);
          var mktCal = marketDayCalc(nowSeoul());
          var mktCounts = countChipOptions(mktBase, MARKET_FILTERS, function (id, it) { return marketFilterMatch(id, it, mktCal); });
          if (state.marketFilter !== 'all' && !(mktCounts[state.marketFilter] > 0)) state.marketFilter = 'all';
          var mktVisible = MARKET_FILTERS.filter(function (f) {
            return f.id === 'all' || f.id === state.marketFilter || mktCounts[f.id] > 0;
          });
          html += chipGroupHtml('장날', mktVisible, 'marketFilter', state.marketFilter, mktCounts);
        } else {
          var martBase = districtQueryItems('mart', martHay);
          var martNow = nowSeoul();
          /* 모바일에서 브랜드 칩이 3~4줄 안에 들어가도록 긴 두 브랜드만 짧은 이름으로 표시한다(카드에는 정식 브랜드명). */
          var martFilters = MART_FILTERS.map(function (f) {
            if (f.id === '이마트 에브리데이') return { id: f.id, label: '에브리데이' };
            if (f.id === '홈플러스 익스프레스') return { id: f.id, label: '익스프레스' };
            return f;
          });
          var martCounts = countChipOptions(martBase, martFilters, function (id, it) {
            if (id === 'all') return true;
            if (id === 'MALL') return !!it.mall;
            if (id === 'open') return martIsOpenNow(it, martNow);
            return it.brandCode === id;
          });
          html += chipGroupHtml('브랜드·영업', martFilters, 'martFilter', state.martFilter, martCounts);
        }
      } else if (tabDef.kind === 'vet') {
        /* 🐾 반려동물 탭 — 분류 칩 7개를 2줄 그리드로 (splitAfter=4 → 윗줄 4칸 · 아랫줄 3칸):
           윗줄: 전체 · 🏥 동물병원 · ✂️ 애견미용 · 🛒 애견용품점 / 아랫줄: 🐶 애견카페 · 🐱 고양이카페 · 🏨 애견호텔
           동물병원 조건 칩(반려동물·24시·농장동물)은 🏥 동물병원 분류일 때만 보여 준다.
           다른 분류로 바꾸면 조건은 전체로 초기화해(아래 상태 확인 포함) 결과가 빠지지 않게 한다.
           분류 칩 숫자는 동물병원 조건과 무관하게 각 분류 전체 개수를 보여 준다(조건은 동물병원에만 적용). */
        if (state.vetKind !== 'vet' && state.vetSub !== 'all') state.vetSub = 'all';
        var petBase = petQueryItems();
        html += chipGroupHtml('분류', PET_CATEGORY_FILTERS, 'vetKind', state.vetKind,
          countChipOptions(petBase, PET_CATEGORY_FILTERS, petCategoryMatch), 4);
        if (state.vetKind === 'vet') {
          /* 데이터의 조건 id('가축')는 그대로 두고, 화면에 보이는 이름만 '농장동물'로 바꾼다. */
          var vetTabFilters = ((data.tabs.vet && data.tabs.vet.filters) || [{ id: 'all', label: '전체' }, { id: '반려동물', label: '반려동물' }, { id: '24시', label: '24시' }, { id: '가축', label: '농장동물' }]).map(function (f) {
            return { id: f.id, label: (f.id === '가축' || f.label === '가축') ? '농장동물' : f.label, trust: f.trust };
          });
          /* 🟢 영업 중 — 요일별 영업시간을 받아 둔 동물병원을 지금 시각 기준으로 거른다(24시는 항상 포함). */
          if (!vetTabFilters.some(function (f) { return f.id === 'open'; })) {
            vetTabFilters.splice(1, 0, { id: 'open', label: '🟢 영업 중' });
          }
          var vetNow = nowSeoul();
          var vetSubBase = petBase.filter(function (it) { return petCategoryMatch(state.vetKind, it); });
          html += chipGroupHtml('조건', vetTabFilters, 'vetSub', state.vetSub,
            countChipOptions(vetSubBase, vetTabFilters, function (id, it) { return petVetDetailMatch(id, it, vetNow); }));
        }
        /* ↕️ 반려동물 정렬 칩 1줄(rs1): 기본순(기본) · 합산순 · 블로그순 · 방문자순 — 동물병원·애견카페·미용·용품 등 모든 분류에 적용 */
        html += reviewSortChipsHtml('vetSort', state.vetSort);
      } else if (tabDef.kind === 'studio') {
        var studioBase = districtQueryItems('studio', studioHay);
        var studioFilters = (data.tabs.studio && data.tabs.studio.filters) || STUDIO_FILTERS_DEFAULT;
        html += chipGroupHtml('종류', studioFilters, 'studioKind', state.studioKind,
          countChipOptions(studioBase, studioFilters, function (id, it) {
            return id === 'all' || (it.sub || '사진관') === id;
          }));
        /* ↕️ 사진관 정렬 칩 1줄(rs1): 기본순(기본) · 합산순 · 블로그순 · 방문자순 */
        html += reviewSortChipsHtml('studioSort', state.studioSort);
      } else {
        var priceTab = data.tabs.prices || {};
        var priceQ = normalize(state.query);
        /* 기존 정리 요금 + 자동 연동 항목(놀이터·관광지·사진관·축제·공연)을 한 목록으로 보고
           지역·검색어로 먼저 추린 뒤, '구분(전체·무료·유료)'과 '테마'를 서로 교차 필터한다. */
        var priceBase = priceAllRows(priceTab).filter(function (it) {
          if (state.district !== 'all' && (it.district || '') !== state.district) return false;
          if (priceQ && !matchHay(priceHay(it, it.groupLabel), priceQ)) return false;
          return true;
        });
        var priceFilters = priceTab.filters || [{ id: 'all', label: '전체' }];
        var priceCounts = countChipOptions(priceBase, priceFilters,
          function (id, it) { return id === 'all' || it.group === id; },
          function (it) { return state.priceTheme === 'all' || it.theme === state.priceTheme; });
        html += chipGroupHtml('구분', priceFilters, 'price', state.price, priceCounts);
        /* 테마 칩: 지금 지역·검색·구분 선택에서 0곳인 테마는 숨기고, 선택 중인 테마는 0곳이어도 남겨 끌 수 있게 한다. */
        var themeCounts = countChipOptions(priceBase, PRICE_THEMES,
          function (id, it) { return id === 'all' || it.theme === id; },
          function (it) { return state.price === 'all' || it.group === state.price; });
        var themeFilters = PRICE_THEMES.filter(function (t) {
          return t.id === 'all' || t.id === state.priceTheme || themeCounts[t.id] > 0;
        });
        html += chipGroupHtml('테마', themeFilters, 'priceTheme', state.priceTheme, themeCounts);
      }

      if (tabDef.kind === 'medical' && npPlan) {
        /* 💉 비급여 검색 중에는 병원 조건 칩 대신 결과 상단 요약 배너만 보여 준다. */
        chipsEl.innerHTML = '';
      } else if (tabDef.kind === 'medical') {
        chipsEl.innerHTML = '<div class="chip-groups">' + html + '</div>' + nonpayCtaHtml();
      } else {
        chipsEl.innerHTML = '<div class="chip-groups">' + html + '</div>';
      }
      /* 🐾 반려동물 탭 2줄 분류 그리드가 화면 너비를 가득 채우도록(칩 그룹은 원래 내용 너비만큼만 차지한다) */
      chipsEl.classList.toggle('is-vet-grid', tabDef.kind === 'vet');
    }

    /* ----- 결과 렌더링 도우미 ----- */
    function emptyStateHtml(text) {
      return '<div class="empty-state">' +
        '<span aria-hidden="true">🔎</span>' +
        '<strong>조건에 맞는 결과가 없어요</strong>' +
        '<p>' + esc(text || '검색어나 필터를 바꿔 다시 찾아보세요.') + '</p>' +
        '<button type="button" class="btn btn-outline" id="resetFilter">검색·필터 초기화</button>' +
        '</div>';
    }

    /* ----- ✨ 카드 '더보기 ▾' 접기 도우미 (2026-12-25) -----
       접힌 카드에는 제목·배지, 핵심 요약 1~2줄, '더보기 ▾', ☆찜·가봤어요 줄, 지도 버튼만 남기고
       소개·운영시간·편의·후기·주차 같은 상세는 .card-more 안에 접어 둔다.
       넘겨줄 상세가 하나도 없으면 쓸데없는 '더보기' 버튼을 만들지 않는다. */
    var cardMoreSeq = 0;
    /* 접힌 카드 요약 줄 — [핵심 한 줄] → [보조 배지] → 📝 블로그 N · 🧾 방문자 M(후기 줄, 주소 바로 위) → 📍 주소.
       후기 줄은 맛집·카페 카드와 같은 .card-summary-main + .sum-review(굵은 숫자) 스타일이고
       .card-summary-review 로 한 줄 전체를 차지해 주소 바로 위에 오게 한다. */
    function cardSummaryHtml(mainHtml, addrText, extraHtml, reviewHtml) {
      var inner = '';
      if (mainHtml) inner += '<span class="card-summary-main">' + mainHtml + '</span>';
      if (extraHtml) inner += '<span class="card-summary-extra">' + extraHtml + '</span>';
      if (reviewHtml) inner += '<span class="card-summary-main card-summary-review">' + reviewHtml + '</span>';
      if (addrText) inner += '<span class="card-summary-addr">📍 ' + esc(addrText) +
        '<button type="button" class="addr-copy-btn" data-copy-addr="' + esc(addrText) + '" aria-label="주소 복사" title="주소 복사">📋</button></span>';
      if (!inner) return '';
      return '<p class="card-summary">' + inner + '</p>';
    }
    /* 접힌 카드 요약 줄에 쓰는 후기 한 줄 — '📝 블로그 N · 🧾 방문자 M' (숫자가 있을 때만, 맛집·카페 카드와 같은 표기) */
    function reviewSummaryHtml(item) {
      var bits = [];
      if (item.blogReviews != null) bits.push('📝 블로그 <b>' + fmtCount(item.blogReviews) + '</b>');
      if (item.visitorReviews != null) bits.push('🧾 방문자 <b>' + fmtCount(item.visitorReviews) + '</b>');
      return bits.length ? '<span class="sum-review">' + bits.join(' · ') + '</span>' : '';
    }
    /* ⭐ 별점(visitorScore = 네이버 플레이스 방문자 리뷰 별점) — '더보기 ▾' 안 한 줄.
       맛집·카페 카드와 같은 표기('별점 ⭐ 4.5')로, 값이 없거나 0인 곳은 줄 자체를 넣지 않는다.
       2026-12-30: 관광지·공원·놀이터·반려동물·동물병원 카드에도 같은 별점을 넣었다(넣기 전에는 맛집·카페에만 있었음). */
    function visitorScoreFact(item) {
      var n = (item && item.visitorScore != null && isFinite(Number(item.visitorScore))) ? Number(item.visitorScore) : 0;
      return n > 0 ? ['별점', '⭐ ' + String(n)] : null;
    }
    function cardFoldHtml(summaryHtml, detailHtml) {
      if (!detailHtml) return summaryHtml || '';
      cardMoreSeq++;
      var id = 'card-more-' + cardMoreSeq;
      return (summaryHtml || '') +
        '<button type="button" class="card-more-btn" data-card-more aria-expanded="false" aria-controls="' + id + '">더보기 ▾</button>' +
        '<div class="card-more" id="' + id + '" hidden>' + detailHtml + '</div>';
    }

    /* 카드 안 '☆ 찜 / 가봤어요' 버튼 한 줄 — 지도 버튼 바로 위에 붙는다. */
    function cardSaveRow(tabId, item, categoryLabel, mapItem) {
      var regionId = (data && data.id) || (meta && meta.id) || document.body.getAttribute('data-region') || 'seoul';
      var mi = mapItem || item;
      var c = {
        key: savedPlaceKey(regionId, tabId, item),
        regionId: regionId,
        regionName: (meta && meta.name) || '',
        district: item.district || '',
        tab: tabId,
        tabLabel: SAVED_TAB_LABELS[tabId] || tabId,
        name: item.name || '',
        categoryLabel: categoryLabel == null ? '' : String(categoryLabel),
        address: item.address || '',
        naver: naverMapUrl(mi),
        kakao: kakaoMapUrl(mi)
      };
      return savedCardRowHtml(c, cardNearbyBtnHtml(mi));
    }

    function itemCardHtml(item, opts) {
      opts = opts || {};
      var isPlay = !!item.tier;
      /* 공공 놀이터(무료·공공데이터)는 반복 안내 문구를 덜어낸 초슬림 카드로 그린다.
         유료·실내 키즈카페 등 다른 놀이터 카드는 기존 구성을 그대로 둔다. */
      var isPublicPlay = isPublicPlayItem(item);
      var isKidsCafe = isPlay && item.kind === '실내 키즈카페';
      var pp = isPublicPlay ? publicPlayExtras(item) : null;
      var metaText = esc(item.district) + ' · ' + esc(isPlay ? (item.kind || item.type) : item.type) + nearBadgeHtml(item);

      var badges = '';
      if (isPlay) badges += tierBadgeHtml(item.tier);
      if (item.pediDent) {
        badges += '<span class="data-badge is-pedi-dent">🦷 소아치과 전문의 ' + esc(item.pediDent) + '명</span>';
      }
      if (item.real) {
        /* 공공 놀이터의 '🆓 무료' 배지 옆 '실제 공공데이터' 배지는 반복 문구라 뺀다. */
        if (!isPublicPlay) {
          badges += item.naverPlace
            ? '<span class="data-badge is-real">네이버 플레이스 확인</span>'
            : (item.private
              ? '<span class="data-badge is-real">공식 홈페이지 확인</span>'
              : '<span class="data-badge is-real">실제 공공데이터</span>');
        }
      } else {
        badges += '<span class="data-badge">시안 예시 데이터</span>';
      }
      if (pp && pp.area) badges += '<span class="play-area-badge">면적 ' + esc(pp.area) + '</span>';

      var statusHtml = '';
      if (opts.showStatus && (item.schedule || item.hoursUnknown)) statusHtml = hoursBoxHtml(item, opts.now);

      /* 병원·약국 카드(is-medical)는 꼭 필요한 정보만 남긴 슬림 구성:
         제목·배지, 현재 운영 상태 + 묶은 운영시간, 비급여 진료비(있을 때), 위치·문의, 주변 주차장, 지도 링크.
         반복 설명(card-desc), 가격 박스, 운영·대상·출처 행, 특징 필, 안내 박스, 해시태그는 넣지 않는다. */
      var isMedical = !isPlay;
      var facts = isMedical
        ? [
            item.address ? ['위치', item.address] : null,
            item.phone ? ['문의', item.phone] : null
          ].filter(Boolean)
        : (isPublicPlay
          ? [
              item.address ? ['위치', item.address] : null,
              (item.hours && !/^(상시 개방|운영시간 확인 필요)/.test(item.hours)) ? ['운영', item.hours] : null,
              (item.target && item.target !== '영유아~초등 저학년') ? ['대상', item.target] : null,
              item.phone ? ['문의', item.phone] : null
            ].filter(Boolean)
          : [
              item.address ? ['위치', item.address] : null,
              /* '운영시간 확인 필요 (시설 안내 확인)' 같은 빈 안내문은 펼친 카드에도 넣지 않는다(2026-12-30). */
              (item.hours && !/^(상시 개방|운영시간 확인 필요)/.test(String(item.hours).trim())) ? ['운영', item.hours] : null,
              (item.target && !(isKidsCafe && GENERIC_KIDS_CAFE_TARGETS[String(item.target).trim()])) ? ['대상', item.target] : null,
              item.phone ? ['문의', item.phone] : null
            ].filter(Boolean));

      var factsHtml = facts.map(function (pair) {
        var val = isPhoneLabel(pair[0]) ? phoneLinkifyHtml(pair[1]) : esc(pair[1]);
        return '<div class="info-row"><dt>' + esc(pair[0]) + '</dt><dd>' + val + '</dd></div>';
      }).join('');

      var features = (item.features || []).map(function (f) {
        return '<li>' + esc(f) + '</li>';
      }).join('');

      /* 실내 키즈카페: 뻔한 '놀이방' 필은 빼고 편의시설은 한 줄 글자로 압축 */
      var kcAmenityList = isKidsCafe ? kidsCafeAmenities(item.features) : [];
      var kcAmenityHtml = kcAmenityList.length
        ? '<p class="kids-cafe-amenities">' + esc(kcAmenityList.join(' · ')) + '</p>'
        : '';

      var tagList = isKidsCafe ? kidsCafeTags(item.tags) : (item.tags || []);
      var tags = tagList.map(function (t) {
        return '<span class="tag">#' + esc(t) + '</span>';
      }).join('');

      var photoHtml = item.image
        ? '<img class="card-photo" src="' + esc(item.image) + '" alt="' + esc(item.name) + ' 사진" loading="lazy">'
        : '';

      var headHtml =
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + metaText + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
            (isPlay && item.type && !(isPublicPlay && !publicPlaySubType(item.type))
              ? '<p class="info-sub' + (isKidsCafe ? ' is-kids-cafe-sub' : '') + '">' +
                  esc(isPublicPlay ? publicPlaySubType(item.type) : (isKidsCafe ? kidsCafeSubType(item.type) : item.type)) + '</p>' : '') +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>';

      var cardTabId = opts.tabId || (isPlay ? 'play-all' : 'medical');
      var saveRow = cardSaveRow(cardTabId, item,
        isPlay ? (item.kind || item.type || '') : String(item.type || '').split(' · ')[0]);
      var visCls = visitedClass(cardTabId, item);

      if (isMedical) {
        /* 접힌 카드: 지금 운영 상태 한 줄 + 위치. 펼치면 운영시간표·진료 정보(의사 수·야간진료 등)·비급여 진료비·후기·문의·주변 주차장. */
        var medSt = (opts.showStatus && (item.schedule || item.hoursUnknown)) ? getOpenStatus(item, opts.now || nowSeoul()) : null;
        var medMain = '';
        if (medSt) {
          medMain = '<span class="open-status ' + esc(medSt.cls) + '">' + esc(medSt.label) + '</span>' +
            (medSt.detail ? '<span class="card-summary-sub">' + esc(medSt.detail) + '</span>' : '');
        } else if (item.hours) {
          medMain = esc(item.hours);
        }
        var medSummary = cardSummaryHtml(medMain, item.address, '', reviewSummaryHtml(item));
        var medFeatures = medicalFeatureList(item);
        var medFeatureHtml = medFeatures.length
          ? '<ul class="feature-list" aria-label="진료 정보">' + medFeatures.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>'
          : '';
        var medDetail = photoHtml +
          (item.schedule ? statusHtml : '') +
          medFeatureHtml +
          npayBoxHtml(item) +
          (item.phone ? '<dl class="info-list">' + factRowsHtml([['문의', item.phone]]) + '</dl>' : '') +
          nearbyParkingHtml(item);
        return '<article class="info-card is-medical' + visCls + '">' +
          headHtml +
          cardFoldHtml(medSummary, medDetail) +
          saveRow +
          mapActionsHtml(item) +
          '</article>';
      }

      /* 🧹 공공 놀이터 초슬림 카드 — 제목·'🆓 무료' 배지, 위치 한 줄, '더보기 ▾', ☆ 찜·가봤어요·📍 가까운 순, 지도 버튼.
         물놀이형 놀이기구 배지는 접힌 상태에서도 요약 줄에 보이고, 나머지(운영·대상·문의·기타 시설·후기·주변 주차장)는 '더보기' 안에 접는다. */
      if (isPublicPlay) {
        var ppWater = false, ppRest = [];
        ((pp && pp.extras) || []).forEach(function (f) {
          if (/물놀이형\s*놀이기구/.test(f)) ppWater = true;
          else ppRest.push(f);
        });
        var ppWaterHtml = ppWater ? '<span class="play-water-badge">💧 물놀이형 놀이기구 포함</span>' : '';
        var ppSummary = cardSummaryHtml('', item.address, ppWaterHtml, reviewSummaryHtml(item));
        var ppFactsHtml = factRowsHtml([visitorScoreFact(item)].concat(
          facts.filter(function (pair) { return !(pair[0] === '위치' && item.address); })));
        var ppDetail = photoHtml +
          (ppFactsHtml ? '<dl class="info-list">' + ppFactsHtml + '</dl>' : '') +
          (ppRest.length ? '<p class="play-extras"><span class="play-extras-rest">' + esc(ppRest.join(' · ')) + '</span></p>' : '') +
          nearbyParkingHtml(item);
        return '<article class="info-card is-play is-public-play' + visCls + '">' +
          headHtml +
          cardFoldHtml(ppSummary, ppDetail) +
          saveRow +
          mapActionsHtml(item, true) +
          '</article>';
      }

      /* 유료 놀이터·실내 키즈카페 등 — 접힌 카드: 입장료 한 줄 + 위치. 펼치면 소개·운영시간·요금 메모·후기·편의·태그·주차. */
      var playSummary = cardSummaryHtml(item.price ? esc(item.price) : '', item.address, '', reviewSummaryHtml(item));
      var playFactsHtml = factRowsHtml([visitorScoreFact(item)].concat(
        facts.filter(function (pair) { return !(pair[0] === '위치' && item.address); })));
      var playDetail = photoHtml +
        '<p class="card-desc">' + esc(spaceDescription(item)) + '</p>' +
        statusHtml +
        npayBoxHtml(item) +
        '<p class="price-line">' + esc(item.price) +
          (item.priceNote ? '<small>' + esc(item.priceNote) + '</small>' : '') +
        '</p>' +
        (playFactsHtml ? '<dl class="info-list">' + playFactsHtml + '</dl>' : '') +
        (isKidsCafe ? kcAmenityHtml : (features ? '<ul class="feature-list">' + features + '</ul>' : '')) +
        ((item.note != null && item.note !== '' && !isSourceOnlyNote(sval(item.note))) ? '<p class="card-note">' + esc(sval(item.note)) + '</p>' : '') +
        (tags ? '<div class="tag-row">' + tags + '</div>' : '') +
        nearbyParkingHtml(item);
      return '<article class="info-card is-play' + (isKidsCafe ? ' is-kids-cafe' : '') + visCls + '">' +
        headHtml +
        cardFoldHtml(playSummary, playDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }

    /* ----- 놀이터·키즈카페 탭 (무료·유료 2단 분류) ----- */
    function renderPlay(tabDef, q) {
      var items = (data.tabs.play.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (tabDef.tier && item.tier !== tabDef.tier) return false;
        if (!tabDef.tier && state.tier !== 'all' && item.tier !== state.tier) return false;
        if (state.kind !== 'all' && item.kind !== state.kind) return false;
        if (!playSubMatch(state.kind, state.playSub, item)) return false;
        return matchHay(playHay(item), q);
      });
      /* ↕️ 리뷰 정렬(rs1): 기본순(기본, 기존 순서 그대로) · 합산순 · 블로그순 · 방문자순 */
      items = reviewSortItems(items, state.playSort);
      items = orderByNear(items);
      items = visitedLast(items, 'play-all');

      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');

      if (!items.length) {
        resultArea.innerHTML = emptyStateHtml(data.tabs.play.emptyText);
        return;
      }

      resultArea.innerHTML =
        listGridHtml(items, function (it) { return itemCardHtml(it, { tabId: 'play-all' }); }, '곳');
    }

    /* ----- 🍽️ 맛집·카페 탭 (블로그 리뷰 / 방문자 리뷰 분리 · 노키즈존 포함) ----- */
    /* 🍽️ 맛집·카페 '더보기' 안 알짜 정보 복원 (2026-12-26) —
       · 편의시설(conveniences) 중 '아이 동반 편의' 블록에 이미 나온 말(주차·단체석·예약·아기의자·반려동물·놀이방)과
         노키즈존 배지는 빼고, 나머지(무선 인터넷·남/녀 화장실 구분·포장·간편결제·배달·대기공간·발렛파킹·드라이브스루…)만
         '🏷 편의시설' 칩으로 보여 준다. */
    var FOOD_CONVENIENCE_SAME = {
      '주차': '주차', '단체 이용 가능': '단체석', '예약': '예약', '유아의자': '아기의자',
      '반려동물 동반': '반려동물', '유아시설 (놀이방)': '놀이방'
    };
    function foodExtraConveniences(item) {
      var shown = {};
      if (!item.noKidsZone) (item.amenities || []).forEach(function (a) { shown[a] = 1; });
      var out = [];
      (item.conveniences || []).forEach(function (c) {
        var t = String(c == null ? '' : c).trim();
        if (!t || t === '노키즈존') return;
        if (t === '유아의자' && (shown['아기의자'] || shown['유아의자'])) return;
        var same = FOOD_CONVENIENCE_SAME[t];
        if (same && shown[same]) return;
        if (out.indexOf(t) === -1) out.push(t);
      });
      return out;
    }
    function foodCardHtml(item) {
      var isCafe = item.kind === 'cafe';
      var kindLabel = isCafe ? '☕ 카페' : '🍽️ 맛집';
      var kindClass = isCafe ? 'food-badge is-cafe' : 'food-badge is-restaurant';
      var blog = item.blogReviews;
      var visitor = item.visitorReviews;
      var total = (blog || 0) + (visitor || 0);
      var reviewBadge = (blog != null && blog >= 3000)
        ? '<span class="data-badge is-blog3000">Blog 리뷰 3,000↑</span>'
        : ((total >= 2000) ? '<span class="data-badge is-blog1000">Blog+영수증 2,000↑</span>' : '');
      var noKidsBadge = item.noKidsZone ? '<span class="data-badge is-nokids">노키즈존</span>' : '';
      var badges = '<span class="' + kindClass + '">' + kindLabel + '</span>' + noKidsBadge + reviewBadge;

      var facts = [
        item.address ? ['위치', item.address] : null,
        item.hours ? ['운영', item.hours] : null,
        item.phone ? ['문의', item.phone] : null
      ].filter(Boolean);
      var factsHtml = facts.map(function (pair) {
        var val = isPhoneLabel(pair[0]) ? phoneLinkifyHtml(pair[1]) : esc(pair[1]);
        return '<div class="info-row"><dt>' + esc(pair[0]) + '</dt><dd>' + val + '</dd></div>';
      }).join('');

      var amenHtml = (item.amenities || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('');
      var tags = (item.tags || []).map(function (t) { return '<span class="tag">#' + esc(t) + '</span>'; }).join('');

      /* 네이버 지도 버튼이 이미 플레이스 상세 페이지로 직링크되면 중복 버튼은 숨긴다. */
      var placeLink = (item.placeUrl && item.placeUrl !== naverMapUrl(item))
        ? '<a class="btn btn-outline btn-map-place" href="' + esc(item.placeUrl) + '">네이버 플레이스 정보</a>'
        : '';

      var saveRow = cardSaveRow('food', item, item.type || (isCafe ? '카페' : '맛집'));

      /* 접힌 카드: 후기 숫자 한 줄 + 위치. 펼치면 후기 분리 표·총 후기·별점·운영·문의·아이 동반 편의·편의시설·태그·주차. */
      /* 블로그 리뷰 1,000↑인데 방문자(영수증) 리뷰가 블로그의 20% 미만인 곳:
         판단·평가 없이 네이버 공개 리뷰 숫자만 그대로 짚어 주는 중립 표기.
         (예: 블로그 3,627 · 방문자 637 → 17.6%) */
      var lowReceipt = blog != null && visitor != null && blog >= 1000 && visitor < blog * 0.20;
      var lowReceiptBadge = lowReceipt ? ' <span class="low-receipt-badge">ℹ️ 영수증 적음</span>' : '';
      var foodBits = [];
      if (blog != null) foodBits.push('📝 블로그 <b>' + fmtCount(blog) + '</b>');
      if (visitor != null) {
        var visitorBit = '🧾 방문자 <b>' + fmtCount(visitor) + '</b>' + lowReceiptBadge;
        foodBits.push(lowReceipt ? '<span class="sum-review-visitor">' + visitorBit + '</span>' : visitorBit);
      }
      var foodSummary = cardSummaryHtml('', item.address, '', foodBits.length ? '<span class="sum-review">' + foodBits.join(' · ') + '</span>' : '');
      var foodFactsHtml = facts.filter(function (pair) { return !(pair[0] === '위치' && item.address); }).map(function (pair) {
        var val = isPhoneLabel(pair[0]) ? phoneLinkifyHtml(pair[1]) : esc(pair[1]);
        return '<div class="info-row"><dt>' + esc(pair[0]) + '</dt><dd>' + val + '</dd></div>';
      }).join('');
      /* ⭐ 별점(visitorScore = 네이버 플레이스 방문자 리뷰 별점) — 값이 0이거나 비어 있으면 줄 자체를 넣지 않는다. */
      var foodScoreNum = (item.visitorScore != null && isFinite(Number(item.visitorScore)) && Number(item.visitorScore) > 0) ? Number(item.visitorScore) : null;
      var foodScoreRow = foodScoreNum != null
        ? '<div class="info-row"><dt>별점</dt><dd>⭐ ' + esc(String(foodScoreNum)) + '</dd></div>'
        : '';
      /* 🏷 편의시설 — '아이 동반 편의'와 겹치지 않는 나머지 편의시설만 */
      var foodConv = foodExtraConveniences(item);
      var foodConvHtml = foodConv.length
        ? '<div class="kids-amenities is-convenience"><span class="kids-amenities-label">🏷 편의시설</span><ul>' +
            foodConv.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>'
        : '';
      var foodDetail =
        '<div class="review-metrics" role="group" aria-label="블로그 리뷰와 방문자 리뷰 분리 표시">' +
          '<div class="review-box is-blog">' +
            '<span class="review-label">📝 블로그 리뷰</span>' +
            '<strong class="review-num">' + fmtCount(blog) + '</strong>' +
            '<small>네이버 블로그 후기</small>' +
          '</div>' +
          '<div class="review-box is-visitor">' +
            '<span class="review-label">🧾 방문자 리뷰</span>' +
            '<strong class="review-num">' + fmtCount(visitor) + '</strong>' +
            '<small>영수증·방문 인증</small>' +
          '</div>' +
        '</div>' +
        '<div class="review-total"><span>총 후기 <small>(블로그 + 영수증)</small></span><strong>' + fmtCount(total) + '</strong></div>' +
        (lowReceipt ? '<p class="low-receipt-note">네이버 공개 리뷰 수 기준 단순 표기 (블로그 1,000↑ 대비 방문자 20% 미만)</p>' : '') +
        ((foodScoreRow || foodFactsHtml) ? '<dl class="info-list">' + foodScoreRow + foodFactsHtml + '</dl>' : '') +
        (item.noKidsZone
          ? '<div class="kids-amenities is-nokids"><span class="kids-amenities-label">🚫 노키즈존</span><p>네이버 플레이스에 노키즈존으로 표시된 곳이에요. 아이 동반이 어려울 수 있으니 방문 전 확인하세요.</p></div>'
          : (amenHtml ? '<div class="kids-amenities"><span class="kids-amenities-label">👶 아이 동반 편의</span><ul>' + amenHtml + '</ul></div>' : '')) +
        foodConvHtml +
        (tags ? '<div class="tag-row">' + tags + '</div>' : '') +
        nearbyParkingHtml(item);

      return '<article class="info-card is-food' + visitedClass('food', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(item.type || '맛집·카페') + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        cardFoldHtml(foodSummary, foodDetail) +
        saveRow +
        mapActionsHtml(item) +
        (placeLink ? '<div class="card-actions card-actions-sub">' + placeLink + '</div>' : '') +
        '</article>';
    }

    function renderFood(tabDef, q) {
      var food = data.tabs.food || {};
      if (!foodDataReady()) {
        if (countEl) countEl.textContent = '';
        resultArea.innerHTML = data._foodFailed
          ? emptyStateHtml('맛집·카페 데이터를 불러오지 못했어요. 잠시 후 맛집·카페 탭을 다시 열어 주세요.')
          : '<div class="loading-state" role="status">⏳ 맛집·카페 데이터를 불러오는 중…</div>';
        return;
      }
      var items = (food.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (state.foodKind !== 'all' && item.kind !== state.foodKind) return false;
        if (!foodReviewMatch(state.foodReview, item)) return false;
        return matchHay(foodHay(item), q);
      });
      /* ↕️ 정렬: 합산순(기본, 기존과 동일) · 블로그순 · 방문자순 (fs1) */
      var foodSort = state.foodSort || 'sum';
      items.sort(function (a, b) {
        var ab = a.blogReviews || 0, av = a.visitorReviews || 0;
        var bb = b.blogReviews || 0, bv = b.visitorReviews || 0;
        if (foodSort === 'blog') {
          if (bb !== ab) return bb - ab;
          return bv - av;
        }
        if (foodSort === 'visitor') {
          if (bv !== av) return bv - av;
          return bb - ab;
        }
        var ta = ab + av;
        var tb = bb + bv;
        if (tb !== ta) return tb - ta;
        return bb - ab;
      });
      items = orderByNear(items);
      items = visitedLast(items, 'food');

      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');

      if (!items.length) {
        resultArea.innerHTML = emptyStateHtml(food.emptyText || '검색어나 필터를 바꿔 다시 찾아보세요. 필터를 전체로 바꾸면 더 많은 곳이 보여요.');
        return;
      }

      resultArea.innerHTML = listGridHtml(items, function (it) { return foodCardHtml(it); }, '곳');
    }

    /* ----- 카드 목록 60곳씩 '더 보기' (모든 카드 탭 공통) -----
       탭·지역·필터 칩·검색어·내 주변순/이 장소 기준이 바뀌면 표시 한도를 60곳으로 되돌리고,
       같은 조건에서 '더 보기'를 누르면 60곳씩 늘린다. */
    function listPageSignature() {
      var nearKey = nearbyActive() ? (geo.mode + '|' + geo.lat + '|' + geo.lng) : '';
      return [state.tab, (data && data.id) || '', state.district, state.query, state.tier, state.kind, state.playSub, state.medical, state.medType, state.dept,
        state.price, state.foodKind, state.foodReview, state.foodSort, state.playSort, state.tourSort, state.vetSort, state.studioSort, state.parkingKind, state.parkingFee, state.parkType, state.libraryKind,
        state.tourKind, state.tourSub, state.tourInfant, state.festStatus, state.festMonth, state.festKind, state.martFilter, state.martMode, state.marketFilter, state.vetKind, state.vetSub, state.studioKind, nearKey].join('|');
    }
    function listGridHtml(items, cardFn, unit) {
      var sig = listPageSignature();
      if (sig !== listPageSig) { listPageSig = sig; listLimit = LIST_PAGE_SIZE; }
      var u = unit || '곳';
      var totalCount = items.length;
      var shown = items.slice(0, listLimit);
      var moreHtml = '';
      if (totalCount > shown.length) {
        var remain = totalCount - shown.length;
        moreHtml = '<div class="load-more-wrap">' +
          '<p class="load-more-info">전체 ' + totalCount.toLocaleString('ko-KR') + u + ' 중 ' + shown.length.toLocaleString('ko-KR') + u + ' 표시 중</p>' +
          '<button type="button" class="btn btn-outline load-more-btn" data-list-more="1">더 보기 (' +
            Math.min(LIST_PAGE_SIZE, remain).toLocaleString('ko-KR') + u + ' 더 · 남은 ' + remain.toLocaleString('ko-KR') + u + ')</button>' +
          '</div>';
      } else if (totalCount > LIST_PAGE_SIZE) {
        moreHtml = '<p class="load-more-info load-more-end">전체 ' + totalCount.toLocaleString('ko-KR') + u + (u === '개' ? '를' : '을') + ' 모두 표시했어요.</p>';
      }
      return '<div class="card-grid">' +
        shown.map(cardFn).join('') +
        '</div>' + moreHtml;
    }

    /* ======================================================================
       💉 비급여 가격 검색 (병원·약국 탭 인라인 연동 · 2026-12-30 hi1 · 의원급 포함)
       ----------------------------------------------------------------------
       · 심평원 비급여 진료비용 공개(의원급 포함)를 쪼개 둔 데이터를 쓴다.
           assets/data/nonpay/hira_index.js        항목 25·시·도 17·통계 (≈6KB gz)
           assets/data/nonpay/hira_dict_<시도>.js  그 시·도 기관 사전 (지역 페이지는 자기 시·도 1개만)
           assets/data/nonpay/hira_<항목>.js       항목 가격 행
       · 평소에는 아무것도 불러오지 않는다. 병원·약국 탭 검색어가 비급여 항목
         키워드(대상포진·독감·MRI·도수치료·진단서 등)에 걸리거나 💉 비급여 칩을
         누를 때만 인덱스 → 항목 가격 행 → 이 지역 시·도 사전 순으로 지연 로드한다.
       · 검색어가 비급여 항목과 무관하면(소아과·약국·천안 등) 기존 병원·약국
         목록을 그대로 보여 준다.
       ====================================================================== */
    var HIRA_VER = '20270101hi1';
    /* 지역 id → hira_index.js 의 시·도 id (2026-12-30 부터 전남·광주를 나눠 17개 시·도) */
    var NONPAY_SIDO_BY_REGION = {
      seoul: 'seoul', busan: 'busan', daegu: 'daegu', incheon: 'incheon', daejeon: 'daejeon', ulsan: 'ulsan',
      sejong: 'sejong', gyeonggi: 'gyeonggi', gangwon: 'gangwon', chungbuk: 'chungbuk', chungnam: 'chungnam',
      jeonbuk: 'jeonbuk', jeonnam: 'jeonnam', gwangju: 'gwangju', gyeongbuk: 'gyeongbuk', gyeongnam: 'gyeongnam', jeju: 'jeju'
    };
    /* 인덱스를 불러오기 전에 '이 검색어는 비급여인가'를 빠르게 판단하는 seed.
       병원·약국 일반 검색어(소아과·약국·치과·한방·재활·천안 등)는 여기서 걸리지 않는다. */
    var NONPAY_SEED_WORDS = ['대상포진', '조스타', '스카이조스터', '싱그릭스', '예방접종', '독감(인플루엔자)', '독감', '인플루엔자',
      'a형간염', '하브릭스', '박타', '아박심', 'b형간염', '헤파뮨', '유박스비', '폐렴구균', '프리베나', '신플로릭스', '프로디악스',
      '박스뉴반스', 'hpv(가다실)', 'hpv', '사람유두종바이러스', '가다실', '서바릭스', 'mri', '뇌', '자기공명영상', '뇌혈관', '두통',
      '경추(목)', '경추', '목', '디스크', '요천추(허리)', '요천추', '허리', '무릎(슬관절)', '무릎', '슬관절', '어깨(견관절)', '어깨',
      '견관절', '회전근개', '초음파', '상복부', '복부', '간', '담낭', '췌장', '갑상선', '경부', '유방', '액와부', '도수치료', '체외충격파치료',
      '체외충격파', '충격파', '증식치료', '프롤로', '사지관절', '척추', '일반진단서', '진단서', '제증명', '영문진단서', '상해진단서',
      '3주', '채용신체검사서', '신체검사서', '채용', '진료기록사본', '진료기록', '임플란트', '크라운', '금니', '지르코니아', '추나요법', '추나'];
    /* 비급여 항목 설명(q)에 들어 있지만 병원·약국 일반 검색에도 흔한 말은 매칭에서 뺀다(치과 검색→임플란트 가로채기 방지). */
    var NONPAY_STOP_TOKENS = { '치과': 1, '한방': 1, '재활': 1, '물리치료': 1, '치료': 1, '근골격': 1, '주사': 1, '보철': 1, '백신': 1 };
    var NONPAY_GROUP_ICON = { '예방접종': '💉', '검사·영상': '🧠', '재활·통증': '💪', '제증명': '📄', '치과·한방': '🦷' };
    var NONPAY_CLS = ['np-cl-0', 'np-cl-1', 'np-cl-2', 'np-cl-3', 'np-cl-4', 'np-cl-5', 'np-cl-6', 'np-cl-7', 'np-cl-8', 'np-cl-9'];
    var nonpayFailed = false, nonpayLimit = 50, nonpayPageSig = '', nonpayCode = -1, nonpayCodeSig = '', nonpayIndexCache = null;
    /* 🗺️ 보기 방식: 'list' 목록 | 'map' 지도 (플래핀 가격 말풍선) · Leaflet 은 지도 보기를 누를 때만 지연 로드 */
    var nonpayView = 'list', npMapRoot = null, npMapCtl = null, npMapFailed = false;
    /* 💉 비급여 정렬(가격 낮은순·높은순·📍 가까운 순·이름순)과 이 검색 전용 내 위치.
       내 위치는 비급여 '📍 가까운 순'을 눌러 허용한 경우에만 브라우저 안에서 거리 계산에 쓰고 서버로 보내지 않는다. */
    var nonpaySort = 'lo', npGeo = null;
    var NONPAY_SORT_LABEL = { lo: '가격 낮은순', hi: '가격 높은순', near: '📍 가까운 순', name: '이름순' };
    var NONPAY_SORT_IDS = ['lo', 'hi', 'near', 'name'];
    function npHasCoord(h) { return !!(h && typeof h[4] === 'number' && typeof h[5] === 'number' && isFinite(h[4]) && isFinite(h[5]) && (h[4] !== 0 || h[5] !== 0)); }
    function npSortPos(n) { return (typeof n === 'number' && n > 0) ? n : Infinity; }
    function npCmpNum(a, b) { if (a === b) return 0; return a < b ? -1 : 1; }
    function npGroupDist(g) { return (npGeo && npHasCoord(g.h)) ? distanceMeters(npGeo.lat, npGeo.lng, g.h[5], g.h[4]) : null; }
    var hiraLoading = {}, hiraFailed = {}, hiraWaiters = {};

    function nonpayFmt(n) { return Number(n || 0).toLocaleString('ko-KR'); }
    function nonpayWon(n) { return nonpayFmt(n) + '원'; }
    function nonpayDate(d) { d = String(d || 0); return d.length === 8 ? d.slice(0, 4) + '.' + d.slice(4, 6) + '.' + d.slice(6, 8) : ''; }
    function nonpayTel(t) { return String(t || '').replace(/[^0-9+]/g, ''); }
    /* 가격 행 [sidoIdx, dictIdx, codeIdx, minPrc, (maxPrc), adtFrDd] */
    function npRowLo(r) { return r[3]; }
    function npRowHi(r) { return r.length === 6 ? r[4] : r[3]; }
    function npRowDate(r) { return r.length === 6 ? r[5] : r[4]; }

    /* ----- 분할 데이터 지연 로드 ----- */
    function hiraUrl(file) { return DATA_BASE + 'nonpay/' + file + '.js?v=' + HIRA_VER; }
    function hiraIdxReady() { return !!(window.HIRA_IDX && window.HIRA_IDX.items); }
    function hiraLoad(key, url, ready, cb) {
      if (ready()) { if (cb) cb(true); return; }
      if (hiraFailed[key]) { if (cb) cb(false); return; }
      if (hiraWaiters[key]) { if (cb) hiraWaiters[key].push(cb); return; }
      hiraWaiters[key] = cb ? [cb] : [];
      hiraLoading[key] = 1;
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      function finish(ok) {
        hiraLoading[key] = 0;
        var list = hiraWaiters[key] || [];
        delete hiraWaiters[key];
        if (!ok) hiraFailed[key] = 1;
        list.forEach(function (fn) { try { fn(!!ok); } catch (e) { /* noop */ } });
      }
      s.onload = function () { finish(!!ready()); };
      s.onerror = function () { finish(false); };
      document.head.appendChild(s);
    }
    function ensureHiraIndex(cb) {
      if (hiraIdxReady()) { if (cb) cb(true); return; }
      if (nonpayFailed) { if (cb) cb(false); return; }
      hiraLoad('i:index', hiraUrl('hira_index'), hiraIdxReady, function (ok) {
        if (!ok) nonpayFailed = true;
        if (cb) cb(!!ok);
      });
    }
    function ensureHiraDict(sidoId, cb) {
      hiraLoad('d:' + sidoId, hiraUrl('hira_dict_' + sidoId),
        function () { return !!(window.HIRA_DICT && window.HIRA_DICT[sidoId]); }, cb);
    }
    function ensureHiraItem(slug, cb) {
      hiraLoad('i:' + slug, hiraUrl('hira_' + slug),
        function () { return !!(window.HIRA_ITEMS && window.HIRA_ITEMS[slug]); }, cb);
    }

    /* 검색 토큰 t가 키워드 목록(words)의 한 토큰에 걸리는지:
       · 정확히 같거나, t가 키워드의 앞부분('대상' → '대상포진')이거나,
       · 키워드가 t의 앞부분('조스타박스' → '조스타')일 때 맞는다. */
    function nonpayTokenHit(words, t) {
      if (!t) return false;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (w === t) return true;
        if (t.length >= 2 && w.indexOf(t) === 0) return true;
        if (w.length >= 2 && t.indexOf(w) === 0) return true;
      }
      return false;
    }
    function nonpaySeedHit(toks) {
      for (var i = 0; i < toks.length; i++) {
        var t = toks[i];
        if (t.length < 2) continue;
        if (nonpayTokenHit(NONPAY_SEED_WORDS, t)) return true;
      }
      return false;
    }

    function nonpaySgguCandidates(dist, regionId) {
      var d = String(dist || '').trim();
      var compact = d.replace(/\s+/g, '');
      var noSi = compact.replace(/^(.+?)시([가-힣]+[구군])$/, '$1$2');
      var list = [d, compact, noSi];
      var pre = regionId === 'gwangju' ? '광주' : (regionId === 'busan' ? '부산' : (regionId === 'daegu' ? '대구' :
        (regionId === 'daejeon' ? '대전' : (regionId === 'ulsan' ? '울산' : (regionId === 'incheon' ? '인천' : '')))));
      if (pre) { list.push(pre + compact); list.push(pre + noSi); }
      var out = [];
      list.forEach(function (x) { if (x && out.indexOf(x) < 0) out.push(x); });
      return out;
    }

    /* HIRA_IDX → 이 지역(시·도) 기준 인덱스.
       · 시·군·구 이름('천안시 서북구')과 심평원 시·군·구('천안서북구')를
         공백·'시' 제거와 시·도 접두어로 맞춘다. */
    function nonpayIndex() {
      var IDX = window.HIRA_IDX;
      if (!IDX || !IDX.items) return null;
      var regionId = (meta && meta.id) || (data && data.id) || '';
      var districts = (data && data.districts) || [];
      var key = String(IDX.u || '') + '|' + regionId + '|' + districts.join(',');
      if (nonpayIndexCache && nonpayIndexCache.key === key) return nonpayIndexCache;
      var SIDO = IDX.s || [], SGGU = IDX.sg || [], CL = IDX.k || [], CODES = IDX.c || [], SGS = IDX.sgs || [];
      var sidoId = NONPAY_SIDO_BY_REGION[regionId] || '';
      var si = -1;
      for (var i = 0; i < SIDO.length; i++) if (SIDO[i].id === sidoId) { si = i; break; }

      var sgguToDistrict = {};
      if (si >= 0) {
        var sgInSido = [];
        for (var g = 0; g < SGGU.length; g++) {
          var v = SGS[g];
          var inSi = typeof v === 'number' ? v === si : (v || []).indexOf(si) >= 0;
          if (inSi) sgInSido.push(g);
        }
        districts.forEach(function (dist) {
          var cands = nonpaySgguCandidates(dist, regionId);
          var matched = [];
          sgInSido.forEach(function (gg) { if (cands.indexOf(SGGU[gg]) >= 0) matched.push(gg); });
          if (!matched.length) {
            var compact = String(dist || '').replace(/\s+/g, '');
            if (/시$/.test(compact)) {
              var stem = compact.replace(/시$/, '');
              if (stem.length >= 2) {
                sgInSido.forEach(function (gg) { if ((SGGU[gg] || '').indexOf(stem) === 0) matched.push(gg); });
              }
            }
          }
          matched.forEach(function (gg) { if (sgguToDistrict[gg] == null) sgguToDistrict[gg] = dist; });
        });
      }

      var items = (IDX.items || []).map(function (it, idx) {
        var raw = normalize(it.n + ' ' + (it.q || '')).split(/\s+/).filter(Boolean);
        var kw = [];
        raw.forEach(function (w) { if (!NONPAY_STOP_TOKENS[w] && kw.indexOf(w) < 0) kw.push(w); });
        return { idx: idx, id: it.id, n: it.n, g: it.g, c: it.c || [], kw: kw, meta: it };
      });
      var groups = [];
      items.forEach(function (it) {
        var g = null;
        for (var i = 0; i < groups.length; i++) if (groups[i].g === it.g) g = groups[i];
        if (!g) { g = { g: it.g, items: [] }; groups.push(g); }
        g.items.push(it);
      });
      nonpayIndexCache = { key: key, IDX: IDX, SIDO: SIDO, SGGU: SGGU, CL: CL, CODES: CODES, SGS: SGS,
        items: items, groups: groups, si: si, sidoId: sidoId, regionId: regionId,
        regionLabel: (meta && meta.name) || (si >= 0 ? SIDO[si].n : '') || '', sgguToDistrict: sgguToDistrict };
      return nonpayIndexCache;
    }

    function npDictOf(idx) { return (window.HIRA_DICT && window.HIRA_DICT[idx.sidoId]) || null; }
    function npRowsOf(idx, item) { return (window.HIRA_ITEMS && window.HIRA_ITEMS[item.id]) || null; }
    function npInstHay(idx, h) { return normalize(h[0] + ' ' + idx.SIDO[idx.si].n + ' ' + (idx.SGGU[h[2]] || '') + ' ' + (h[3] || '')); }
    function npHayMatch(hay, toks) {
      if (!toks || !toks.length) return true;
      for (var i = 0; i < toks.length; i++) if (hay.indexOf(toks[i]) < 0) return false;
      return true;
    }

    /* 지금 병원·약국 탭 검색어가 비급여 가격 검색인지 판정.
       null = 일반 병원·약국 검색 · {kind:'pending'} = 인덱스 로딩 대기 · {kind:'catalog'} ·
       {kind:'pills', items} = 항목 고르기 · {kind:'item', item, restToks} = 항목 결과 */
    function nonpayPlan() {
      if (!data || !meta) return null;
      var tabDef = TAB_MAP[state.tab];
      if (!tabDef || tabDef.kind !== 'medical') return null;
      var raw = String(state.query || '').trim();
      if (!raw) return null;
      var toks = normalize(raw).split(/\s+/).filter(Boolean);
      if (!toks.length) return null;
      var npWord = false, toks2 = [];
      toks.forEach(function (t) {
        if (t === '비급여' || t === '비급여진료비' || t === '비급여가격') npWord = true;
        else toks2.push(t);
      });
      if (!hiraIdxReady()) {
        if (nonpayFailed) return null;
        if (npWord || nonpaySeedHit(toks2)) return { kind: 'pending' };
        return null;
      }
      var idx = nonpayIndex();
      if (!idx || idx.si < 0) return null;
      if (!toks2.length) return npWord ? { kind: 'catalog' } : null;
      /* 한 글자 검색어만 있으면(예: '목'·'뇌') 일반 병원 검색으로 둔다. */
      var anyLong = false;
      toks2.forEach(function (t) { if (t.length >= 2) anyLong = true; });
      if (!anyLong) return npWord ? { kind: 'catalog' } : null;
      var full = [], partial = [];
      idx.items.forEach(function (it) {
        var hit = [], rest = [];
        toks2.forEach(function (t) { if (nonpayTokenHit(it.kw, t)) hit.push(t); else rest.push(t); });
        if (!hit.length) return;
        if (!rest.length) full.push(it); else partial.push({ it: it, rest: rest });
      });
      if (full.length === 1) return { kind: 'item', item: full[0], restToks: [] };
      if (full.length > 1) return { kind: 'pills', items: full };
      if (partial.length === 1) return { kind: 'item', item: partial[0].it, restToks: partial[0].rest };
      if (partial.length > 1) return { kind: 'pills', items: partial.map(function (p) { return p.it; }) };
      if (npWord) return { kind: 'catalog' };
      return null;
    }

    function npPlanItems(idx, plan) {
      if (plan.kind === 'item') return [plan.item];
      if (plan.kind === 'pills') return plan.items || [];
      if (plan.kind === 'catalog') return idx.items;
      return [];
    }

    /* 시·군·구 드롭다운 개수: 비급여 모드에서는 그 항목의 이 지역 시·도 신고 기관 수를 시·군·구별로 센다.
       (항목 가격 행과 시·도 사전이 아직 없으면 null → 기존 병원·약국 개수 그대로) */
    function nonpayDistrictCounts(plan) {
      var idx = nonpayIndex();
      if (!idx) return null;
      var dict = npDictOf(idx);
      if (!dict) return null;
      var items = npPlanItems(idx, plan);
      var counts = {}, total = 0, hseen = {};
      var restToks = plan.kind === 'item' ? (plan.restToks || []) : [];
      for (var i = 0; i < items.length; i++) {
        var rows = npRowsOf(idx, items[i]);
        if (!rows) return null;
        for (var j = 0; j < rows.length; j++) {
          var r = rows[j];
          if (r[0] !== idx.si) continue;
          var di = r[1], h = dict[di];
          if (!h) continue;
          if (restToks.length && !npHayMatch(npInstHay(idx, h), restToks)) continue;
          if (hseen[di]) continue;
          hseen[di] = 1; total++;
          var d = idx.sgguToDistrict[h[2]];
          if (d) counts[d] = (counts[d] || 0) + 1;
        }
      }
      return { total: total, counts: counts };
    }

    /* 비급여 항목 하나(또는 여러 항목 후보)의 병원 묶음 목록.
       같은 병원이 세부 코드를 여러 개 신고하면 한 카드로 묶고, 최저가 기준 정렬한다. */
    function nonpayHospitalGroups(idx, items, opts) {
      opts = opts || {};
      var district = state.district && state.district !== 'all' ? state.district : '';
      var restToks = opts.restToks || [];
      var dict = npDictOf(idx);
      if (!dict) return [];
      var seen = {}, groups = [];
      for (var i = 0; i < items.length; i++) {
        var rows = npRowsOf(idx, items[i]);
        if (!rows) continue;
        for (var j = 0; j < rows.length; j++) {
          var r = rows[j];
          if (r[0] !== idx.si) continue;
          var di = r[1], h = dict[di];
          if (!h) continue;
          if (district && idx.sgguToDistrict[h[2]] !== district) continue;
          if (restToks.length && !npHayMatch(npInstHay(idx, h), restToks)) continue;
          if (opts.code != null && opts.code >= 0 && r[2] !== opts.code) continue;
          var g = seen[di];
          if (!g) { g = seen[di] = { di: di, h: h, rows: [], minLo: 0, maxHi: 0, date: 0, codes: {} }; groups.push(g); }
          /* 같은 병원·같은 세부 코드가 중복으로 오면 더 싼 쪽(lo)만 남긴다. */
          var codeKey = String(r[2]);
          var prev = g.codes[codeKey];
          if (!prev || npRowLo(r) < npRowLo(prev)) g.codes[codeKey] = r;
        }
      }
      groups.forEach(function (g) {
        g.rows = Object.keys(g.codes).map(function (k) { return g.codes[k]; });
        g.rows.sort(function (a, b) { return npRowLo(a) - npRowLo(b) || (a[2] - b[2]); });
        g.rows.forEach(function (r) {
          if (g.minLo === 0 || npRowLo(r) < g.minLo) g.minLo = npRowLo(r);
          if (npRowHi(r) > g.maxHi) g.maxHi = npRowHi(r);
          var dv = npRowDate(r);
          if (dv > g.date) g.date = dv;
        });
        g.dist = npGroupDist(g);
      });
      var sort = opts.sort || 'lo';
      if (sort === 'near' && !npGeo) sort = 'lo';
      groups.sort(function (a, b) {
        var nameCmp = a.h[0] < b.h[0] ? -1 : a.h[0] > b.h[0] ? 1 : 0;
        if (sort === 'hi') return npCmpNum(npSortPos(b.maxHi), npSortPos(a.maxHi)) || npCmpNum(npSortPos(b.minLo), npSortPos(a.minLo)) || nameCmp;
        if (sort === 'near') {
          var da = a.dist == null ? Infinity : a.dist, db = b.dist == null ? Infinity : b.dist;
          return npCmpNum(da, db) || npCmpNum(npSortPos(a.minLo), npSortPos(b.minLo)) || nameCmp;
        }
        if (sort === 'name') return nameCmp || npCmpNum(npSortPos(a.minLo), npSortPos(b.minLo));
        return npCmpNum(npSortPos(a.minLo), npSortPos(b.minLo)) || npCmpNum(npSortPos(a.maxHi), npSortPos(b.maxHi)) || nameCmp;
      });
      return groups;
    }

    function nonpayStats(rows) {
      var n = rows.length;
      if (!n) return null;
      var mids = new Array(n), lo = 0, hi = 0;
      for (var i = 0; i < n; i++) {
        var r = rows[i], a = npRowLo(r), b = npRowHi(r);
        mids[i] = (a + b) / 2;
        if (lo === 0 || a < lo) lo = a;
        if (b > hi) hi = b;
      }
      mids.sort(function (x, y) { return x - y; });
      var med = n % 2 ? mids[(n - 1) / 2] : (mids[n / 2 - 1] + mids[n / 2]) / 2;
      return { med: Math.round(med), lo: lo, hi: hi, n: n };
    }

    /* 💉 병원·약국 탭 기본 화면 상단 전체폭 알약 (2026-12-30 hs1 · 메인홈에서 이동)
       병원·약국 탭 + 검색어 없음 + 비급여 인라인 검색 아닐 때만 보여 준다.
       링크는 지금 보고 있는 시·도가 바로 선택된 /nonpay/ 대상포진 목록(?q=대상포진&sido=<시·도 id>)으로 간다.
       — /nonpay/는 sido만 있으면 요약 화면 그대로라서, 항목(q=대상포진)을 함께 넘겨야 그 시·도 선택 상태로 열린다. */
    function updateNonpayShortcut(npPlan) {
      if (!nonpayShortcutEl) return;
      var tabDef = TAB_MAP[state.tab];
      var show = !!(tabDef && tabDef.kind === 'medical' && meta && !npPlan && !String(state.query || '').trim());
      nonpayShortcutEl.hidden = !show;
      if (show) {
        nonpayShortcutEl.setAttribute('href', '../nonpay/?q=' + encodeURIComponent('대상포진') + '&sido=' + encodeURIComponent(meta.id));
      }
    }

    function nonpayCtaHtml() {
      return '<div class="nonpay-cta-row">' +
        '<button type="button" class="nonpay-cta-chip" data-nonpay-query="비급여">💉 비급여 가격 비교 →</button>' +
        '<span class="nonpay-cta-eg">예: 대상포진·독감·도수치료</span>' +
        '</div>';
    }

    function nonpaySummaryHtml(titleHtml, globalHref) {
      return '<div class="nonpay-inline-summary">' +
        '<p class="ni-title">' + titleHtml + '</p>' +
        '<div class="ni-actions">' +
          '<a class="ni-btn is-primary" href="' + esc(globalHref) + '">전국 비교 →</a>' +
          '<a class="ni-btn" href="https://www.hira.or.kr/npay/index.do?pgmid=HIRAA030009000000" target="_blank" rel="noopener">심평원 공식 확인 →</a>' +
        '</div>' +
        '<p class="ni-note">심평원 공개자료(의원급 포함) · 0원 신고 제외 · 실제 진료비는 병원 고지 우선</p>' +
      '</div>';
    }

    function nonpayCardHtml(idx, g, it, multiCode) {
      var h = g.h;
      var itemName = it.n || '';
      var isShingles = it.id === 'shingles';
      var codesHtml = g.rows.map(function (r) {
        var cname = (idx.CODES[r[2]] || [])[1] || '';
        /* 세부 코드 이름이 항목명과 같으면(예: 도수치료) 이름을 두 번 쓰지 않고 금액만 보여 준다. */
        if (normalize(cname).replace(/\s+/g, '') === normalize(itemName).replace(/\s+/g, '')) cname = '';
        var lo = npRowLo(r), hi = npRowHi(r);
        var amt = lo === hi ? nonpayWon(lo) : nonpayWon(lo) + '~' + nonpayWon(hi);
        /* 싱그릭스(사백신)는 2회 접종 → 1회 신고가 옆에 2회 예상 금액 */
        var x2 = '';
        if (isShingles && npIsShingrixCode(idx, r) && window.NPSHINGLES) {
          var d2 = NPSHINGLES.dose2Text(lo, hi);
          if (d2) x2 = '<i class="np-2x">' + esc(d2) + '</i>';
        }
        return '<span class="ni-code">' + ((multiCode && cname) ? esc(cname) + ' ' : '') + '<b>' + esc(amt) + '</b>' + x2 + '</span>';
      }).join('');
      var gn = idx.SGGU[h[2]] || '';
      var sname = idx.SIDO[idx.si].n;
      var region = gn.indexOf(sname) === 0 ? gn : (sname + ' ' + gn);
      var mapUrl = 'https://m.map.naver.com/search2/search.naver?query=' + encodeURIComponent((region + ' ' + h[0]).trim());
      var tel = h[6] ? '<a class="ni-map ni-tel" href="tel:' + esc(nonpayTel(h[6])) + '">📞 ' + esc(h[6]) + '</a>' : '';
      var distHtml = (g.dist != null && isFinite(g.dist)) ? ' <span class="near-badge">📍 ' + esc(fmtNearDist(g.dist)) + '</span>' : '';
      return '<article class="nonpay-inline-card">' +
        '<div class="ni-head"><h3>' + esc(h[0]) + '</h3>' +
          '<span class="ni-cl ' + NONPAY_CLS[h[1] % 10] + '">' + esc(idx.CL[h[1]] || '') + '</span></div>' +
        '<p class="ni-meta">' + esc(region) + distHtml + '</p>' +
        '<p class="ni-price"><span class="ni-item">💉 ' + esc(itemName) + '</span>' + codesHtml + '</p>' +
        '<div class="ni-foot"><span class="ni-date">' + nonpayDate(g.date) + ' 신고</span>' +
          tel + '<a class="ni-map" href="' + esc(mapUrl) + '" target="_blank" rel="noopener">🗺️ 네이버 지도</a></div>' +
      '</article>';
    }

    /* 💉 대상포진(싱그릭스) 꼼팁 · 지원내역 — 서산시일 때만 서산시 기준, 다른 지역은 일반 안내만 */
    function npIsShingrixCode(idx, r) {
      var c = idx.CODES[r[2]];
      return !!(c && String(c[1] || '').indexOf('싱그릭') >= 0);
    }
    function nonpayShinglesInfoHtml(idx, it, district, restToks) {
      if (!it) return '';
      var vaxItem = (it.id === 'shingles' || it.id === 'hepa' || it.id === 'hepb' || it.id === 'pneumo');
      /* 지자체 지원내역·예방접종 1줄 팁 데이터(shingles_support.js)는 대상포진·예방접종 항목을 열 때만 지연 로드 */
      if (vaxItem && !window.NPSHINGLES_SUPPORT && !hiraFailed['shg']) {
        hiraLoad('shg', hiraUrl('shingles_support'), function () { return !!window.NPSHINGLES_SUPPORT; }, function (ok) { if (ok) rerenderNonpay(); });
      }
      if (it.id !== 'shingles') return (window.NPVAXTIP && window.NPVAXTIP.html(it)) || '';
      if (!window.NPSHINGLES) return '';
      var out2 = '';
      var codeNameNow = nonpayCode >= 0 ? ((idx.CODES[nonpayCode] || [])[1] || '') : '';
      if (nonpayCode < 0 || codeNameNow.indexOf('싱그릭') >= 0) out2 += NPSHINGLES.tipHtml();
      out2 += NPSHINGLES.supportHtml({ sido: idx.regionId, district: district || '', tokens: restToks || [], chungnam: idx.regionId === 'chungnam' });
      return out2;
    }
    function npRequestGeo(ok, fail) {
      if (npGeo) { ok(npGeo); return; }
      if (!navigator.geolocation) { fail('unsupported'); return; }
      navigator.geolocation.getCurrentPosition(function (pos) {
        npGeo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        ok(npGeo);
      }, function () { fail('denied'); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
    }
    function npMapController() {
      if (npMapCtl) return npMapCtl;
      if (!window.NPMAP) return null;
      npMapRoot = document.createElement('div');
      npMapCtl = NPMAP.create(npMapRoot, {
        requestGeo: function (ok, fail) { npRequestGeo(ok, fail); },
        onGeo: function () { renderResults(); },
        toast: showToast
      });
      return npMapCtl;
    }
    /* 현재 필터·정렬된 병원 묶음 → 지도 핀 데이터 (상위 CAP곳 · 0원 신고 제외) */
    function npMapData(idx, groups, it) {
      var CAP = (window.NPMAP && NPMAP.CAP) || 150;
      var multiCode = (it.c || []).length > 1;
      var pins = [];
      for (var i = 0; i < groups.length && pins.length < CAP; i++) {
        var g = groups[i], h = g.h;
        if (!npHasCoord(h)) continue;
        var low = 0, prs = [];
        for (var j = 0; j < g.rows.length; j++) {
          var r = g.rows[j], lo = npRowLo(r), hi = npRowHi(r);
          if (lo > 0 && (!low || lo < low)) low = lo;
          var cname = (idx.CODES[r[2]] || [])[1] || '';
          if (normalize(cname).replace(/\s+/g, '') === normalize(it.n).replace(/\s+/g, '')) cname = '';
          var x2 = '';
          if (it.id === 'shingles' && npIsShingrixCode(idx, r) && window.NPSHINGLES) x2 = NPSHINGLES.dose2Text(lo, hi);
          prs.push({ c: multiCode ? cname : '', amt: lo === hi ? nonpayWon(lo) : nonpayWon(lo) + '~' + nonpayWon(hi), x: x2 });
        }
        if (!low) continue; /* 0원 신고 행은 최저가에서 제외 */
        var gn = idx.SGGU[h[2]] || '';
        var sname = idx.SIDO[idx.si].n;
        var region = gn.indexOf(sname) === 0 ? gn : (sname + ' ' + gn);
        pins.push({ k: String(g.di), n: h[0], cl: h[1], cn: idx.CL[h[1]] || '', r: region, a: h[3] || '',
          tel: h[6] || '', lat: h[5], lng: h[4], p: low, pr: prs, d: nonpayDate(g.date) });
      }
      var capped = groups.length > pins.length && pins.length >= CAP;
      var badge = capped
        ? '🗺️ 상위 ' + nonpayFmt(pins.length) + '곳 / 전체 ' + nonpayFmt(groups.length) + '곳'
        : '🗺️ ' + nonpayFmt(pins.length) + '곳 · 핀을 누르면 병원 정보';
      return {
        pins: pins, badge: badge,
        sig: [idx.regionId, state.query, state.district, it.id, nonpayCode, nonpaySort].join('|')
      };
    }

    function nonpayPillsHtml(idx, items, plan) {
      var html = '';
      function pill(it) {
        var cnt = (it.meta && it.meta.bi) ? (it.meta.bi[idx.si] || 0) : 0;
        var on = state.query && normalize(state.query) === normalize(it.n);
        return '<button type="button" class="nonpay-inline-pill' + (on ? ' is-on' : '') + '" data-nonpay-pick="' + esc(it.n) + '">' +
          esc(it.n) + ' <b>' + nonpayFmt(cnt) + '곳</b></button>';
      }
      if (plan.kind === 'catalog') {
        idx.groups.forEach(function (grp) {
          if (!grp.items.length) return;
          html += '<div class="nonpay-inline-group"><p class="np-group-t">' + (NONPAY_GROUP_ICON[grp.g] || '·') + ' ' + esc(grp.g) +
            ' <span>' + grp.items.length + '</span></p><div class="nonpay-inline-pills">' +
            grp.items.map(pill).join('') + '</div></div>';
        });
      } else {
        html += '<div class="nonpay-inline-pills">' + items.map(pill).join('') + '</div>';
      }
      return html;
    }

    /* 인덱스/항목/사전을 다 받은 뒤 화면을 다시 그린다. */
    function rerenderNonpay() {
      if (!TAB_MAP[state.tab] || TAB_MAP[state.tab].kind !== 'medical') return;
      if (!nonpayPlan()) return;
      renderDistrictChips();
      renderChips();
      renderResults();
    }

    function renderNonpay(plan) {
      if (!resultArea) return;
      if (plan.kind === 'pending') {
        if (countEl) countEl.textContent = '비급여 가격 불러오는 중…';
        resultArea.innerHTML = '<div class="loading-state" role="status">⏳ 비급여 가격 데이터 불러오는 중…</div>';
        ensureHiraIndex(function (ok) {
          if (!ok) showToast('비급여 가격 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
          rerenderNonpay();
        });
        return;
      }
      var idx = nonpayIndex();
      if (!idx) return;

      if (plan.kind === 'catalog' || plan.kind === 'pills') {
        var items0 = npPlanItems(idx, plan);
        /* 항목별 개수는 시·도 기준이라(시·군·구별 개수는 항목을 골라야 알 수 있다) 제목은 시·도까지만 적는다. */
        var scopeLabel0 = idx.regionLabel;
        var globalHref0 = plan.kind === 'pills' ? '../nonpay/?q=' + encodeURIComponent(state.query || '') : '../nonpay/';
        if (countEl) countEl.textContent = '비급여 항목 ' + items0.length + '개';
        resultArea.innerHTML = '<section class="nonpay-inline" aria-label="비급여 항목 선택">' +
          nonpaySummaryHtml('💉 <b>비급여 가격</b> · ' + esc(scopeLabel0) + (plan.kind === 'catalog' ? ' · 항목을 고르세요' : ' · ' + items0.length + '개 항목'), globalHref0) +
          nonpayPillsHtml(idx, items0, plan) + '</section>';
        return;
      }

      /* ----- 항목 결과 ----- */
      var it = plan.item;
      if (nonpayCodeSig !== it.id) { nonpayCodeSig = it.id; nonpayCode = -1; nonpaySort = 'lo'; }
      if (nonpayCode >= 0 && (it.c || []).indexOf(nonpayCode) < 0) nonpayCode = -1;
      if (nonpaySort === 'near' && !npGeo) nonpaySort = 'lo';

      /* 항목 가격 행 + 이 시·도 기관 사전을 지연 로드 */
      var rows = npRowsOf(idx, it), dict = npDictOf(idx);
      if (!rows || !dict) {
        var bad = (!rows && hiraFailed['i:' + it.id]) || (!dict && hiraFailed['d:' + idx.sidoId]);
        if (countEl) countEl.textContent = '비급여 ' + it.n + ' 불러오는 중…';
        resultArea.innerHTML = bad
          ? '<div class="loading-state is-error" role="status">⚠️ 비급여 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>'
          : '<div class="loading-state" role="status">⏳ ' + esc(it.n) + ' 비급여 가격 불러오는 중…</div>';
        if (!bad) {
          if (!rows) ensureHiraItem(it.id, function () { rerenderNonpay(); });
          if (!dict) ensureHiraDict(idx.sidoId, function () { rerenderNonpay(); });
        }
        return;
      }

      var district = state.district && state.district !== 'all' ? state.district : '';
      var restToks = plan.restToks || [];
      var multiCode = (it.c || []).length > 1;
      var sig = [idx.regionId, state.query, state.district, it.id, nonpayCode].join('|');
      if (sig !== nonpayPageSig) { nonpayPageSig = sig; nonpayLimit = 50; }

      var groups = nonpayHospitalGroups(idx, [it], { restToks: restToks, code: nonpayCode, sort: nonpaySort });
      var allRows = [];
      groups.forEach(function (g) { allRows = allRows.concat(g.rows); });
      var stt = nonpayStats(allRows);
      var sidoName = idx.SIDO[idx.si].n;
      var globalHref = '../nonpay/?q=' + encodeURIComponent(it.n) + '&sido=' + encodeURIComponent(sidoName);

      /* 세부 코드 칩 개수 (코드 필터를 빼고, 지금 지역·시군구·검색어 기준) */
      var codeCounts = {}, allSet = {};
      if (multiCode) {
        for (var j = 0; j < rows.length; j++) {
          var r = rows[j];
          if (r[0] !== idx.si) continue;
          var h0 = dict[r[1]];
          if (!h0) continue;
          if (district && idx.sgguToDistrict[h0[2]] !== district) continue;
          if (restToks.length && !npHayMatch(npInstHay(idx, h0), restToks)) continue;
          allSet[r[1]] = 1;
          if (!codeCounts[r[2]]) codeCounts[r[2]] = {};
          codeCounts[r[2]][r[1]] = 1;
        }
      }

      /* 종별 내역 */
      var clBreak = {};
      groups.forEach(function (g) { clBreak[g.h[1]] = (clBreak[g.h[1]] || 0) + 1; });
      var clParts = Object.keys(clBreak).sort(function (a, b) { return a - b; })
        .map(function (k) { return idx.CL[k] + ' ' + nonpayFmt(clBreak[k]); });

      var scopeLabel = idx.regionLabel + (district ? ' ' + district : '');
      if (countEl) {
        countEl.textContent = '비급여 ' + nonpayFmt(groups.length) + '곳 · ' + nonpayFmt(allRows.length) + '건 · ' + NONPAY_SORT_LABEL[nonpaySort] + (district ? ' · ' + district : '');
      }

      var title = '💉 <b>' + esc(it.n) + '</b> 비급여 · ' + esc(scopeLabel) + ' ' + nonpayFmt(groups.length) + '곳 (' + nonpayFmt(allRows.length) + '건)' +
        (stt ? ' · 중간값 ' + nonpayFmt(stt.med) + '원' : '');
      var html = '<section class="nonpay-inline" aria-label="' + esc(it.n) + ' 비급여 가격 검색 결과">';
      html += nonpaySummaryHtml(title, globalHref);

      /* 💉 대상포진: 상단 1줄 꼼팁 + 연도별 지원내역 (서산시 선택·검색일 때만 서산시 기준) */
      html += nonpayShinglesInfoHtml(idx, it, district, restToks);

      if (multiCode) {
        html += '<div class="nonpay-inline-pills nonpay-inline-codes" role="group" aria-label="세부 코드 필터">' +
          '<button type="button" class="nonpay-inline-pill' + (nonpayCode < 0 ? ' is-on' : '') + '" data-nonpay-code="-1">전체 <b>' + nonpayFmt(Object.keys(allSet).length) + '곳</b></button>';
        (it.c || []).forEach(function (ci) {
          var cn = (idx.CODES[ci] || [])[1] || '';
          var cc = codeCounts[ci] ? Object.keys(codeCounts[ci]).length : 0;
          html += '<button type="button" class="nonpay-inline-pill' + (nonpayCode === ci ? ' is-on' : '') + '" data-nonpay-code="' + ci + '">' + esc(cn) + ' <b>' + nonpayFmt(cc) + '곳</b></button>';
        });
        html += '</div>';
      }

      html += '<p class="nonpay-inline-count">' + (nonpayCode >= 0 ? esc((idx.CODES[nonpayCode] || [])[1] || '') + ' · ' : '') +
        '병원 <b>' + nonpayFmt(groups.length) + '곳</b>' + (clParts.length ? ' (' + clParts.join(' · ') + ')' : '') +
        ' · ' + nonpayFmt(allRows.length) + '건</p>';

      /* 정렬 칩 1줄: 가격 낮은순 · 가격 높은순 · 📍 가까운 순 · 이름순 */
      html += '<div class="nonpay-inline-sort" role="group" aria-label="정렬">' + NONPAY_SORT_IDS.map(function (s) {
        return '<button type="button" class="nonpay-sort-btn' + (nonpaySort === s ? ' is-on' : '') + '" data-nonpay-sort="' + s + '" aria-pressed="' + (nonpaySort === s ? 'true' : 'false') + '">' + NONPAY_SORT_LABEL[s] + '</button>';
      }).join('') + '</div>';

      /* 🗺️ 목록 | 지도 보기 전환 */
      var isMapView = (nonpayView === 'map');
      if (groups.length) {
        html += '<div class="npm-viewbar"><div class="npm-seg" role="group" aria-label="보기 방식">' +
          '<button type="button" data-nonpay-view="list" class="' + (isMapView ? '' : 'is-on') + '" aria-pressed="' + (isMapView ? 'false' : 'true') + '">목록</button>' +
          '<button type="button" data-nonpay-view="map" class="' + (isMapView ? 'is-on' : '') + '" aria-pressed="' + (isMapView ? 'true' : 'false') + '">🗺️ 지도</button>' +
          '</div></div>';
      }

      if (!groups.length) {
        html += '<div class="nonpay-inline-empty">' +
          (district ? '‘' + esc(scopeLabel) + '’에는 ‘' + esc(it.n) + '’ 비급여 신고 병원이 없어요.' : '‘' + esc(it.n) + '’ 비급여 신고 병원이 없어요.') +
          (district ? '<br><button type="button" data-nonpay-alldistrict="1">전체 지역 보기</button>' : '') +
          (nonpayCode >= 0 ? '<br><button type="button" data-nonpay-code="-1">세부 코드 전체 보기</button>' : '') +
          '<br><button type="button" data-nonpay-open="' + esc(it.n) + '">전국 비교 페이지에서 보기 →</button>' +
          '</div>';
        html += '</section>';
        resultArea.innerHTML = html;
        return;
      }

      var mp = isMapView ? npMapData(idx, groups, it) : null;
      if (isMapView) {
        if (mp && mp.pins.length) {
          html += '<div class="npm-slot" id="npInlineMapSlot">' +
            (window.L ? '' : (npMapFailed ? '<div class="npm-empty">⚠️ 지도를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</div>' : '<div class="npm-empty" role="status">⏳ 지도 불러오는 중…</div>')) +
            '</div>';
        } else {
          html += '<div class="npm-empty">지도에 표시할 좌표가 있는 병원이 없어요.<br>목록에서 확인해 주세요.</div>';
        }
      } else {
        var shown = groups.slice(0, nonpayLimit);
        html += '<div class="nonpay-inline-list">';
        for (var m = 0; m < shown.length; m++) html += nonpayCardHtml(idx, shown[m], it, multiCode);
        html += '</div>';
        if (groups.length > shown.length) {
          html += '<p class="nonpay-inline-moreinfo">전체 ' + nonpayFmt(groups.length) + '곳 중 ' + nonpayFmt(shown.length) + '곳 표시 중</p>' +
            '<button type="button" class="nonpay-inline-more" data-nonpay-more="1">더 보기 (' + nonpayFmt(Math.min(50, groups.length - shown.length)) + '곳 더 · 남은 ' + nonpayFmt(groups.length - shown.length) + '곳)</button>';
        }
      }
      html += '</section>';
      resultArea.innerHTML = html;

      /* 🗺️ 지도: Leaflet 이 아직 없으면 지금 지연 로드 → 로드 후 다시 그려서 핀을 붙인다 */
      if (isMapView && mp && mp.pins.length) {
        var slot = document.getElementById('npInlineMapSlot');
        if (slot) {
          if (window.L && window.NPMAP) {
            var ctl = npMapController();
            if (ctl) ctl.attach(slot, mp, { sig: mp.sig, badge: mp.badge, geo: npGeo });
          } else if (!npMapFailed && window.NPMAP) {
            NPMAP.load(function (ok) {
              if (!ok) npMapFailed = true;
              if (nonpayView === 'map') renderResults();
            });
          }
        }
      }
    }

    /* ----- 병원·약국 탭 (기존 심평원·E-Gen 병원·약국 + 탭을 열 때 lazy-load 하는 전국 병·의원) ----- */
    function renderMedical(tabDef, q) {
      var now = nowSeoul();
      var items = (data.tabs.medical.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (!medFilterMatch(state.medical, item, now)) return false;
        if (!medTypeMatch(state.medType, item)) return false;
        if (!medDeptMatch(state.dept, item)) return false;
        return q ? matchHay(medHay(item), q) : true;
      });
      if (nearbyActive()) {
        /* 📍 가까운 순: 거리 오름차순(좌표 없는 항목은 맨 뒤) → 같은 거리면 영업 중 우선 */
        items = items.map(function (it, i) { return { it: it, d: itemNearDistance(it), rank: medStatusRank(it, now), i: i }; })
          .sort(function (a, b) {
            var da = a.d == null ? Infinity : a.d;
            var db = b.d == null ? Infinity : b.d;
            if (da !== db) return da - db;
            return a.rank - b.rank || a.i - b.i;
          }).map(function (x) { return x.it; });
      } else {
        /* 영업 중(곧 마감·24시간 포함) → 점심시간(곧 재개) → 영업 종료 → 운영시간 확인 필요 순으로 정렬.
           같은 순위 안에서는 원래 목록 순서를 유지한다. */
        var ranked = items.map(function (it, i) { return { it: it, rank: medStatusRank(it, now), i: i }; });
        ranked.sort(function (a, b) { return a.rank - b.rank || a.i - b.i; });
        items = ranked.map(function (x) { return x.it; });
      }
      items = visitedLast(items, 'medical');

      var nowText = statusNow(now);
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳 · ' + nowText + ' 기준' + (state.district !== 'all' ? ' · ' + state.district : '') + (nearbyActive() ? ' · 📍 가까운 순' : '');

      var loadingHtml = '';
      if (!data._clinicsLoaded) {
        loadingHtml = data._clinicsFailed
          ? '<p class="clinics-loading is-error" role="status">⚠️ 전국 병·의원 목록을 불러오지 못했어요. 병원·약국 탭을 다시 열면 다시 시도해요.</p>'
          : '<p class="clinics-loading" role="status">⏳ 전국 병·의원 목록 불러오는 중…</p>';
      }
      if (!items.length) {
        resultArea.innerHTML = loadingHtml + emptyStateHtml(
          state.medical === 'open' ? data.tabs.medical.emptyTextOpen : data.tabs.medical.emptyText
        );
        return;
      }

      resultArea.innerHTML = loadingHtml +
        listGridHtml(items, function (it) { return itemCardHtml(it, { showStatus: true, now: now, tabId: 'medical' }); }, '곳');
    }

    /* ----- 공통: 전화번호 표시(한국 번호 정리 + 바로 걸기 tel: 링크) -----
       '0428411175' → '042-841-1175' · '0212345678' → '02-1234-5678' · '15881234' → '1588-1234'
       · ',' '/' 로 나열된 번호는 각각 링크로 만든다. 전화번호가 아닌 글자는 그대로 둔다. */
    function formatPhoneDigits(d) {
      if (!d) return '';
      if (d.length === 8 && d.charAt(0) === '1') return d.slice(0, 4) + '-' + d.slice(4);
      if (d.slice(0, 2) === '02') {
        if (d.length === 9) return '02-' + d.slice(2, 5) + '-' + d.slice(5);
        if (d.length === 10) return '02-' + d.slice(2, 6) + '-' + d.slice(6);
        return '';
      }
      if (d.slice(0, 3) === '050' && d.length === 12) return d.slice(0, 4) + '-' + d.slice(4, 8) + '-' + d.slice(8);
      if (d.charAt(0) === '0' && d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
      if (d.charAt(0) === '0' && d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
      return '';
    }
    function phoneLinkifyHtml(value) {
      var text = value == null ? '' : String(value);
      if (!text.trim()) return '';
      var parts = text.split(/(\s*[,/]\s*)/);
      return parts.map(function (part, idx) {
        if (idx % 2 === 1) return esc(part);
        var seg = part.trim();
        if (!seg) return esc(part);
        var lead = part.match(/^\s*/)[0], tail = part.match(/\s*$/)[0];
        if (/^[0-9\-\s.()]+$/.test(seg)) {
          var digits = seg.replace(/\D/g, '');
          var formatted = formatPhoneDigits(digits);
          if (formatted) {
            return lead + '<a class="phone-link" href="tel:' + digits + '">' + formatted + '</a>' + tail;
          }
        }
        return esc(part);
      }).join('');
    }
    function isPhoneLabel(label) {
      return /^(문의|전화|대표전화|연락처)$/.test(String(label || '').trim());
    }

    /* ----- 공통: 사실 목록 HTML 도우미 ----- */
    function factRowsHtml(pairs) {
      return pairs.filter(Boolean).map(function (pair) {
        var val = isPhoneLabel(pair[0]) ? phoneLinkifyHtml(pair[1]) : esc(pair[1]);
        return '<div class="info-row"><dt>' + esc(pair[0]) + '</dt><dd>' + val + '</dd></div>';
      }).join('');
    }

    /* ----- 🅿️ 주차장 탭 ----- */
    function parkingHay(item) {
      return normalize([
        item.name, item.ptype, item.kind, item.fee, item.feeNote, item.hours, item.district, item.address, item.phone,
        item.kind === '공영' ? '공영주차장' : '민간주차장', item.fee === '무료' ? '무료' : '유료'
      ].join(' '));
    }
    function parkingCardHtml(item) {
      var kindCls = item.kind === '공영' ? 'parking-badge is-public' : 'parking-badge is-private';
      var feeCls = item.fee === '무료' ? 'fee-badge is-free' : 'fee-badge is-paid';
      /* 주차면은 '더보기 ▾' 안 '주차면' 행에 '30면'으로 보여 준다. */
      var spacesText = item.spaces ? Number(item.spaces).toLocaleString('ko-KR') + '면' : '';
      var saveRow = cardSaveRow('parking', item, item.ptype ? item.ptype + ' 주차장' : '주차장');
      /* 접힌 카드: 요금 한 줄 + 위치. 펼치면 운영시간·주차면·문의. */
      var parkingSummary = cardSummaryHtml(esc(parkingFeeSummary(item)), item.address, '', reviewSummaryHtml(item));
      var parkingFactsHtml = factRowsHtml([
        item.hours ? ['운영', item.hours] : null,
        spacesText ? ['주차면', spacesText] : null,
        item.phone ? ['문의', item.phone] : null
      ]);
      var parkingDetail = (parkingFactsHtml ? '<dl class="info-list">' + parkingFactsHtml + '</dl>' : '');
      return '<article class="info-card is-parking' + visitedClass('parking', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(item.ptype) + ' 주차장' + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack is-row"><span class="' + kindCls + '">' + esc(item.kind) + '</span><span class="' + feeCls + '">' + esc(item.fee) + '</span></div>' +
        '</div>' +
        cardFoldHtml(parkingSummary, parkingDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    function renderParking(tabDef, q) {
      var tab = data.tabs.parking || {};
      var items = (tab.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (state.parkingKind !== 'all' && item.kind !== state.parkingKind) return false;
        if (state.parkingFee !== 'all' && item.fee !== state.parkingFee) return false;
        return matchHay(parkingHay(item), q);
      });
      items = orderByNear(items);
      items = visitedLast(items, 'parking');
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');
      if (!items.length) {
        resultArea.innerHTML = emptyStateHtml(tab.emptyText);
        return;
      }
      resultArea.innerHTML =
        listGridHtml(items, function (it) { return parkingCardHtml(it); }, '곳');
    }

    /* ----- 🌳 공원 탭 ----- */
    function parkHay(item) {
      return normalize([item.name, item.parkType, item.district, item.address, item.play, item.conv, item.mvm, item.phone].join(' '));
    }
    function parkCardHtml(item) {
      /* 접힌 카드: 입장 무료 + 위치. 펼치면 소개·입장 안내·후기·면적/시설/문의·주변 주차장. */
      var parkFactsHtml = factRowsHtml([
        visitorScoreFact(item),
        item.area ? ['면적', Number(item.area).toLocaleString('ko-KR') + '㎡'] : null,
        item.play ? ['놀이시설', item.play] : null,
        item.mvm ? ['운동시설', item.mvm] : null,
        item.conv ? ['편의시설', item.conv] : null,
        /* 공원 운영시간은 네이버 플레이스에서 받아 둔 곳만(15곳). 병원식 '휴진' 표기를 공원에 맞춰 '휴무'로만 바꾼다. */
        item.hours ? ['운영', String(item.hours).replace(/휴진/g, '휴무')] : null,
        item.phone ? ['문의', item.phone] : null
      ]);
      var saveRow = cardSaveRow('park', item, item.parkType || '공원');
      var parkSummary = cardSummaryHtml('입장 무료', item.address, '', reviewSummaryHtml(item));
      var parkDetail =
        (parkFactsHtml ? '<dl class="info-list">' + parkFactsHtml + '</dl>' : '') +
        nearbyParkingHtml(item);
      return '<article class="info-card is-park' + visitedClass('park', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(item.parkType) + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack"><span class="data-badge is-real">' + esc(item.parkType) + '</span></div>' +
        '</div>' +
        cardFoldHtml(parkSummary, parkDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    function renderPark(tabDef, q) {
      var tab = data.tabs.park || {};
      var items = (tab.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (state.parkType !== 'all' && item.parkType !== state.parkType) return false;
        return matchHay(parkHay(item), q);
      });
      items = orderByNear(items);
      items = visitedLast(items, 'park');
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');
      if (!items.length) {
        resultArea.innerHTML = emptyStateHtml(tab.emptyText);
        return;
      }
      resultArea.innerHTML =
        listGridHtml(items, function (it) { return parkCardHtml(it); }, '곳');
    }

    /* ----- 📚 도서관 탭 ----- */
    function libraryHay(item) {
      return normalize([item.name, item.ltype, item.district, item.address, item.hours, item.closed, item.phone, item.home].join(' '));
    }
    function libraryCardHtml(item) {
      /* 접힌 카드: 후기 한 줄 + 위치. 펼치면 운영시간·휴관일·후기·좌석/장서/문의·주변 주차장·홈페이지. */
      var libraryFactsHtml = factRowsHtml([
        item.hours ? ['운영', item.hours] : null,
        item.closed ? ['휴관', item.closed] : null,
        item.seat ? ['열람좌석', Number(item.seat).toLocaleString('ko-KR') + '석'] : null,
        item.books ? ['장서', '도서 ' + Number(item.books).toLocaleString('ko-KR') + '권'] : null,
        item.phone ? ['문의', item.phone] : null
      ]);
      var libHome = homeHref(item.home);
      var homeLink = libHome
        ? '<div class="card-actions card-actions-sub"><a class="btn btn-outline" href="' + esc(libHome) + '">도서관 홈페이지</a></div>'
        : '';
      var saveRow = cardSaveRow('library', item, item.ltype || '도서관');
      var librarySummary = cardSummaryHtml('', item.address, '', reviewSummaryHtml(item));
      var libraryDetail =
        (libraryFactsHtml ? '<dl class="info-list">' + libraryFactsHtml + '</dl>' : '') +
        nearbyParkingHtml(item) +
        homeLink;
      return '<article class="info-card is-library' + visitedClass('library', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(item.ltype) + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack"><span class="data-badge is-real">' + esc(item.ltype) + '</span></div>' +
        '</div>' +
        cardFoldHtml(librarySummary, libraryDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    function renderLibrary(tabDef, q) {
      var tab = data.tabs.library || {};
      var items = (tab.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (state.libraryKind !== 'all' && item.ltype !== state.libraryKind) return false;
        return matchHay(libraryHay(item), q);
      });
      items = orderByNear(items);
      items = visitedLast(items, 'library');
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');
      if (!items.length) {
        resultArea.innerHTML = emptyStateHtml(tab.emptyText);
        return;
      }
      resultArea.innerHTML =
        listGridHtml(items, function (it) { return libraryCardHtml(it); }, '곳');
    }

    /* ----- 🎡 관광지 탭 ----- */
    /* 테마 칩 11종 — 🎡 놀이공원·테마파크 · 🌾 체험농장·목장 · 🐾 동물원·동물카페 · 🐬 아쿠아·워터파크 · 🌿 수목원·식물원 · 🏛 체험관 ·
       ⛺ 캠핑·글램핑 · 🎨 공방·원데이 · 🏛️ 전시·박물관 · 🎢 액티비티 · ♨️ 온천·스파·찜질방.
       🐶 애견카페 · 🏨 애견호텔은 🐾 반려동물 탭으로 옮겨 관광지 칩에서는 뺐다(2026-12-26).
       새 데이터는 zoo·water·botanical·expcenter·camp·craft·exhibit·activity·spa 플래그를 직접 쓰고, 예전 데이터(animal·garden 하나로 묶음)는
       이름·분류 글자로 나눠 같은 칩에 넣는다. 해당하는 항목이 한 곳이라도 있는 지역에서만 칩이 붙는다. */
    var TOUR_THEME_FILTERS = [
      { id: 'themepark', label: '🎡 놀이공원·테마파크' },
      { id: 'farm', label: '🌾 체험농장·목장' },
      { id: 'zoo', label: '🐾 동물원·동물카페' },
      { id: 'water', label: '🐬 아쿠아·워터파크' },
      { id: 'botanical', label: '🌿 수목원·식물원' },
      { id: 'expcenter', label: '🏛 체험관' },
      { id: 'camp', label: '⛺ 캠핑·글램핑' },
      { id: 'craft', label: '🎨 공방·원데이' },
      { id: 'exhibit', label: '🏛️ 전시·박물관' },
      { id: 'activity', label: '🎢 액티비티' },
      { id: 'spa', label: '♨️ 온천·스파·찜질방' }
    ];
    var TOUR_THEME_IDS = { themepark: 1, farm: 1, zoo: 1, dogcafe: 1, doghotel: 1, water: 1, botanical: 1, expcenter: 1, camp: 1, craft: 1, exhibit: 1, activity: 1, spa: 1 };
    /* 📂 관광지 '체험·레포츠' 세부 칩 11종(2027-01-01 ac1) — 1단 '체험·레포츠'를 눌렀을 때만 아래에 펼쳐지는 2단 드릴다운.
       매칭 대상은 항목의 name + sub + intro(대소문자 무시). 다만 TourAPI 잡분류 '레저·승마·레일바이크'는
       둘레길·스키샵·사격장까지 묶여 있는 포괄 버킷이라 sub에서 빼고 이름·소개로만 잡는다(오탐 방지).
       '서프라이즈'·'카트리지' 같은 단어 안걸림은 부정형 전방탐색으로 막는다. */
    var TOUR_ACT_SUB_GENERIC = '레저·승마·레일바이크';
    var TOUR_ACT_FILTERS = [
      { id: 'all', label: '전체' },
      { id: 'camp', label: '🏕️ 캠핑·글램핑', re: /캠핑|글램핑|카라반|야영|오토캠핑/ },
      { id: 'dive', label: '🤿 잠수풀·다이빙', re: /잠수풀|프리다이빙|프리다이브|스쿠버|다이빙풀/ },
      { id: 'surf', label: '🏄 서핑·인공서핑', re: /서핑|웨이브파크|인공서핑|실내서핑|서프(?!라이즈)/ },
      { id: 'water', label: '🛶 수상레저·요트', re: /카약|패들보드|요트|래프팅|수상레저|제트스키|바나나보트|웨이크보드/ },
      { id: 'cart', label: '🏎️ 카트·루지·레일', re: /카트(?!리지)|루지|레일바이크|레이싱/ },
      { id: 'sky', label: '🪂 패러·짚라인·케이블', re: /패러글라이딩|짚라인|짚트랙|케이블카|모노레일/ },
      { id: 'horse', label: '🐴 승마·목장', re: /승마|목장/ },
      { id: 'climb', label: '🧗 클라이밍·스포츠', re: /클라이밍|볼더링|실내암벽|트램폴린|양궁/ },
      { id: 'ski', label: '🎿 스키·눈썰매·빙상', re: /스키장|눈썰매|스케이트|아이스링크|빙상/ },
      { id: 'fish', label: '🎣 낚시·갯벌', re: /낚시|갯벌/ },
      { id: 'shoot', label: '🎯 사격·서바이벌', re: /사격|서바이벌|레이저태그/ }
    ];
    var TOUR_ACT_MATCH = {};
    for (var tourActIdx = 0; tourActIdx < TOUR_ACT_FILTERS.length; tourActIdx++) {
      if (TOUR_ACT_FILTERS[tourActIdx].re) TOUR_ACT_MATCH[TOUR_ACT_FILTERS[tourActIdx].id] = TOUR_ACT_FILTERS[tourActIdx].re;
    }
    function tourActHay(it) {
      var sub = String((it && it.sub) || '').trim();
      if (sub === TOUR_ACT_SUB_GENERIC) sub = '';
      return (String((it && it.name) || '') + ' ' + sub + ' ' + String((it && it.intro) || '')).toLowerCase();
    }
    function tourActMatch(id, it) {
      if (!id || id === 'all') return true;
      var re = TOUR_ACT_MATCH[id];
      if (!re || !it) return false;
      return re.test(tourActHay(it));
    }

    /* 📂 1단 칩별 2단 '세부' 칩 공통 설정(2027-01-01 spot1) — 1단 칩을 골랐을 때만 바로 아래에 코랄 '세부' 행을 펼친다.
       상태는 state.tourSub 하나를 모든 1단 칩이 공유하고, 칩별 세부 갈래는 이 TOUR_SUB_CFG 한 곳에서 관리한다.
       칩 항목의 매칭 규칙(항목 it의 name 소문자 기준):
         · sub      : 이 sub 목록에 속할 때(같이 re가 있으면 이름도 re에 맞아야 함)
         · emptyRe  : sub가 비어 있는 항목만 이름의 re로 보충
         · anyRe    : sub와 무관하게 이름이 re면 포함(예: 체험마을·벽화)
         · re(단독) : 이름이 re면 포함
       '체험·레포츠'와 '액티비티'는 위 TOUR_ACT_FILTERS(체험·레포츠 11종, ac1)를 그대로 재사용한다. */
    var TOUR_SUB_ALL = { id: 'all', label: '전체' };
    var TOUR_SUB_MUSEUM = [
      { id: 'museum', label: '🏛️ 박물관', re: /박물관|뮤지엄|민속관|유물관/i },
      { id: 'art', label: '🖼️ 미술관', re: /미술관|아트뮤지엄/i },
      { id: 'science', label: '🔭 과학관·천문', re: /과학관|과학체험|과학|천문대|천문과학|천문우주|천체|우주과학|로봇과학|수학문화관|에너지드림|에코센터|기상과학|항공우주/i },
      { id: 'memorial', label: '🕯️ 기념관·문학관', re: /기념관|기념|문학관|문학촌|역사관|추모|독도|안보|평화관|생가|유적관|전쟁/i },
      { id: 'gallery', label: '🎨 전시관·갤러리', re: /갤러리|화랑|전시관|전시장|전시홀|아트스페이스|아트센터|아트홀|아트리움|스페이스|전시체험관|홍보관/i },
      { id: 'library', label: '📚 도서관·북카페', re: /도서관|북카페|책방|서점|책쉼|문고|책마을|책박물관/i }
    ];
    var TOUR_SUB_FARM = [
      { id: 'fruit', label: '🍓 딸기·과일따기', re: /딸기|체리|블루베리|포도|사과|감귤|복숭아|자두|매실|대추|키위|수박|참외|오렌지|과일|베리|복분자|오디|무화과|석류|한라봉|샤인머스|감따기|알밤|밤줍|귤|자몽|레몬|열대과일|아보카도|바나나|파파야|망고/i },
      { id: 'ranch', label: '🐄 목장·동물먹이', re: /목장|양떼|알파카|산양|염소|조랑말|동물농장|동물체험|아기동물|타조|사슴|승마|낙농|젖소|치즈|요거트|우유|송아지|한우|토끼|동물먹이|먹이체험|체험목장|양농장|양목장|동물원|동물교감|당나귀|말체험|낙타/i },
      { id: 'crop', label: '🥔 텃밭·수확', re: /감자|고구마|옥수수|벼|쌀|보리|밀(?!양)|콩|채소|수확|농작물|텃밭|인삼|약초|버섯|호박|고추|마늘|양파|배추|당근|토마토|오이|상추|쌈채|산나물|더덕|도라지|생강|천마|표고|느타리|새송이|들깨|참깨|녹두|팥|메밀|감자캐기|고구마캐기/i },
      { id: 'insect', label: '🐝 곤충·생태', re: /곤충|벌꿀|양봉|꿀벌|나비|장수풍뎅이|굼벵이|반딧불|지렁이|생태|숲|자연|물고기|다슬기|개구리|민물고기|철새|저어새|갯벌|습지|느티|은행나무|동굴|수생/i },
      { id: 'herb', label: '🌿 허브·꽃·정원', re: /허브|꽃|정원|식물|원예|다육|선인장|야생화|수목|플라워|국화|장미|유채|해바라기|라벤더|수국|철쭉|진달래|매화|벚꽃|산수유|복사꽃|양귀비|동백|가든|화원|화훼|연꽃/i },
      { id: 'village', label: '🏡 농촌체험마을', re: /마을|권역|부락|촌$|리$|마을회|살아보기|팜스테이|농촌체험|체험휴양/i }
    ];
    var TOUR_SUB_ZOO = [
      { id: 'zoo', label: '🦁 동물원·사파리', sub: ['동물원', '테마파크'], anyRe: /동물원|사파리|동물공원|동물의\s*숲|주랜드/i },
      { id: 'catdog', label: '🐱 강아지·고양이카페', sub: ['고양이카페'], anyRe: /강아지|애견|댕댕|도그|멍|견카페|엔젤독|애완|퍼피|아이조아펫/i },
      { id: 'indoor', label: '🏠 실내동물원·미니동물원', re: /실내|쥬라리움|주렁주렁|테이블에이|헬로애니멀|와글와글|쥬쥬|플레이정글|토끼의\s*숲|신비동물원|쥬니버스|쥬민센터|쥬벅스|미니\s*동물원|작은\s*동물원|쥬니멀|쥬데이|쥬쥬핑/i },
      { id: 'pasture', label: '🐑 양·알파카·목장', re: /알파카|양떼|양목장|목장|산양|염소|동물농장|아기동물|조랑말|타조|사슴|블랙노즈|토끼|양\s*농장|아기양|미니피그|양사육|양과|새별프렌즈/i },
      { id: 'reptile', label: '🦎 파충류·이색동물', sub: ['파충류·이색동물'], anyRe: /파충|도마뱀|거북|수달|라쿤|미어캣|타란튤라|게코|악어|이구아나|너구리|카피바라|고슴도치|페럿|슈가글라이더|뱀|전갈|햄스터/i },
      { id: 'bird', label: '🦜 조류·새', re: /앵무|버드|패럿|조류|공작|올빼미|부엉이|독수리|플라밍고|화조원|앵다방|따라쟁이|버드파크|새카페|새체험/i }
    ];
    var TOUR_SUB_AQUA = [
      { id: 'aqua', label: '🐟 아쿠아리움·수족관', re: /아쿠아리움|수족관|잠수함|인터마린|씨라이프|CGN|아쿠아플라넷|아쿠아벤처|아쿠아홀릭스|바다|해양|아쿠아시티|디\.?\s*아쿠아|쿤아쿠아|브라오아쿠아|아쿠와조이|원탑아쿠아|아쿠아주주|메디피쉬/i },
      { id: 'waterpark', label: '🏊 워터파크', re: /워터파크|워터킹덤|워터플레이|워터월드|워터피아|워터랜드|스플래시|캐리비안|오아시스|아쿠아필드|테르메덴|씨메르|원마운트|웅진플레이도시|클럽디|썬밸리|아일랜드캐슬|아라워터파크|오션월드|스파밸리|테르메|로만바스|양주SKY|통일워터파크/i },
      { id: 'pool', label: '🛟 물놀이장·수영장', re: /물놀이|수영장|해수체험장|물놀이터|패밀리풀|워터풀/i }
    ];
    var TOUR_SUB_GARDEN = [
      { id: 'arboretum', label: '🌲 수목원', re: /수목원/i },
      { id: 'botanic', label: '🌿 식물원', re: /식물원|식물|열대|선인장|다육|야생화|허브|난/i },
      { id: 'garden', label: '🌷 정원·가든', re: /정원|가든|숲/i }
    ];
    var TOUR_SUB_EXPCENTER = [
      { id: 'safety', label: '🦺 안전·환경', re: /안전|소방|재난|교통|화재|지진|응급|119|경찰|물재생|환경|탄소|에너지|기상|재활용|생명|건강/i },
      { id: 'science', label: '🤖 과학·디지털', re: /과학|로봇|코딩|디지털|메타버스|4차산업|VR|가상현실|드론|우주|천문|게임|IT|인공지능|전기|발명|모빌리티|자동차|미디어/i },
      { id: 'culture', label: '🏯 전통·문화', re: /전통|역사|한옥|한지|한글|국악|옹기|사찰|음식|김치|막걸리|복식|선비|예절|한복|생활사|판잣집|공예|도자|독도|한문화|문화재/i },
      { id: 'job', label: '🧑‍🍳 직업·어린이', re: /직업|키즈|어린이|금융|뷰티|식품|디자인|놀이터|콘텐츠|홈미디어|유\+|언플러그드|모터스튜디오/i }
    ];
    var TOUR_SUB_CAMP = [
      { id: 'glamp', label: '⛺ 글램핑', re: /글램핑|글램프|글램|사파리텐트|텐트/i },
      { id: 'caravan', label: '🚐 카라반', re: /카라반|캠핑카|캠핑트레일러|트레일러/i },
      { id: 'auto', label: '🚙 오토캠핑', re: /오토캠핑|오토캠/i },
      { id: 'camp', label: '🏕️ 일반야영·캠핑장', re: /야영|캠핑장|캠핑|캠프|캠핑존/i }
    ];
    var TOUR_SUB_CRAFT = [
      { id: 'pottery', label: '🏺 도예·도자기', re: /도예|도자기|도자|세라믹|물레|화병|찻잔|그릇|접시/i },
      { id: 'scent', label: '🕯️ 캔들·향수·비누', re: /캔들|향수|비누|디퓨저|석고|아로마|조향|퍼퓸|밀랍|왁스|방향제|향초|인센스/i },
      { id: 'bake', label: '🍞 베이킹·쿠킹', re: /베이킹|쿠킹|요리|빵|쿠키|케이크|디저트|마카롱|떡|초콜릿|와인|커피|베이커리|브런치|쿠킹클래스|베이킹클래스/i },
      { id: 'craft', label: '🧵 가죽·목공·라탄', re: /가죽|레더|목공|우드|카빙|라탄|대나무|짚|공예|목재|도마|그립톡|키링|키홀더|가방|지갑|우드버닝/i },
      { id: 'metal', label: '💍 반지·액세서리·유리', re: /반지|액세서리|은공예|은점토|금속|유리|스테인드|쥬얼리|목걸이|팔찌|귀걸이|도금|실버|은세공|은가공|은반지|은주얼리/i },
      { id: 'art', label: '🎨 드로잉·플라워', re: /드로잉|플라워|꽃|다꾸|그림|수채화|유화|캘리|서예|미술|테라리움|화훼|프레스|하바리움|보태니컬|염색|퀼트|자수|뜨개|미싱/i }
    ];
    var TOUR_SUB_SPA = [
      { id: 'hot', label: '♨️ 온천·가족탕', re: /온천|온양|유황|탄산|약천|해수|노천|원탕|가족탕|족욕|황토탕|암홍염천|심천|광천수|용천|약수|냉천|석회천/i },
      { id: 'spa', label: '💦 스파·워터스파', re: /스파|SPA|워터파크|아쿠아|테르메|리조트|썬스파|오션스파|힐링스파|스파랜드|스파월드|스파밸리|스파렉스|워터스파|스파텔|스파피아|스파캐슬|스파라스/i },
      { id: 'jjim', label: '🧖 찜질방', re: /찜질|한증|불가마|숯가마|참숯|효소|황토방|해독|편백|건강랜드|힐링랜드|불한증|불맥|땀|건강원|웰빙|숯불|게르마|한증막/i },
      { id: 'sauna', label: '🛁 사우나·목욕탕', re: /사우나|목욕|대중탕|탕$|탕\s|스포렉스|헬스|탕/i }
    ];
    var TOUR_SUB_CFG = {
      '관광지': [
        { id: 'hist', label: '🏛️ 역사유적', sub: ['역사유적', '기념·현충'], emptyRe: /유적|고택|서원|향교|왕릉|성곽|읍성|산성|고분|사적|관아|객사|사당|종묘|궁궐|석탑|마애불|생가|한옥마을|봉수대|옛터/i },
        { id: 'temple', label: '🛕 사찰·종교', sub: ['사찰·종교', '템플스테이'], emptyRe: /(?:사|암|절)$|성당|교회|성원|성지|사찰|선원|법당|템플/i },
        { id: 'sea', label: '🏖️ 해변·섬', sub: ['해변·섬'], re: /해수욕장|해변|비치|해안|갯벌|염전|몽돌|모래|조개|섬|도$|항($|\s|·|\()|포구|선착장|방파제|등대|유람선|낚시|바다|해수|해양|해맞이|해넘이|출렁|노을|일출|일몰|유원지|만$|포$|항구|나루|주상절리|바닷길|매미성|곶$|마리나/i },
        { id: 'mountain', label: '🏞️ 산·계곡·휴양림', sub: ['산·계곡', '휴양림·공원'], emptyRe: /계곡|휴양림|산$|봉$|오름|폭포|숲/i },
        { id: 'green', label: '🌳 공원·호수·생태', sub: ['도시공원', '생태·습지', '식물원·정원', '수목원'], emptyRe: /호수|저수지|댐|습지|생태|연못|폭포|유수지|수원지/i },
        { id: 'village', label: '🌾 체험마을', sub: ['농어촌체험휴양마을', '체험마을', '문화관광마을'], anyRe: /체험마을/i },
        { id: 'mural', label: '🏘️ 마을·벽화길', sub: ['마을·벽화길'], anyRe: /벽화/i },
        { id: 'observ', label: '🔭 전망대·등대', sub: ['전망대·등대'], re: /전망대|등대|전망|스카이워크|스카이파크|스카이밸리|타워|출렁다리|하늘|망대|낙조대|조망|스카이184/i, emptyRe: /전망대|등대|타워|스카이/i },
        { id: 'spa', label: '♨️ 온천·스파·사우나', sub: ['온천·스파', '찜질방·사우나', '목욕탕·사우나'] },
        { id: 'cable', label: '🚡 케이블카·레저', sub: ['레저시설·케이블카'], re: /케이블카|곤도라|모노레일|레일바이크|레일크루즈|루지|코스터|스카이트레일|스카이바이크|짚라인|짚트랙|짚와이어|짚코스터|플라이웨이|패러글라이딩|승마|유람선|크루즈|요트|잠수함|황포돛배|뗏목|ATV|사발이|카트(?!리지)|서핑|카약|래프팅|수상레저|제트스키|스키|썰매|빙상|아이스링크|레저|열차|전동차|울렁다리|구름다리|출렁다리|스카이워크|스카이큐브|거북배|마리나/i, emptyRe: /케이블카|모노레일|레일바이크|루지|짚라인|유람선|요트/i }
      ],
      '문화·박물관': TOUR_SUB_MUSEUM,
      'exhibit': TOUR_SUB_MUSEUM,
      '체험·레포츠': { act: true },
      'activity': { act: true },
      'farm': TOUR_SUB_FARM,
      'zoo': TOUR_SUB_ZOO,
      'water': TOUR_SUB_AQUA,
      'botanical': TOUR_SUB_GARDEN,
      'expcenter': TOUR_SUB_EXPCENTER,
      'camp': TOUR_SUB_CAMP,
      'craft': TOUR_SUB_CRAFT,
      'spa': TOUR_SUB_SPA
    };
    function tourSubFiltersFor(kind) {
      var cfg = TOUR_SUB_CFG[kind];
      if (!cfg) return null;
      if (cfg.act) return TOUR_ACT_FILTERS;
      return [TOUR_SUB_ALL].concat(cfg);
    }
    function tourSubFilterMatch(f, it) {
      if (!f || !it) return false;
      var sub = String(it.sub || '').trim();
      var name = String(it.name || '').trim().toLowerCase();
      var ok = false;
      if (f.sub) {
        if (f.sub.indexOf(sub) >= 0) ok = !f.re || f.re.test(name);
        else if (!sub && f.emptyRe) ok = f.emptyRe.test(name);
      } else if (f.re) {
        ok = f.re.test(name);
      }
      if (!ok && f.anyRe && f.anyRe.test(name)) ok = true;
      return ok;
    }
    function tourSubMatch(kind, id, it) {
      if (!id || id === 'all') return true;
      var cfg = TOUR_SUB_CFG[kind];
      if (!cfg) return true;
      if (cfg.act) return tourActMatch(id, it);
      for (var i = 0; i < cfg.length; i++) {
        if (cfg[i].id === id) return tourSubFilterMatch(cfg[i], it);
      }
      return false;
    }

    /* 📂 놀이터·키즈카페 탭 2단 '세부' 칩(2027-01-01 play1) — '종류' 칩을 골랐을 때만 바로 아래에 코랄 '세부' 행을 펼친다(관광지 TOUR_SUB_CFG와 같은 패턴).
       상태는 state.playSub 하나를 모든 '종류' 칩이 공유한다. 놀이터 데이터에는 tour의 sub 대신 type(시설 유형 설명)이 있어서
       type 목록(tp)·type 정규식(tpRe)·이름 정규식(re) 중 하나라도 걸리면 그 갈래로 보고, 위에서부터 먼저 걸리는 한 갈래에만 넣는다(겹치지 않는 분할).
       마지막 갈래는 규칙이 없는 포괄(나머지 전부)이라 갈래별 개수 합이 '종류' 칸 수와 항상 같다. 이름 정규식은 이름을 소문자로 바꿔 /i 로 검사한다.
       · 공공 놀이터: 실내 어린이놀이터 · 자연휴양림·야영장 · 하천·물놀이 · 도로휴게·유원지 · 어린이공원·도시공원(포괄)
       · 실내 키즈카페: 공동육아·육아지원 · 공공형·서울형 키즈카페 · 키즈풀·워터·수영장 · 트램폴린·점핑 · 무인·파티룸 · 드로잉·미술·슬라임 · 대형·일반 키즈카페(포괄)
       · 체험형 놀이공간: 유아숲·정원·수목원 · 장난감도서관·유아교육 · 박물관·도서관·체험관 · 수영·스포츠·놀이체험(포괄) */
    var PLAY_SUB_ALL = { id: 'all', label: '전체' };
    var PLAY_SUB_CFG = {
      '공공 놀이터': [
        { id: 'indoor', label: '🏠 실내 어린이놀이터', tp: ['공공 어린이놀이터 (도시공원) (실내)', '야영장 어린이놀이시설 (실내)', '자연휴양림 어린이놀이시설 (실내)', '도로휴게시설 어린이놀이터 (실내)'] },
        { id: 'forest', label: '🌲 자연휴양림·야영장', tp: ['야영장 어린이놀이시설', '자연휴양림 어린이놀이시설'] },
        { id: 'water', label: '💧 하천·물놀이', tp: ['하천·물놀이 어린이놀이터'] },
        { id: 'rest', label: '🛣️ 도로휴게·유원지', tp: ['도로휴게시설 어린이놀이터', '유원지 어린이놀이시설'] },
        { id: 'park', label: '🛝 어린이공원·도시공원' }
      ],
      '실내 키즈카페': [
        { id: 'care', label: '🧸 공동육아·육아지원', tpRe: /공동육아나눔터|육아종합지원센터|아이사랑꿈터/i },
        { id: 'pub', label: '🏛️ 공공형·서울형 키즈카페', tpRe: /^(?:서울형 키즈카페|공공 실내 키즈카페|공공 실내놀이터|공공 실내 놀이터|공공 실내놀이체험실|공공형 실내놀이터|공공형 실내|공항 키즈존)/i },
        { id: 'water', label: '🏊 키즈풀·워터·수영장', re: /키즈풀|워터|수영|물놀이|아쿠아|풀장/i },
        { id: 'trampo', label: '🤸 트램폴린·점핑', tp: ['민간 실내 키즈카페 (방방·바운스)'], re: /트램폴린|점핑|방방|바운스|에어바운스|점프/i },
        { id: 'party', label: '🤫 무인·파티룸', tp: ['민간 실내 키즈카페 (키즈파티룸)', '민간 실내 키즈카페 (프라이빗 키즈룸·공간대여)', '민간 실내 키즈카페 (시골집 놀이 공간대여)'], re: /무인|파티룸|프라이빗|대관|공간\s*대여/i },
        { id: 'art', label: '🎨 드로잉·미술·슬라임', re: /드로잉|미술|슬라임|촉감|밀가루|오감|블록|블럭|레고|클레이|도예|공예|베이킹|쿠킹|요리|비즈|소마|원목|퍼즐/i },
        { id: 'general', label: '🏰 대형·일반 키즈카페' }
      ],
      '체험형 놀이공간': [
        { id: 'forest', label: '🌲 유아숲·정원·수목원', tp: ['유아숲체험원 (숲 놀이터)', '유아숲체험원 어린이놀이터 (기찬자연휴양림)', '어린이 숲체험 놀이터 (공공)', '자연체험 놀이터 (가창힐링하우스)', '정원', '수목원', '어린이 환경생태교육관 (공공)'] },
        { id: 'toy', label: '🧸 장난감도서관·유아교육', tp: ['공공 장난감도서관', '유아교육진흥원 놀이공간', '유아체험센터 (놀밥)', '공공 유아 체험교육원 (충남교육청)'], re: /장난감도서관|유아교육진흥원|유아체험센터/i },
        { id: 'edu', label: '🏛️ 박물관·도서관·체험관', tp: ['박물관 어린이 놀이공간', '공공도서관 어린이 놀이공간', '과학관 어린이 놀이공간', '부산 어린이 복합문화공간 (들락날락)', '체험형 놀이센터', '어린이 체험관'], tpRe: /박물관|도서관|과학관|체험관|체험장|체험교육|교육관|전시|독도|선거|한글|직업|안전|소리|역사|환경 ?체험|식품|건강|교통|학습관|라운지|복합문화|문화예술|평화공원|체험 ?공간|체험공간|창의|4·3|학습놀이터|동화체험/i },
        { id: 'active', label: '🏊 수영·스포츠·놀이체험' }
      ]
    };
    function playSubFiltersFor(kind) {
      var cfg = PLAY_SUB_CFG[kind];
      if (!cfg) return null;
      return [PLAY_SUB_ALL].concat(cfg);
    }
    function playSubBranchMatch(f, it) {
      if (!f || !it) return false;
      if (!f.tp && !f.tpRe && !f.re) return true;   /* 규칙 없는 마지막 갈래 = 나머지 전부 */
      var tp = String(it.type || '').trim();
      var name = String(it.name || '').trim().toLowerCase();
      if (f.tp && f.tp.indexOf(tp) >= 0) return true;
      if (f.tpRe && f.tpRe.test(tp)) return true;
      if (f.re && f.re.test(name)) return true;
      return false;
    }
    function playSubMatch(kind, id, it) {
      if (!id || id === 'all') return true;
      var cfg = PLAY_SUB_CFG[kind];
      if (!cfg) return true;
      for (var i = 0; i < cfg.length; i++) {
        if (playSubBranchMatch(cfg[i], it)) return cfg[i].id === id;
      }
      return false;
    }
    /* 🎡 놀이공원·테마파크 — TourAPI의 sub '테마파크'에는 천문대·동물원·휴양림·농촌체험장까지 섞여 있어서 sub가 아니라 이름으로 판정한다(2026-12-29).
       이름에 테마파크·놀이공원·놀이동산·어뮤즈먼트가 있거나 아래 주요 놀이공원 브랜드면 잡고,
       다른 구분(스파·동물원·식물원·캠핑·눈썰매·박물관·체험관)이나 분점(~점)·카페·식당·숙박·주차장·키즈카페 이름은 뺀다.
       작은 놀이공원·유원지도 포함(2026-12-29): 서울어린이대공원(놀이동산)·용마랜드·가평 꿈의동산·제주 산방산랜드·제부도 제부랜드·진주레일바이크놀이공원.
       진주레일바이크놀이공원은 이름·구분에 '레일바이크'가 있어 제외 규칙에 걸리므로 아래 FORCE로 먼저 통과시킨다. */
    var TOUR_THEMEPARK_RE = /테마파크|놀이공원|놀이동산|어뮤즈먼트|서울랜드|에버랜드|롯데월드|레고랜드|이월드|경주월드|오월드|오-월드|패밀리랜드|로봇랜드|청주랜드|금오랜드|육림랜드|드림랜드|두리랜드|평화랜드|산정랜드|마이랜드|월미짱랜드|수성랜드|스파크랜드|파크\s*랜드|조이월드|새만금어린이랜드|태산패밀리파크|가야랜드|당항포랜드|서울어린이대공원|용마랜드|꿈의동산|산방산랜드|제부랜드|진주레일바이크놀이공원/;
    var TOUR_THEMEPARK_FORCE_RE = /진주레일바이크놀이공원/;
    var TOUR_THEMEPARK_EXCLUDE_RE = /점$|지점|몰점|선굴|오션플라잉|사격|모노레일|속리산|스피드웨이|83타워|타워|아이스|눈썰매|빙어|스노우|비치|카라반|캠핑|야영|글램핑|농원|농촌|농업|딸기|파머스마켓|스포츠|요가|반려동물|어린이체험관|어린이회관|회관|머드관|스케이트|안전|연꽃|무궁화|정원|수목원|식물원|동물원|사파리|곤충|분재|야생화|치킨|알로에|사과|휴양|솔바람|두루미|바다향기|에코팜|미디어|힐링|명상|피싱|카트|루지|레일바이크|국보|해양생물|신재생|에너지|무주|한방|초락당|별주부전|밀리터리|해상|고하도|서희|시아|아르티스|하이브|포시즌|포프|율암|온천|숯가마|사우나|찜질|목욕|워터|아쿠아|키즈|플레이|점프|트램폴린|클라이밍|방탈출|오락|게임|볼링|VR|카페|식당|베이커리|호텔|모텔|펜션|주차장|기념품|마트|편의점|병원|약국|미용|용품|유치원|애견|강아지|댕댕|반려|고양이|파충류|토끼|수달|미어캣|버드|알파카|목장|체험농장|원데이|공방|레저테마파크|책|도서관|스파랜드|스파월드/;
    var TOUR_THEMEPARK_BADTYPE_RE = /^(문화·박물관|생활서비스)|찜질방|사우나|목욕탕|온천·스파|워터파크$|아쿠아리움|동물원$|식물원|수목원$|휴양림·공원|캠핑장$|글램핑|카라반|눈썰매|아이스링크|오락실|게임장|방탈출|볼링|레일바이크|루지$|짚라인|수상레저|전망대|등대$|공방·원데이|체험농장$|파충류|애견|고양이카페|승마|사격|낚시터|항공레저|스키$|모노레일|스포츠시설|전시관|미술관|박물관|문화센터|복지관|도서관|체육·청소년|전통체험관/;
    var TOUR_ZOO_RE = /동물원|동물카페|동물 카페|파충류|고양이|반려동물|먹이체험|동물체험/;
    var TOUR_WATER_RE = /아쿠아|워터파크|물놀이|스파|온천/;
    var TOUR_BOTANICAL_RE = /수목원|식물원|정원|화수목|숲속|생태원|식물/;
    function tourThemeText(it) {
      return String([it && it.name, it && it.ttype, it && it.sub].join(' '));
    }
    function tourThemeMatch(id, it) {
      if (!it) return false;
      if (id === 'farm') return !!it.farm;
      if (id === 'camp') return !!it.camp;
      if (id === 'craft') return !!it.craft;
      if (id === 'exhibit') return !!it.exhibit;
      if (id === 'activity') return !!it.activity;
      if (id === 'spa') return !!it.spa;
      /* 🐶 애견카페 · 🏨 애견호텔 — 새 플래그만 본다(기존 zoo·animal 분류는 건드리지 않음). */
      if (id === 'dogcafe') return it.dogcafe === true;
      if (id === 'doghotel') return it.doghotel === true;
      /* 🎡 놀이공원·테마파크 — 이름으로만 판정한다(위 TOUR_THEMEPARK_* 주석 참고). */
      if (id === 'themepark') {
        var tpName = String(it.name || '').trim();
        if (TOUR_THEMEPARK_FORCE_RE.test(tpName)) return true;
        if (!TOUR_THEMEPARK_RE.test(tpName)) return false;
        if (TOUR_THEMEPARK_EXCLUDE_RE.test(tpName)) return false;
        if (TOUR_THEMEPARK_BADTYPE_RE.test(String(it.ttype || '') + '|' + String(it.sub || ''))) return false;
        return true;
      }
      var txt = tourThemeText(it);
      var explicitAnimal = (it.zoo === true || it.water === true);
      var explicitGarden = (it.botanical === true || it.expcenter === true);
      if (id === 'zoo') {
        if (explicitAnimal) return it.zoo === true;
        return !!it.animal && !TOUR_WATER_RE.test(txt) && TOUR_ZOO_RE.test(txt);
      }
      if (id === 'water') {
        if (explicitAnimal) return it.water === true;
        return !!it.animal && TOUR_WATER_RE.test(txt);
      }
      if (id === 'botanical') {
        if (explicitGarden) return it.botanical === true;
        return !!it.garden && TOUR_BOTANICAL_RE.test(txt);
      }
      if (id === 'expcenter') {
        if (explicitGarden) return it.expcenter === true;
        return !!it.garden && !TOUR_BOTANICAL_RE.test(txt);
      }
      return false;
    }
    function tourThemeFiltersFor(tab) {
      var items = (tab && tab.items) || [];
      var out = [];
      for (var i = 0; i < TOUR_THEME_FILTERS.length; i++) {
        var f = TOUR_THEME_FILTERS[i];
        for (var j = 0; j < items.length; j++) {
          if (tourIsPetOnly(items[j])) continue;
          if (tourThemeMatch(f.id, items[j])) { out.push({ id: f.id, label: f.label }); break; }
        }
      }
      return out;
    }
    function tourKindMatch(id, it) {
      if (!id || id === 'all') return true;
      if (TOUR_THEME_IDS[id]) return tourThemeMatch(id, it);
      return !!(it && it.ttype === id);
    }
    /* 🎟 마이리얼트립 제휴 바 — 관광지(#tour)·축제·공연(#festival) 탭에만.
       링크는 제휴사가 발급한 단축 링크를 그대로 쓴다(임의로 바꾸거나 만들지 않는다).
       테마 칩에 따라 색·문구가 바로 바뀌는 골드박스풍 슬림 배너. 새 테마(activity·spa·studio 등)는
       MRT_THEME_META에 한 줄만 추가하면 되고, 테마별 제휴 링크가 오면 같은 줄에 url을 넣으면 된다. */
    var MYREALTRIP_URL = 'https://myrealt.rip/1K6Xw1e';
    var MRT_THEME_META = {
      all:       { emoji: '🎟️', title: '전국 체험·티켓·투어 특가',   cta: '최저가 보기 →', from: '#2563EB', to: '#4338CA', ink: '#3730A3' },
      farm:      { emoji: '🍓', title: '딸기·체험농장 최저가 예약',  cta: '최저가 보기 →', from: '#E11D48', to: '#9D174D', ink: '#9D174D' },
      zoo:       { emoji: '🐾', title: '동물원·테마파크 할인권',     cta: '최저가 보기 →', from: '#059669', to: '#0F766E', ink: '#0F766E' },
      water:     { emoji: '🐬', title: '아쿠아리움·워터파크 특가',   cta: '최저가 보기 →', from: '#0891B2', to: '#0369A1', ink: '#075985' },
      botanical: { emoji: '🌿', title: '수목원·식물원 입장권 특가',  cta: '최저가 보기 →', from: '#4D7C0F', to: '#166534', ink: '#166534' },
      expcenter: { emoji: '🏛', title: '전시·체험 티켓 최저가',      cta: '최저가 보기 →', from: '#B45309', to: '#6D28D9', ink: '#5B21B6' },
      camp:      { emoji: '⛺', title: '캠핑·글램핑·카라반 최저가',  cta: '최저가 보기 →', from: '#65A30D', to: '#166534', ink: '#166534' },
      craft:     { emoji: '🎨', title: '공방·원데이클래스 예약',     cta: '최저가 보기 →', from: '#DB2777', to: '#7C3AED', ink: '#7C3AED' },
      exhibit:   { emoji: '🏛️', title: '박물관·미술관 입장권 특가', cta: '최저가 보기 →', from: '#7C3AED', to: '#4338CA', ink: '#4338CA' },
      activity:  { emoji: '🎢', title: '액티비티·레저 티켓 특가',   cta: '최저가 보기 →', from: '#F97316', to: '#E11D48', ink: '#C2410C' },
      spa:       { emoji: '♨️', title: '온천·스파·찜질방 특가',      cta: '최저가 보기 →', from: '#F59E0B', to: '#B45309', ink: '#92400E' },
      studio:    { emoji: '📸', title: '가족·커플 스냅촬영 특가',    cta: '최저가 보기 →', from: '#FB7185', to: '#E11D48', ink: '#BE123C' },
      festival:  { emoji: '❄️', title: '겨울 스키·눈놀이·투어 특가', cta: '최저가 보기 →', from: '#2563EB', to: '#312E81', ink: '#312E81' }
      /* 예) activity: { emoji: '🎯', title: '실내 활동·방탈출 특가', cta: '최저가 보기 →', from: '#DB2777', to: '#7C3AED', ink: '#7C3AED', url: 'https://myrealt.rip/...' } */
    };
    /* 🏨 숙소·호텔 제휴 동반 바 — 마이리얼트립 배너 바로 아래, 고지문 위에 붙는 트립닷컴 로열블루 슬림 한 줄.
       승인된 제휴 링크는 한 글자도 바꾸지 않고 그대로 쓴다.
       아고다 등 새 제휴사가 승인되면 STAY_PARTNERS 배열에 한 줄만 추가하면 오른쪽에 나란히 붙는다. */
    var STAY_BAR_LABEL = '🏨 근처 숙소·호텔 특가 비교';
    var STAY_PARTNERS = [
      { id: 'trip', name: '트립닷컴 최저가 →', label: '트립닷컴 숙소·호텔 최저가 확인 (새 창)', url: 'https://www.trip.com/t/SR7EB2rFhX2' }
      /* 예) { id: 'agoda', name: '아고다 최저가 →', label: '아고다 숙소 최저가 확인 (새 창)', url: 'https://...' } */
    ];
    var AFFILIATE_DISCLOSURE = '※ 마이리얼트립·트립닷컴 파트너스 활동의 일환으로 일정 수수료를 제공받을 수 있습니다.';
    function stayBarHtml() {
      var btns = '';
      for (var i = 0; i < STAY_PARTNERS.length; i++) {
        var p = STAY_PARTNERS[i];
        btns += '<a class="stay-bar-cta" data-stay-partner="' + esc(p.id) + '" href="' + esc(p.url) + '"' +
          ' target="_blank" rel="noopener noreferrer sponsored" aria-label="' + esc(p.label) + '">' + esc(p.name) + '</a>';
      }
      return '<div class="stay-bar" data-stay-bar="1">' +
        '<span class="stay-bar-copy">' + esc(STAY_BAR_LABEL) + '</span>' +
        '<span class="stay-bar-actions">' + btns + '</span>' +
      '</div>';
    }
    /* 🧳 하단 슬림 여행 제휴 바 — 지역 페이지 목록 끝(더 보기 아래)·푸터 위 (2026-12-25).
       승인된 마이리얼트립·트립닷컴 링크를 그대로 쓴다. 아고다 등이 승인되면
       STAY_PARTNERS 배열에 한 줄만 추가하면 트립닷컴 옆에 나란히 붙는다. */
    function bottomAffiliateHtml() {
      var btns = '<a class="bottom-aff-btn is-mrt" href="' + esc(MYREALTRIP_URL) + '"' +
        ' target="_blank" rel="noopener noreferrer sponsored" aria-label="마이리얼트립 여행·체험 특가 확인 (새 창)">마이리얼트립 특가 →</a>';
      for (var i = 0; i < STAY_PARTNERS.length; i++) {
        var p = STAY_PARTNERS[i];
        btns += '<a class="bottom-aff-btn is-stay" data-stay-partner="' + esc(p.id) + '" href="' + esc(p.url) + '"' +
          ' target="_blank" rel="noopener noreferrer sponsored" aria-label="' + esc(p.label) + '">트립닷컴 숙소 →</a>';
      }
      return '<div class="bottom-aff" data-bottom-affiliate="1">' +
        '<div class="bottom-aff-row">' +
          '<span class="bottom-aff-label">🧳 여행·숙소 특가</span>' +
          '<span class="bottom-aff-actions">' + btns + '</span>' +
        '</div>' +
        '<p class="bottom-aff-note">' + esc(AFFILIATE_DISCLOSURE) + '</p>' +
      '</div>';
    }
    function initBottomAffiliate() {
      var el = document.getElementById('bottomAffiliate');
      if (el) el.innerHTML = bottomAffiliateHtml();
    }
    function mrtPad2(n) { return (n < 10 ? '0' : '') + n; }
    /* 현재 시각(한국 시간) HH:MM:SS — 카운트다운이 아니라 실제 시계. */
    function mrtClockText() {
      var n = nowSeoul();
      return mrtPad2(n.getHours()) + ':' + mrtPad2(n.getMinutes()) + ':' + mrtPad2(n.getSeconds());
    }
    /* 시계 타이머는 배너가 떠 있을 때만 도는 setInterval 하나뿐. 배너가 사라지면 스스로 멈춘다. */
    var mrtClockTimer = null;
    function updateMrtClocks() {
      var nodes = document.querySelectorAll('[data-mrt-clock]');
      if (!nodes.length) return false;
      var txt = mrtClockText();
      for (var i = 0; i < nodes.length; i++) nodes[i].textContent = txt;
      return true;
    }
    function ensureMrtClock() {
      if (!updateMrtClocks()) return;
      if (mrtClockTimer) return;
      mrtClockTimer = window.setInterval(function () {
        if (!updateMrtClocks()) {
          window.clearInterval(mrtClockTimer);
          mrtClockTimer = null;
        }
      }, 1000);
    }
    function mrtThemeKeyFor(kind) {
      if (kind === 'festival') return 'festival';
      if (kind === 'tour' && state.tourKind && MRT_THEME_META[state.tourKind]) return state.tourKind;
      return 'all';
    }
    function tourAffiliateHtml(themeKey) {
      var key = (themeKey && MRT_THEME_META[themeKey]) ? themeKey : 'all';
      var meta = MRT_THEME_META[key];
      var url = meta.url || MYREALTRIP_URL;
      return '<div class="mt-cta" data-mrt-theme="' + key + '">' +
        '<a class="mt-cta-bar" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer sponsored"' +
          ' style="--mrt-from:' + meta.from + ';--mrt-to:' + meta.to + ';--mrt-ink:' + meta.ink + '"' +
          ' aria-label="마이리얼트립 ' + esc(meta.title) + ' — 최저가 확인 (새 창)">' +
          '<span class="mt-cta-copy">' +
            '<span class="mt-cta-clock" role="timer" aria-label="현재 시각 (한국 시간)">🕒 <span data-mrt-clock>' + mrtClockText() + '</span><small>현재</small></span>' +
            '<span class="mt-cta-text"><span class="mt-cta-emoji" aria-hidden="true">' + meta.emoji + '</span> ' + esc(meta.title) + '</span>' +
          '</span>' +
          '<span class="mt-cta-cta">' + esc(meta.cta) + '</span>' +
        '</a>' +
        stayBarHtml() +
        '<p class="mt-cta-disclosure">' + esc(AFFILIATE_DISCLOSURE) + '</p>' +
      '</div>';
    }
    function tourHasInfant(item) {
      var inf = item && item.inf;
      return !!(inf && (inf.stroller || inf.lactationroom || inf.babysparechair || inf.infantsfamilyetc));
    }
    function tourInfText(item) {
      var inf = (item && item.inf) || {};
      var parts = [];
      if (inf.stroller) parts.push('유모차 대여 ' + inf.stroller);
      if (inf.lactationroom) parts.push('수유실 ' + inf.lactationroom);
      if (inf.babysparechair) parts.push('유아용 보조의자 ' + inf.babysparechair);
      if (inf.infantsfamilyetc) parts.push('영유아 편의 ' + inf.infantsfamilyetc);
      return parts.join(' ');
    }
    /* korean.visitkorea.or.kr 이 2026-12 UUID cotid로 이전해서, 숫자 contentid(?cotid=12345)
       상세 주소는 404가 떠요. 숫자 cotid에는 버튼을 만들지 않고, 새 형식(비숫자) cotid만 링크를 남겨요. */
    function tourGuideUrl(item) {
      var cid = String((item && item.cid) || '').trim();
      if (!cid || /^\d+$/.test(cid)) return '';
      return 'https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid=' + encodeURIComponent(cid);
    }
    function tourHay(item) {
      return normalize([item.name, item.ttype, item.sub, item.district, item.address, item.intro, item.fac, item.phone,
        item.hours || '',
        item.farm ? '체험농장 딸기체험 목장 농촌체험 수확체험' : '',
        (item.animal || item.zoo || item.water) ? '동물원 아쿠아리움 워터파크' : '',
        (item.garden || item.botanical || item.expcenter) ? '수목원 식물원 체험관' : '',
        item.camp ? '캠핑 캠핑장 글램핑 카라반 야영장 오토캠핑 캠프장 차박' : '',
        item.craft ? '공방 원데이 원데이클래스 도자기 도예 가죽 향수 캔들 베이킹 쿠킹 목공 은공예 반지 플라워 유리공방 체험' : '',
        item.exhibit ? '박물관 미술관 전시관 과학관 기념관 역사관 문학관 갤러리 전시' : '',
        item.activity ? '액티비티 레저 카트 루지 짚코스터 레일바이크 스카이바이크 케이블카 모노레일 승마 승마장 경마공원 짚라인 짚트랙 번지점프 패러글라이딩 ATV 사발이 눈썰매 스키 아이스링크 서핑 카약 수상레저 갯벌체험 해루질 요트 유람선 낚시터 클라이밍 암벽 방탈출 볼링 보드게임 VR 오락실 양궁 사격' : '',
        item.spa ? '온천 스파 찜질방 사우나 목욕탕 불가마' : '',
        item.dogcafe ? '애견카페 강아지카페 애견동반카페 반려견카페 댕댕카페 도그카페 멍카페' : '',
        item.doghotel ? '애견호텔 강아지호텔 반려동물호텔 애견유치원 강아지유치원 펫호텔 애견펜션 애견리조트' : '',
        item.grooming ? '애견미용 강아지미용 반려견미용 애견미용실 펫살롱 그루밍 미용실' : '',
        item.supplies ? '애견용품 강아지용품 반려동물용품 펫샵 애견샵 애견사료 애완용품' : '',
        tourIsCatCafe(item) ? '고양이카페 고양이 냥이 냥냥 캣카페 유기묘 집사' : '',
        tourGuideUrl(item) ? '대한민국 구석구석' : '', tourInfText(item), (item.acc || []).join(' ')].join(' '));
    }
    function tourCardHtml(item) {
      var inf = (item && item.inf) || {};
      var acc = item.acc || [];
      var isApi = item.src === 'tourapi';
      var isNaver = item.src === 'naver';
      var infRows = [
        inf.stroller ? ['유모차', inf.stroller] : null,
        inf.lactationroom ? ['수유실', inf.lactationroom] : null,
        inf.babysparechair ? ['유아용 보조의자', inf.babysparechair] : null,
        inf.infantsfamilyetc ? ['영유아 편의', inf.infantsfamilyetc] : null
      ];
      /* 주차·시설·문의 — 데이터에 실제로 있는 것만 한 줄씩. '주차 정보 확인 필요' 같은 빈 문구는 넣지 않는다. */
      var parkingFact = item.parkingNote
        ? ['주차', item.parkingNote]
        : ((item.parking && !isApi && !isNaver) ? ['주차', '주차 가능 ' + Number(item.parking).toLocaleString('ko-KR') + '대'] : null);
      var detailFactsHtml = factRowsHtml([
        visitorScoreFact(item),
        parkingFact,
        item.fac ? ['시설', item.fac] : null,
        item.phone ? ['문의', item.phone] : null
      ]);
      var meta = item.district + ' · ' + item.ttype + (item.sub ? ' · ' + item.sub : '');
      var themeBadge = '';
      /* 🐶 애견카페 · 🏨 애견호텔 — 기존 🐾 동물원·동물카페와 별도 칩. 둘 다 하는 곳은 배지 두 개. */
      if (tourThemeMatch('dogcafe', item)) themeBadge += '<span class="data-badge is-dogcafe">🐶 애견카페</span>';
      if (tourThemeMatch('doghotel', item)) themeBadge += '<span class="data-badge is-doghotel">🏨 애견호텔</span>';
      if (!themeBadge) {
        /* 🎡 놀이공원·테마파크가 있으면 다른 테마 배지보다 먼저 보여 준다(에버랜드·오월드처럼 동물원 플래그가 같이 있는 곳도 🎡로). */
        if (tourThemeMatch('themepark', item)) themeBadge = '<span class="data-badge is-activity">🎡 놀이공원·테마파크</span>';
        else if (tourThemeMatch('farm', item)) themeBadge = '<span class="data-badge is-farm">🌾 체험농장·목장</span>';
        else if (tourThemeMatch('zoo', item)) themeBadge = '<span class="data-badge is-zoo">🐾 동물원·동물카페</span>';
        else if (tourThemeMatch('water', item)) themeBadge = '<span class="data-badge is-water">🐬 아쿠아·워터파크</span>';
        else if (tourThemeMatch('botanical', item)) themeBadge = '<span class="data-badge is-botanical">🌿 수목원·식물원</span>';
        else if (tourThemeMatch('exhibit', item)) themeBadge = '<span class="data-badge is-exhibit">🏛️ 전시·박물관</span>';
        else if (tourThemeMatch('camp', item)) themeBadge = '<span class="data-badge is-camp">⛺ 캠핑·글램핑</span>';
        else if (tourThemeMatch('craft', item)) themeBadge = '<span class="data-badge is-craft">🎨 공방·원데이</span>';
        else if (tourThemeMatch('expcenter', item)) themeBadge = '<span class="data-badge is-expcenter">🏛 체험관</span>';
        else if (tourThemeMatch('activity', item)) themeBadge = '<span class="data-badge is-activity">🎢 액티비티</span>';
        else if (tourThemeMatch('spa', item)) themeBadge = '<span class="data-badge is-spa">♨️ 온천·스파·찜질방</span>';
      }
      var badges = '<span class="data-badge is-real">' + esc(item.ttype) + '</span>' + themeBadge +
        (tourHasInfant(item) ? '<span class="data-badge is-infant">👶 영유아 편의</span>' : '') +
        (acc.length ? '<span class="data-badge is-access">♿ 무장애</span>' : '');
      /* 운영시간·입장료는 '더보기 ▾' 안에 두고, 접힌 카드에는 후기 한 줄 + 위치만 보여 준다.
         데이터가 없으면 빈 안내 박스 자체를 넣지 않는다. */
      var priceText = item.hours || item.fee || item.admission || '';
      var priceLine = priceText
        ? '<p class="price-line">' + esc(priceText) + '</p>'
        : '';
      var photo = item.img ? '<img class="tour-photo" src="' + esc(item.img) + '" alt="" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' : '';
      var infHtml = infRows.filter(Boolean).length
        ? '<div class="tour-inf"><p class="tour-inf-title">👶 영유아 편의 정보</p><dl class="info-list">' + factRowsHtml(infRows) + '</dl></div>'
        : '';
      var accHtml = acc.length ? '<p class="tour-access">♿ 무장애 편의: ' + esc(acc.join(' · ')) + '</p>' : '';
      var guideUrl = tourGuideUrl(item);
      var guideLink = guideUrl
        ? '<div class="card-actions"><a class="btn btn-outline btn-tour-guide" href="' + esc(guideUrl) + '">🏞️ 대한민국 구석구석에서 보기</a></div>'
        : '';
      var saveRow = cardSaveRow('tour', item, item.ttype || '관광지');
      /* 접힌 카드: 후기 한 줄 + 위치.
         펼치면 사진·소개·운영시간·후기·영유아/무장애 편의·주차·시설·문의·구석구석 링크·주변 주차장. */
      var tourSummary = cardSummaryHtml('', item.address, '', reviewSummaryHtml(item));
      var tourDetail =
        photo +
        (item.intro ? '<p class="card-desc">' + esc(item.intro) + '</p>' : '') +
        priceLine +
        infHtml +
        (detailFactsHtml ? '<dl class="info-list">' + detailFactsHtml + '</dl>' : '') +
        accHtml +
        guideLink +
        nearbyParkingHtml(item);
      return '<article class="info-card is-tour' + visitedClass('tour', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(meta) + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        cardFoldHtml(tourSummary, tourDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    function renderTour(tabDef, q) {
      var tab = data.tabs.tour || {};
      var items = (tab.items || []).filter(function (item) {
        if (tourIsPetOnly(item)) return false;
        if (!districtMatch(item)) return false;
        if (!tourKindMatch(state.tourKind, item)) return false;
        if (!tourSubMatch(state.tourKind, state.tourSub, item)) return false;
        if (state.tourInfant === 'inf' && !tourHasInfant(item)) return false;
        return matchHay(tourHay(item), q);
      });
      /* ↕️ 리뷰 정렬(rs1): 기본순(기본) · 합산순 · 블로그순 · 방문자순 */
      items = reviewSortItems(items, state.tourSort);
      items = orderByNear(items);
      items = visitedLast(items, 'tour');
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');
      var tourBanner = tourAffiliateHtml(mrtThemeKeyFor('tour'));
      if (!items.length) {
        resultArea.innerHTML = tourBanner + emptyStateHtml(tab.emptyText || '검색어나 필터를 바꿔 다시 찾아보세요.');
        ensureMrtClock();
        return;
      }
      resultArea.innerHTML = tourBanner +
        listGridHtml(items, function (it) { return tourCardHtml(it); }, '곳');
      ensureMrtClock();
    }

    /* ----- 🎉 축제·공연 탭 (축제: 한국관광공사 TourAPI searchFestival2 · 공연·아동공연: KOPIS 공연예술통합전산망) ----- */
    function festivalPad2(n) { return (n < 10 ? '0' : '') + n; }
    function festivalToday() {
      var n = nowSeoul();
      return {
        ymd: '' + n.getFullYear() + festivalPad2(n.getMonth() + 1) + festivalPad2(n.getDate()),
        year: n.getFullYear(),
        month: n.getMonth() + 1
      };
    }
    /* 오늘(한국 시간) 기준 상태: ongoing(진행 중) · upcoming(예정) · ended(종료) */
    function festivalStatus(item, today) {
      var s = String(item.start || ''), e = String(item.end || '');
      if (e && today.ymd > e) return 'ended';
      if (s && today.ymd < s) return 'upcoming';
      return 'ongoing';
    }
    /* 오늘 이후 그 행사가 열리는 '월' 목록(월 숫자). 예: 12/31~1/1 → [12, 1]
       상설·오픈런처럼 끝 날짜가 멀리 있는 공연(예: 2027-12-31)까지 월 칩을 다펼으면
       12개월치가 수줄로 넘쳐서, 오늘부터 4개월(공연 정보가 채워진 약 3개월 창 너머 살짝)까지만 본다. */
    function festivalMonths(item, today) {
      var s = String(item.start || ''), e = String(item.end || '');
      if (!/^\d{8}$/.test(s) || !/^\d{8}$/.test(e)) return [];
      var sy = Number(s.slice(0, 4)), sm = Number(s.slice(4, 6));
      var ey = Number(e.slice(0, 4)), em = Number(e.slice(4, 6));
      if (today.ymd > s) { sy = today.year; sm = today.month; }
      var out = [], y = sy, m = sm;
      for (var i = 0; i < 4 && (y < ey || (y === ey && m <= em)); i++) {
        out.push(m);
        m += 1;
        if (m > 12) { m = 1; y += 1; }
      }
      return out;
    }
    /* 월 칩 정렬: 이번 달(12월)을 기준으로 12월 → 1월 → … 순환 */
    function festivalMonthOrder(m, today) {
      return (m - today.month + 12) % 12;
    }
    function festivalPeriodText(item) {
      function fmt(v) {
        v = String(v || '');
        return v.length === 8 ? v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8) : v;
      }
      var s = fmt(item.start), e = fmt(item.end);
      if (!s && !e) return '';
      if (s === e) return s;
      return s + ' ~ ' + e;
    }
    /* 구분: festival(축제·TourAPI) · kids(아동공연·KOPIS kidstate=Y) · perf(공연·KOPIS) */
    function festivalKindOf(item) {
      if (item.kind === 'kids' || item.isKids) return 'kids';
      if (item.kind === 'perf') return 'perf';
      return 'festival';
    }
    var FEST_KIND_LABEL = { festival: '🎉 축제', kids: '👶 아동공연', perf: '🎭 공연' };
    function festivalHay(item) {
      var fk = festivalKindOf(item);
      return normalize([
        item.name, item.district, item.sigungu, item.address, item.place, item.venue, item.genre, item.state,
        item.time, item.fee, item.age, item.runtime, item.host, item.intro,
        item.phone, '축제 공연 행사',
        fk === 'kids' ? '아동공연 어린이 유아 키즈' : (fk === 'perf' ? '공연 공연장' : '축제'),
        item.start, item.end
      ].join(' '));
    }
    function festivalSortCmp(a, b, today) {
      var sa = festivalStatus(a, today), sb = festivalStatus(b, today);
      if (sa !== sb) return sa === 'ongoing' ? -1 : 1;
      if (sa === 'ongoing') {
        return String(a.end).localeCompare(String(b.end)) || String(a.name).localeCompare(String(b.name));
      }
      return String(a.start).localeCompare(String(b.start)) || String(a.end).localeCompare(String(b.end));
    }
    /* 지도·주변 주차장·찜 지도 링크는 공연 이름이 아니라 공연장(venue) 기준으로 찾는다. */
    function festivalMapItem(item) {
      if (festivalKindOf(item) === 'festival') return item;
      return {
        name: item.venue || item.place || item.name,
        district: item.district || '',
        address: item.address || '',
        lat: item.lat,
        lng: item.lng,
        naverPlaceId: item.naverPlaceId
      };
    }
    function festivalCardHtml(item, today) {
      var st = festivalStatus(item, today);
      var months = festivalMonths(item, today);
      var monthLabel = months.map(function (m) { return m + '월'; }).join('·');
      var fk = festivalKindOf(item);
      var kindLabel = FEST_KIND_LABEL[fk];
      var statusBadge = st === 'ongoing'
        ? '<span class="data-badge is-fest-ongoing">🟢 진행 중</span>'
        : (st === 'upcoming' ? '<span class="data-badge is-fest-upcoming">📅 예정</span>' : '<span class="data-badge">종료</span>');
      var badges = statusBadge +
        (monthLabel ? '<span class="data-badge is-fest-month">' + esc(monthLabel) + '</span>' : '');
      var poster = item.img || item.poster || '';
      var isPoster = !item.img && !!item.poster;
      var photoHtml = '<div class="festival-photo-wrap' + (isPoster ? ' is-poster' : '') + '">' +
        '<span class="festival-photo-fallback" aria-hidden="true">' + (fk === 'festival' ? '🎉' : '🎭') + '</span>' +
        (poster
          ? '<img class="festival-photo" src="' + esc(poster) + '" alt="' + esc(item.name) + ' 포스터" loading="lazy" decoding="async" onerror="this.remove()">'
          : '') +
        '</div>';
      var venue = item.venue || item.place || '';
      var factsHtml = factRowsHtml([
        ['일정', festivalPeriodText(item)],
        venue ? ['장소', venue] : null,
        item.address ? ['주소', item.address] : null,
        item.genre ? ['장르', item.genre] : null,
        item.state ? ['공연상태', item.state] : null,
        item.time ? [fk === 'festival' ? '운영시간' : '시간', item.time] : null,
        item.runtime ? ['소요시간', item.runtime] : null,
        item.age ? ['대상', item.age] : null,
        item.fee ? ['입장료', item.fee] : null,
        item.host ? ['주최·제작', item.host] : null,
        item.phone ? ['문의', item.phone] : null
      ]);
      var homeText = !item.homeName ? '🔗 공식 안내'
        : (item.homeName === '공연장 홈페이지' ? '🔗 공연장 홈페이지' : '🎟 ' + esc(item.homeName) + ' 예매');
      var festHome = homeHref(item.home);
      var homeLink = festHome
        ? '<div class="card-actions card-actions-sub"><a class="btn btn-outline btn-fest-home" href="' + esc(festHome) + '">' + homeText + '</a></div>'
        : '';
      var mapItem = festivalMapItem(item);
      var saveRow = cardSaveRow('festival', item, '축제·공연', mapItem);
      /* 접힌 카드: 구분 배지 + 일정 + 장소(공연장). 펼치면 포스터·소개·후기·장소/주소/장르/시간/대상/입장료/문의·주변 주차장·예매/공식 안내. */
      var festSummary = cardSummaryHtml(
        '<span class="fest-kind is-' + fk + '">' + kindLabel + '</span> 📅 ' + esc(festivalPeriodText(item)),
        venue || item.address || '',
        item.fee ? esc(item.fee) : '',
        reviewSummaryHtml(item));
      var festDetail =
        (poster ? photoHtml : '') +
        (item.intro ? '<p class="card-desc">' + esc(item.intro) + '</p>' : '') +
        '<dl class="info-list">' + factsHtml + '</dl>' +
        nearbyParkingHtml(item) +
        homeLink;
      var metaParts = [];
      if (item.district) metaParts.push(esc(item.district));
      metaParts.push(kindLabel);
      return '<article class="info-card is-festival is-fest-' + fk + visitedClass('festival', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + metaParts.join(' · ') + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        cardFoldHtml(festSummary, festDetail) +
        saveRow +
        mapActionsHtml(mapItem) +
        '</article>';
    }
    function renderFestival(tabDef, q) {
      var tab = data.tabs.festival || {};
      var today = festivalToday();
      var items = (tab.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        var st = festivalStatus(item, today);
        if (st === 'ended') return false;
        if (state.festKind !== 'all' && festivalKindOf(item) !== state.festKind) return false;
        if (state.festStatus !== 'all' && st !== state.festStatus) return false;
        if (state.festMonth !== 'all' && festivalMonths(item, today).indexOf(Number(state.festMonth)) === -1) return false;
        return matchHay(festivalHay(item), q);
      });
      items.sort(function (a, b) { return festivalSortCmp(a, b, today); });
      items = orderByNear(items);
      items = visitedLast(items, 'festival');
      if (countEl) countEl.textContent = '결과 ' + items.length + '개' + (state.district !== 'all' ? ' · ' + state.district : '') + (nearbyActive() ? ' · 📍 가까운 순' : '');
      /* (마트 탭 렌더러는 아래 renderMart 참고) */
      var festBanner = tourAffiliateHtml('festival');
      /* 필수 출처 표기 — (재)예술경영지원센터 공연예술통합전산망(KOPIS) 공연정보 이용조건 */
      var kopisAttr = '<p class="kopis-attr">출처: (재)예술경영지원센터 공연예술통합전산망(www.kopis.or.kr)</p>';
      if (!items.length) {
        resultArea.innerHTML = festBanner + emptyStateHtml(tab.emptyText || '검색어나 필터를 바꿔 다시 찾아보세요.') + kopisAttr;
        ensureMrtClock();
        return;
      }
      resultArea.innerHTML = festBanner +
        listGridHtml(items, function (it) { return festivalCardHtml(it, today); }, '개') + kopisAttr;
      ensureMrtClock();
    }

    /* ----- 🛒 복합몰·마트 탭 (전국 대형마트 5개 브랜드 + 복합몰·아울렛 + 편의점·동네 마트 네이버 지도 바로가기) ----- */
    function martParseHours(hours) {
      var hs = String(hours || '');
      if (/24시간/.test(hs)) return [0, 1440];
      var m = hs.match(/(\d{1,2}):(\d{2})\s*[~\-]\s*(\d{1,2}):(\d{2})/);
      if (!m) return null;
      return [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])];
    }
    /* 오늘(한국 시간)이 이 매장의 의무휴업일인지
       · rule: [[요일(0=일~6=토), 몇째(1~4)], …] · monthDays: [10, 25] → 매월 10일·25일(충주시 전통시장 장날 등) */
    function martIsHolidayToday(item, now) {
      if (!item) return false;
      if (item.monthDays && item.monthDays.length && item.monthDays.indexOf(now.getDate()) !== -1) return true;
      if (!item.rule || !item.rule.length) return false;
      var dow = now.getDay();
      var nth = Math.floor((now.getDate() - 1) / 7) + 1;
      for (var i = 0; i < item.rule.length; i++) {
        if (item.rule[i][0] === dow && item.rule[i][1] === nth) return true;
      }
      return false;
    }
    function martIsOpenNow(item, now) {
      now = now || nowSeoul();
      if (!item || item.status === 'temp' || item.status === 'unk') return false;
      if (martIsHolidayToday(item, now)) return false;
      var rng = martParseHours(item.hours);
      if (!rng) return false;
      var cur = now.getHours() * 60 + now.getMinutes();
      if (rng[1] > 1440 && cur < rng[1] - 1440) return true;
      return cur >= rng[0] && cur < rng[1];
    }
    function martStatusInfo(item, now) {
      if (item.status === 'temp') return { code: 'temp', badge: '⛔ 임시휴업', cls: 'is-mart-closed' };
      if (item.status === 'unk') return { code: 'unk', badge: '❔ 확인 필요', cls: 'is-mart-unknown' };
      if (item.mall && !martParseHours(item.hours)) return { code: 'mall', badge: '🏬 복합몰', cls: 'is-mart-unknown' };
      if (martIsHolidayToday(item, now)) return { code: 'holiday', badge: '⛔ 오늘 의무휴업', cls: 'is-mart-holiday' };
      if (martIsOpenNow(item, now)) return { code: 'open', badge: '🟢 영업 중', cls: 'is-mart-open' };
      return { code: 'closed', badge: '🌙 영업 종료', cls: 'is-mart-evening' };
    }
    var MART_DOW = ['일', '월', '화', '수', '목', '금', '토'];
    var MART_NTH = ['', '첫째', '둘째', '셋째', '넷째'];
    /* [[0,2],[0,4]] → '둘째·넷째 일요일' · [[3,2],[0,4]] → '둘째 수요일 · 넷째 일요일' · m:[10,25] → '매월 10일·25일' */
    function martRuleText(item) {
      if (item.status === 'temp') return '임시휴업 (운영 중단)';
      if (item.status === 'unk') return '확인 필요';
      var parts = [];
      if (item.rule && item.rule.length) {
        var byDow = {};
        item.rule.forEach(function (p) { (byDow[p[0]] = byDow[p[0]] || []).push(p[1]); });
        var byNth = {};
        Object.keys(byDow).forEach(function (d) {
          var key = byDow[d].sort().join(',');
          (byNth[key] = byNth[key] || []).push(Number(d));
        });
        parts.push(Object.keys(byNth).sort(function (a, b) { return Number(a.split(',')[0]) - Number(b.split(',')[0]); })
          .map(function (key) {
            var nths = key.split(',').map(function (n) { return MART_NTH[Number(n)]; }).join('·');
            return nths + ' ' + byNth[key].sort().map(function (d) { return MART_DOW[d] + '요일'; }).join('·');
          }).join(' · '));
      }
      if (item.monthDays && item.monthDays.length) parts.push('매월 ' + item.monthDays.join('일·') + '일');
      if (!parts.length) return '의무휴업일 확인 필요';
      return parts.join(' · ') + (item.uncertain ? ' (의무휴업일 확인 필요)' : '');
    }
    function martHay(item) {
      return normalize([
        item.name, item.brand, item.district, item.address, item.hours, item.phone, item.note,
        item.status === 'temp' ? '임시휴업' : '', item.mall ? '복합몰 아울렛 백화점 쇼핑몰' : '', '대형마트 마트 편의점'
      ].join(' '));
    }
    /* 내 위치 좌표 — 📍 내 주변순(내 위치·이 장소 기준) 활성 상태 → 날씨 칩 '내 위치'의 24시간 캐시
       · 위치를 허용한 적 없으면 null → 선택한 시·군·구/지역 이름으로 검색한다. */
    function martNearbyCoord() {
      if (nearbyActive()) return { lat: geo.lat, lng: geo.lng };
      try {
        var raw = window.localStorage && window.localStorage.getItem('yookaon_weather_geo_v1');
        if (raw) {
          var g = JSON.parse(raw);
          if (g && g.t && Date.now() - g.t <= 24 * 60 * 60 * 1000 && isFinite(g.lat) && isFinite(g.lng)) {
            return { lat: Number(g.lat), lng: Number(g.lng) };
          }
        }
      } catch (e) { /* noop */ }
      return null;
    }
    /* 네이버 플레이스 목록 주소 — 좌표가 있으면 그 주변, 없으면 선택한 지역명으로 검색한다.
       · 편의점 필터: filterDelivery=true(지금배달) · filterParcel=ALL(택배예약) — 2026-12-23 실제 동작 확인 */
    function martNaverListUrl(kind, base, loc) {
      var q = kind === 'mart' ? '마트' : '편의점';
      var text = (base ? base + ' ' : '') + q;
      var isCvsFilter = kind === 'delivery' || kind === 'parcel';
      if (!loc && !isCvsFilter) {
        /* 좌표가 없을 때 편의점·마트는 기존 모바일 지도 검색 주소 그대로 */
        return 'https://m.map.naver.com/search2/search.naver?query=' + encodeURIComponent(text);
      }
      var parts = [];
      if (loc) {
        parts.push('query=' + encodeURIComponent(q));
        parts.push('x=' + loc.lng + '&y=' + loc.lat + '&clientX=' + loc.lng + '&clientY=' + loc.lat);
      } else {
        parts.push('query=' + encodeURIComponent(text));
      }
      parts.push('locale=ko&svcName=map_pcv5&searchText=' + encodeURIComponent(loc ? q : text));
      if (kind === 'delivery') parts.push('filterDelivery=true');
      if (kind === 'parcel') parts.push('filterParcel=ALL');
      return 'https://pcmap.place.naver.com/' + (isCvsFilter ? 'cvs/list' : 'place/list') + '?' + parts.join('&');
    }
    /* 편의점·동네 마트는 전국 실시간 API가 없어 네이버 지도 검색으로 바로 열어 준다.
       위치를 허용했으면 내 주변(좌표) 기준, 아니면 선택한 시·군·구 기준. */
    function martShortcutsHtml() {
      var base = (state.district && state.district !== 'all') ? state.district : ((meta && (meta.fullName || meta.name)) || '');
      var loc = martNearbyCoord();
      var btns = [
        ['cvs', '🏪 근처 편의점 실시간'],
        ['mart', '🛒 근처 마트 실시간'],
        ['delivery', '🚚 지금배달 편의점'],
        ['parcel', '📦 택배예약 편의점']
      ].map(function (b) {
        return '<a class="btn btn-primary mart-shortcut-btn" href="' + esc(martNaverListUrl(b[0], base, loc)) + '">' + esc(b[1]) + '</a>';
      }).join('');
      return '<div class="mart-shortcuts">' +
        '<div class="mart-shortcut-grid">' + btns + '</div>' +
        '<div class="mart-parcel-links">' +
          '<a href="https://www.cupost.co.kr/mobile/main.cupost">CU포스트</a>' +
          '<a href="https://www.cvsnet.co.kr/main/index.do">GS포스트박스</a>' +
          '<a href="https://www.7-eleven.co.kr/product/service.asp?gbn=3">세븐일레븐 택배</a>' +
          '<a href="https://m.emart24.co.kr/service/life/parcel">이마트24 택배</a>' +
        '</div>' +
        '</div>';
    }
    function martCardHtml(item, now) {
      var st = martStatusInfo(item, now);
      var statusBadge = '<span class="data-badge mart-badge ' + st.cls + '">' + esc(st.badge) + '</span>';
      var isTemp = item.status === 'temp';
      var hoursText = isTemp ? (item.note || '임시휴업') : (item.hours || '');
      var saveRow = cardSaveRow('mart', item, item.brand);
      /* 접힌 카드: 의무휴업일 한 줄 + 위치(영업 중 여부는 상단 배지).
         휴무일·시간 데이터가 없으면 '확인 필요' 같은 빈 문구를 넣지 않는다.
         펼치면 유형(복합몰·아울렛)·영업시간·매장 안내·전화·주변 주차장. */
      var hasRule = isTemp || (item.rule && item.rule.length) || (item.monthDays && item.monthDays.length);
      var martSummary = cardSummaryHtml(hasRule ? '휴무 ' + esc(martRuleText(item)) : '', item.address, '', reviewSummaryHtml(item));
      var martFactsHtml = factRowsHtml([
        item.mall ? ['유형', '🏬 복합몰·아울렛'] : null,
        (hoursText && !isTemp) ? ['영업시간', hoursText] : null,
        item.phone ? ['전화', item.phone] : null
      ]);
      /* 임시휴업 매장 안내는 '마트 임시휴업.' 뒤에 몰 영업시간 같은 알짜가 붙어 있다 → 그 부분만 남긴다. */
      var martNote = item.note ? String(item.note) : '';
      if (isTemp) martNote = martNote.replace(/^마트\s*임시휴업\.?\s*/, '').trim();
      var martDetail =
        (martFactsHtml ? '<dl class="info-list">' + martFactsHtml + '</dl>' : '') +
        (martNote ? '<p class="card-note">' + esc(martNote) + '</p>' : '') +
        nearbyParkingHtml(item);
      return '<article class="info-card is-mart' + visitedClass('mart', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(item.brand) + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + statusBadge + '</div>' +
        '</div>' +
        cardFoldHtml(martSummary, martDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    /* ----- 🏮 시장·5일장 (전통시장) — 장날 계산은 /markets/ 페이지와 같은 규칙 ----- */
    var MARKET_FILTERS = [
      { id: 'all', label: '전체' },
      { id: 'today', label: '🟢 오늘 장날' },
      { id: 'tomorrow', label: '📅 내일 장날' },
      { id: 'periodic', label: '5일장' },
      { id: 'daily', label: '상설장' },
      { id: 'park', label: '🅿️ 주차장' }
    ];
    var MARKET_CYCLE_CACHE = {};
    /* 시장개설주기 파싱 — '1일+6일' → 5일 주기(끝자리 1·6) · '5일+10일' → 5일 주기(5·10·…)
       '4일' 처럼 혼자 있는 토큰 → 10일 주기(4·14·24) · '2일+4일+7일+9일' → 5일 주기 두 벌 · '매일' → 상설장 */
    function marketParseCycle(cy) {
      cy = String(cy == null ? '' : cy).replace(/^\s+|\s+$/g, '');
      if (!cy) return { daily: false, r5: [], r10: [], ok: false };
      if (cy === '매일' || cy === '상설') return { daily: true, r5: [], r10: [], ok: true };
      var toks = cy.split('+'), nums = [], ok = true;
      for (var i = 0; i < toks.length; i++) {
        var m = toks[i].replace(/^\s+|\s+$/g, '').match(/^(\d{1,2})\s*일$/);
        if (!m) { ok = false; break; }
        var n = parseInt(m[1], 10);
        if (!(n >= 1 && n <= 31)) { ok = false; break; }
        nums.push(n);
      }
      if (!ok) return { daily: false, r5: [], r10: [], ok: false };
      var has = {};
      for (i = 0; i < nums.length; i++) has[nums[i]] = true;
      var r5 = {}, r10 = {};
      for (i = 0; i < nums.length; i++) {
        var k = nums[i];
        if (k <= 5 && has[k + 5]) r5[k % 5] = true;
        else if (k >= 6 && k <= 10 && has[k - 5]) r5[(k - 5) % 5] = true;
        else r10[k % 10] = true;
      }
      function keys(o) { var a = []; for (var q in o) if (Object.prototype.hasOwnProperty.call(o, q)) a.push(Number(q)); return a; }
      return { daily: false, r5: keys(r5), r10: keys(r10), ok: true };
    }
    function marketCycleOf(item) {
      var key = String(item && item.cycle || '');
      if (!MARKET_CYCLE_CACHE[key]) MARKET_CYCLE_CACHE[key] = marketParseCycle(key);
      return MARKET_CYCLE_CACHE[key];
    }
    function marketOpenOn(p, day) {
      if (p.daily) return true;
      for (var i = 0; i < p.r5.length; i++) if (day % 5 === p.r5[i]) return true;
      for (i = 0; i < p.r10.length; i++) if (day % 10 === p.r10[i]) return true;
      return false;
    }
    function marketCycleText(cy) {
      if (cy === '매일') return '매일';
      return String(cy || '').split('+').join('·').replace(/일/g, '') + '일';
    }
    function marketTypeLabel(t) { return String(t || '').replace('상설장+', '상설+'); }
    /* 오늘(KST) 기준 장날 달력 — 날짜가 바뀌면 key가 달라져 다시 계산된다. */
    function marketDayCalc(now) {
      now = now || nowSeoul();
      var y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
      var tom = new Date(y, m - 1, d + 1);
      return {
        key: y + '-' + m + '-' + d,
        today: { y: y, m: m, d: d, dow: now.getDay() },
        tomorrow: { y: tom.getFullYear(), m: tom.getMonth() + 1, d: tom.getDate(), dow: tom.getDay() }
      };
    }
    function marketNextOpen(p, cal) {
      if (p.daily) return null;
      for (var k = 1; k <= 40; k++) {
        var dd = new Date(cal.today.y, cal.today.m - 1, cal.today.d + k);
        if (marketOpenOn(p, dd.getDate())) return { off: k, m: dd.getMonth() + 1, d: dd.getDate() };
      }
      return null;
    }
    function marketStatusInfo(item, cal) {
      var p = marketCycleOf(item);
      if (p.daily) return { code: 'daily', badge: '매일 열림', cls: 'is-mkt-daily' };
      var todayOpen = marketOpenOn(p, cal.today.d);
      var tomOpen = marketOpenOn(p, cal.tomorrow.d);
      if (todayOpen && tomOpen) return { code: 'today', badge: '🟢 오늘·내일 장날', cls: 'is-mkt-today' };
      if (todayOpen) return { code: 'today', badge: '🟢 오늘 장날', cls: 'is-mkt-today' };
      if (tomOpen) return { code: 'tomorrow', badge: '📅 내일 장날', cls: 'is-mkt-tomorrow' };
      var nx = marketNextOpen(p, cal);
      if (nx) return { code: 'next', badge: '다음 장날 ' + nx.m + '/' + nx.d, cls: 'is-mkt-next' };
      return { code: 'next', badge: '장날 확인 필요', cls: 'is-mkt-next' };
    }
    function marketSortOff(item, cal) {
      var p = marketCycleOf(item);
      if (p.daily) return 99;
      if (marketOpenOn(p, cal.today.d)) return 0;
      if (marketOpenOn(p, cal.tomorrow.d)) return 1;
      var nx = marketNextOpen(p, cal);
      return nx ? nx.off : 98;
    }
    function marketFilterMatch(id, item, cal) {
      if (id === 'all') return true;
      var p = marketCycleOf(item);
      if (id === 'today') return !p.daily && marketOpenOn(p, cal.today.d);
      if (id === 'tomorrow') return !p.daily && marketOpenOn(p, cal.tomorrow.d);
      if (id === 'periodic') return !p.daily;
      if (id === 'daily') return p.daily;
      if (id === 'park') return item.park === true;
      return true;
    }
    function marketHay(item) {
      return normalize([
        item.name, item.district, item.address, item.type, marketTypeLabel(item.type),
        marketCycleText(item.cycle), String(item.products || '').split('+').join(' '), '전통시장 시장'
      ].join(' '));
    }
    function marketCardHtml(item, cal) {
      var st = marketStatusInfo(item, cal);
      var statusBadge = '<span class="data-badge mart-badge ' + st.cls + '">' + esc(st.badge) + '</span>';
      var metaBits = [];
      metaBits.push(marketCycleOf(item).daily ? '장날 매일' : ('장날 <b>' + esc(marketCycleText(item.cycle)) + '</b>'));
      if (item.stores != null) metaBits.push('점포 <b>' + fmtCount(item.stores) + '</b>개');
      var fac = (item.park ? '<span class="mkt-fac" aria-label="주차장 있음" title="주차장 있음">🅿️</span>' : '') +
        (item.wc ? '<span class="mkt-fac" aria-label="공중화장실 있음" title="공중화장실 있음">🚻</span>' : '');
      var summary = cardSummaryHtml(metaBits.join(' · ') + (fac ? ' · ' + fac : ''), item.address, '', '');
      var products = String(item.products || '').split('+').filter(Boolean);
      var detailRows = factRowsHtml([
        products.length ? ['취급품목', products.join(' · ')] : null,
        item.opened ? ['개설연도', item.opened + '년'] : null
      ]);
      var mktHome = homeHref(item.home);
      var homeLink = mktHome
        ? '<div class="card-actions card-actions-sub"><a class="btn btn-outline" href="' + esc(mktHome) + '" target="_blank" rel="noopener noreferrer">시장 홈페이지</a></div>'
        : '';
      var detail = (detailRows ? '<dl class="info-list">' + detailRows + '</dl>' : '') +
        nearbyParkingHtml(item) + homeLink;
      return '<article class="info-card is-mart is-market' + visitedClass('mart', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(marketTypeLabel(item.type)) + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + statusBadge + '</div>' +
        '</div>' +
        cardFoldHtml(summary, detail) +
        cardSaveRow('mart', item, '전통시장') +
        mapActionsHtml(item) +
        '</article>';
    }
    function renderMarketList(tabDef, q) {
      var tab = data.tabs.market || {};
      var cal = marketDayCalc(nowSeoul());
      var base = (tab.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        return matchHay(marketHay(item), q);
      });
      var items = base.filter(function (item) { return marketFilterMatch(state.marketFilter, item, cal); });
      if (nearbyActive()) {
        items = orderByNear(items);
      } else {
        /* 오늘 장날 → 내일 장날 → 다음 장날 빠른 순, 상설장은 맨 뒤 — 같은 순위는 이름순 */
        items = items.map(function (it, i) { return { it: it, off: marketSortOff(it, cal), i: i }; })
          .sort(function (a, b) {
            if (a.off !== b.off) return a.off - b.off;
            return String(a.it.name).localeCompare(String(b.it.name), 'ko') || (a.i - b.i);
          }).map(function (x) { return x.it; });
      }
      items = visitedLast(items, 'mart');
      if (countEl) {
        var fLabel = '';
        if (state.marketFilter !== 'all') {
          var fSel = MARKET_FILTERS.filter(function (f) { return f.id === state.marketFilter; })[0];
          fLabel = ' · ' + (fSel ? fSel.label : '');
        }
        countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '') + fLabel + (nearbyActive() ? ' · 📍 가까운 순' : '');
      }
      if (!items.length) {
        var emptyText;
        if (q) emptyText = '검색어에 맞는 시장이 없어요. 시장명·시군구·취급품목(예: 남대문, 수산물)으로 다시 검색해 보세요.';
        else if (state.marketFilter === 'today') emptyText = '이 조건에는 오늘 장날인 시장이 없어요. 다른 장날 칩을 눌러 보세요.';
        else if (state.marketFilter === 'tomorrow') emptyText = '이 조건에는 내일 장날인 시장이 없어요. 다른 장날 칩을 눌러 보세요.';
        else emptyText = tab.emptyText || '조건에 맞는 시장이 없어요. 검색어나 필터를 바꿔 다시 찾아보세요.';
        resultArea.innerHTML = emptyStateHtml(emptyText);
        return;
      }
      resultArea.innerHTML = listGridHtml(items, function (it) { return marketCardHtml(it, cal); }, '곳');
    }
    function renderMart(tabDef, q) {
      if (state.martMode === 'market' && data.tabs.market) { renderMarketList(tabDef, q); return; }
      var tab = data.tabs.mart || {};
      var now = nowSeoul();
      var base = (tab.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        return matchHay(martHay(item), q);
      });
      var items = base.filter(function (item) {
        if (state.martFilter === 'MALL') return !!item.mall;
        if (state.martFilter === 'open') return martIsOpenNow(item, now);
        if (state.martFilter !== 'all') return item.brandCode === state.martFilter;
        return true;
      });
      items = orderByNear(items);
      items = visitedLast(items, 'mart');
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '') + (nearbyActive() ? ' · 📍 가까운 순' : '');
      var head = martShortcutsHtml();
      if (!items.length) {
        resultArea.innerHTML = head + emptyStateHtml(tab.emptyText || '검색어나 필터를 바꿔 다시 찾아보세요.');
        return;
      }
      resultArea.innerHTML = head +
        listGridHtml(items, function (it) { return martCardHtml(it, now); }, '곳');
    }

    /* ----- 🐾 반려동물 탭 (🏥 동물병원 + 🐶 애견카페 + 🏨 애견호텔) -----
       · 동물병원(vet) 데이터와 관광지(tour) 데이터의 dogcafe / doghotel 항목을 한 탭에 모은다.
       · pet-cafe-hotel 배치로 새로 들어온 '애견 전용' 업소(sub가 애견카페·애견호텔 등)는
         관광지 목록·숫자에서 빼고, 기존 관광지(동물원·동물카페·애견글램핑 등)는 관광지에도 그대로 두면서
         반려동물 탭에도 함께 보여 준다.
       · 분류 칩: 전체 · 🏥 동물병원 · 🐶 애견카페 · 🐱 고양이카페 · 🏨 애견호텔 (나중에 ✂️ 애견미용 · 🛒 애견용품점만 추가)
       · 🐱 고양이카페는 관광지(tour) 데이터의 sub가 '고양이카페'인 곳을 그대로 모은다(데이터 변경 없음).
         관광지의 🐾 동물원·동물카페에도 그대로 남는다. */
    var PET_CATEGORY_FILTERS = [
      { id: 'all', label: '전체' },
      { id: 'vet', label: '🏥 동물병원' },
      { id: 'grooming', label: '✂️ 애견미용' },
      { id: 'supplies', label: '🛒 애견용품점' },
      { id: 'cafe', label: '🐶 애견카페' },
      { id: 'cat', label: '🐱 고양이카페' },
      { id: 'hotel', label: '🏨 애견호텔' }
    ];
    var PET_ONLY_SUBS = {
      '애견카페': 1, '애견동반카페': 1, '애견유치원·호텔': 1, '애견호텔': 1,
      '애견카페·호텔': 1, '애견펜션·리조트': 1,
      '애견미용': 1, '애견용품점': 1, '애견미용·용품점': 1
    };
    /* 🐱 고양이카페 — sub가 정확히 '고양이카페'인 관광지 항목만. 강아지·고양이를 함께 다루는
       동물카페나 애견호텔(고양이도 보호하는 곳)은 넣지 않는다. */
    function tourIsCatCafe(item) {
      return !!(item && item.dogcafe !== true && item.doghotel !== true && item.grooming !== true && item.supplies !== true && String(item.sub || '').trim() === '고양이카페');
    }
    function tourIsPetVenue(item) {
      return !!(item && (item.dogcafe === true || item.doghotel === true || item.grooming === true || item.supplies === true || tourIsCatCafe(item)));
    }
    /* pet-cafe-hotel 배치로 새로 들어온 애견 전용 업소 → 관광지 탭에서는 뺀다. */
    function tourIsPetOnly(item) {
      if (!tourIsPetVenue(item)) return false;
      return !!PET_ONLY_SUBS[String(item.sub || '').trim()];
    }
    function petItemKind(item) {
      if (tourIsCatCafe(item)) return 'cat';
      if (item.grooming === true || item.supplies === true) {
        if (item.grooming === true && item.supplies === true) return 'groomboth';
        return item.grooming === true ? 'grooming' : 'supplies';
      }
      if (item.dogcafe === true || item.doghotel === true) {
        if (item.dogcafe === true && item.doghotel === true) return 'both';
        return item.dogcafe === true ? 'cafe' : 'hotel';
      }
      return 'vet';
    }
    /* 반려동물 탭 전체 목록 = 동물병원(기존 순서) + 애견카페·애견호텔(관광지 데이터 순서, 겹치는 곳은 한 번만) */
    function petAllItems() {
      var out = [];
      var vetTab = (data && data.tabs && data.tabs.vet) || {};
      var vetItems = vetTab.items || [];
      for (var i = 0; i < vetItems.length; i++) out.push(vetItems[i]);
      var tour = (data && data.tabs && data.tabs.tour && data.tabs.tour.items) || [];
      for (var j = 0; j < tour.length; j++) {
        if (tourIsPetVenue(tour[j])) out.push(tour[j]);
      }
      return out;
    }
    function petHay(item) {
      if (petItemKind(item) === 'vet') return vetHay(item);
      return tourHay(item);
    }
    function petCategoryMatch(id, item) {
      if (!id || id === 'all') return true;
      var k = petItemKind(item);
      if (id === 'vet') return k === 'vet';
      if (id === 'cafe') return k === 'cafe' || k === 'both';
      if (id === 'cat') return k === 'cat';
      if (id === 'hotel') return k === 'hotel' || k === 'both';
      if (id === 'grooming') return k === 'grooming' || k === 'groomboth';
      if (id === 'supplies') return k === 'supplies' || k === 'groomboth';
      return false;
    }
    /* 동물병원 지금 영업 상태 — 24시(h24) 병원은 항상 영업 중, 그 밖에는 네이버 플레이스에서
       받아 둔 요일별 영업시간(schedule)으로 계산한다. schedule 이 없으면 표시하지 않는다(null).
       · 동물병원 시간표엔 '공휴일' 칸이 없으므로 공휴일 보정은 쓰지 않는다(ignoreHoliday). */
    function vetOpenStatus(item, now) {
      if (!item) return null;
      if (item.h24) {
        return { state: 'open24', isOpen: true, label: '🟢 24시간 영업', cls: 'status-open', detail: '' };
      }
      if (item.schedule) return getOpenStatus(item, now || nowSeoul(), true);
      return null;
    }
    /* 기존 동물병원 조건 필터(반려동물·24시·농장동물 + 🟢 영업 중) — 동물병원에만 적용된다. */
    function petVetDetailMatch(id, item, now) {
      if (!id || id === 'all') return true;
      if (petItemKind(item) !== 'vet') return false;
      if (id === '24시') return !!item.h24;
      if (id === 'open') {
        var st = vetOpenStatus(item, now || nowSeoul());
        return !!(st && st.isOpen);
      }
      return item.vkind === id;
    }
    function petQueryItems() {
      var q = normalize(state.query);
      var src = petAllItems();
      var out = [];
      for (var i = 0; i < src.length; i++) {
        if (!districtMatch(src[i])) continue;
        if (q && !matchHay(petHay(src[i]), q)) continue;
        out.push(src[i]);
      }
      return out;
    }
    /* 탭 타일 숫자를 지금 데이터 기준으로 다시 센다.
       · 관광지: 애견 전용 업소를 뺀 수
       · 반려동물: 동물병원 + 애견카페·애견호텔(겹치는 곳은 한 번만)
       · 요금비교: 직접 정리 + 자동 연동(키즈카페·관광지·아동공연) 합계
       extra 파일이 아직 안 왔으면 그 탭 숫자는 데이터 파일의 counts를 그대로 둔다. */
    function syncDerivedCounts() {
      if (!data) return;
      data.counts = data.counts || {};
      var tabs = data.tabs || {};
      if (tabs.tour) {
        var tourItems = tabs.tour.items || [];
        var n = 0;
        for (var i = 0; i < tourItems.length; i++) { if (!tourIsPetOnly(tourItems[i])) n++; }
        data.counts.tour = n;
      }
      if (tabs.vet && tabs.tour) data.counts.vet = petAllItems().length;
      /* 요금비교 배지 = 지금 실제로 모이는 합계(직접 정리 + 자동 연동 키즈카페·관광지·아동공연).
         extra(관광지·축제)를 아직 안 불러왔으면 불러온 소스만으로 센 값을 넣고,
         extra가 도착하면(아래 백그라운드 미리 불러오기·ensurePricesSources) fillHeader로 다시 맞춘다. */
      if (tabs.prices) data.counts.prices = priceAllRows(tabs.prices).length;
    }
    function vetHay(item) {
      return normalize([item.name, '동물병원', item.vkind === '가축' ? '농장동물 가축' : item.vkind, item.h24 ? '24시' : '', item.district, item.address, item.phone, item.hours || ''].join(' '));
    }
    function vetCardHtml(item, now) {
      var badges = '<span class="data-badge is-real">' + (item.vkind === '가축' ? '농장동물 진료' : '반려동물') + '</span>' +
        (item.h24 ? '<span class="data-badge is-24">24시</span>' : '');
      var desc = item.vkind === '가축' ? '농장동물 진료 동물병원' : '반려동물 진료 동물병원';
      var saveRow = cardSaveRow('vet', item, '동물병원');
      /* 접힌 카드: 지금 영업 상태 한 줄 + 후기 한 줄 + 위치. 펼치면 요일별 영업시간표·소개·문의·주변 주차장.
         영업시간을 모르는 곳은 상태 줄 없이 두고, 넘길 상세가 없으면 '더보기' 없이 둔다. */
      var vst = vetOpenStatus(item, now);
      var vetMain = '';
      if (vst) {
        vetMain = '<span class="open-status ' + esc(vst.cls) + '">' + esc(vst.label) + '</span>' +
          (vst.detail ? ' <span class="card-summary-sub">' + esc(vst.detail) + '</span>' : '');
      }
      var vetSummary = cardSummaryHtml(vetMain, item.address, '', reviewSummaryHtml(item));
      /* 24시 병원은 항상 '24시간 영업'으로 보여 주고, 네이버 시간표가 24시간과 다르면 표를 넣지 않는다. */
      var vetHours = (item.schedule && (!item.h24 || item.schedule.is24h))
        ? '<div class="hours-box" role="group" aria-label="운영 시간">' + formatGroupedSchedule(item.schedule) + '</div>'
        : '';
      var vetFacts = [visitorScoreFact(item), item.phone ? ['문의', item.phone] : null].filter(Boolean);
      var vetOther = vetHours +
        (vetFacts.length ? '<dl class="info-list">' + factRowsHtml(vetFacts) + '</dl>' : '') +
        nearbyParkingHtml(item);
      var vetDetail = vetOther
        ? ((item.h24 ? '' : '<p class="card-desc">' + esc(desc) + '</p>') + vetOther)
        : '';
      return '<article class="info-card is-vet' + visitedClass('vet', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · 동물병원' + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        cardFoldHtml(vetSummary, vetDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    /* 🐶 애견카페 · 🏨 애견호텔 카드 — 관광지 데이터의 dogcafe / doghotel 항목용.
       동물병원 카드와 같은 구성: 굵은 후기 한 줄 → 📋 주소 → 더보기 ▾ 알약 → ☆찜 줄 → 지도 버튼. */
    function petCardHtml(item) {
      var isCafe = item.dogcafe === true;
      var isHotel = item.doghotel === true;
      var isGrooming = item.grooming === true;
      var isSupplies = item.supplies === true;
      var isCatCafe = tourIsCatCafe(item);
      var badges = '';
      if (isCatCafe) badges += '<span class="data-badge is-zoo">🐱 고양이카페</span>';
      if (isCafe) badges += '<span class="data-badge is-dogcafe">🐶 애견카페</span>';
      if (isHotel) badges += '<span class="data-badge is-doghotel">🏨 애견호텔</span>';
      if (isGrooming) badges += '<span class="data-badge is-grooming">✂️ 애견미용</span>';
      if (isSupplies) badges += '<span class="data-badge is-supplies">🛒 애견용품점</span>';
      var sub = item.sub || (isGrooming && isSupplies ? '애견미용·용품점' : (isGrooming ? '애견미용' : (isSupplies ? '애견용품점' : (isCafe ? '애견카페' : '애견호텔'))));
      var meta = esc(item.district) + ' · ' + esc(sub);
      var priceText = item.hours || item.fee || item.admission || '';
      var priceLine = priceText ? '<p class="price-line">' + esc(priceText) + '</p>' : '';
      var photo = item.img
        ? '<img class="tour-photo" src="' + esc(item.img) + '" alt="" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">'
        : '';
      /* 펫 카드도 관광지 카드와 같이 '더보기' 안에 별점·주차·시설·문의를 넣는다. */
      var factsHtml = factRowsHtml([
        visitorScoreFact(item),
        item.parkingNote ? ['주차', item.parkingNote] : null,
        item.fac ? ['시설', item.fac] : null,
        item.phone ? ['문의', item.phone] : null
      ]);
      var guideUrl = tourGuideUrl(item);
      var guideLink = guideUrl
        ? '<div class="card-actions"><a class="btn btn-outline btn-tour-guide" href="' + esc(guideUrl) + '">🏞️ 대한민국 구석구석에서 보기</a></div>'
        : '';
      var saveRow = cardSaveRow('vet', item, sub);
      /* 접힌 카드: 후기 한 줄(굵게) + 📋 주소. 펼치면 사진·소개·운영시간·주차·시설·문의·구석구석 링크·주변 주차장. */
      var petSummary = cardSummaryHtml('', item.address, '', reviewSummaryHtml(item));
      var petDetail =
        photo +
        (item.intro ? '<p class="card-desc">' + esc(item.intro) + '</p>' : '') +
        priceLine +
        (factsHtml ? '<dl class="info-list">' + factsHtml + '</dl>' : '') +
        guideLink +
        nearbyParkingHtml(item);
      return '<article class="info-card is-tour is-pet' + visitedClass('vet', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + meta + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        cardFoldHtml(petSummary, petDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    function renderVet(tabDef, q) {
      var tab = data.tabs.vet || {};
      var vnow = nowSeoul();
      var items = petAllItems().filter(function (item) {
        if (!districtMatch(item)) return false;
        if (!petCategoryMatch(state.vetKind, item)) return false;
        if (!petVetDetailMatch(state.vetSub, item, vnow)) return false;
        return matchHay(petHay(item), q);
      });
      /* ↕️ 리뷰 정렬(rs1): 기본순(기본) · 합산순 · 블로그순 · 방문자순 — 동물병원·애견시설 모두 리뷰가 없으면 맨 뒤 */
      items = reviewSortItems(items, state.vetSort);
      items = orderByNear(items);
      items = visitedLast(items, 'vet');
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');
      if (!items.length) {
        resultArea.innerHTML = emptyStateHtml(tab.emptyText);
        return;
      }
      resultArea.innerHTML =
        listGridHtml(items, function (it) { return petItemKind(it) === 'vet' ? vetCardHtml(it, vnow) : petCardHtml(it); }, '곳');
    }

    /* ----- 📸 사진관 탭 (전국 사진관 · 셀프사진관 · 베이비·가족) ----- */
    function studioHay(item) {
      return normalize([
        item.name, item.sub, item.district, item.address, item.phone, item.hours, item.priceLine,
        '사진관 사진스튜디오 여권사진 증명사진 셀프사진관 가족사진 아기사진 베이비'
      ].join(' '));
    }
    function studioCardHtml(item) {
      var sub = item.sub || '사진관';
      var badges = '<span class="data-badge is-studio">📸 ' + esc(sub) + '</span>';
      /* 가격은 네이버 플레이스 메뉴·가격표에 공개된 것만 한 줄로 보여 준다(없으면 줄 자체를 넣지 않는다). */
      var studioFactsHtml = factRowsHtml([
        item.phone ? ['문의', item.phone] : null,
        item.hours ? ['운영', item.hours] : null
      ]);
      var saveRow = cardSaveRow('studio', item, sub);
      /* 접힌 카드: 공개 가격 한 줄 + 후기 숫자(주소 바로 위, 맛집·카페와 같은 스타일) + 위치. 펼치면 문의·운영·주변 주차장. */
      var studioSummary = cardSummaryHtml(item.priceLine ? esc(item.priceLine) : '', item.address, '', reviewSummaryHtml(item));
      var studioDetail =
        (studioFactsHtml ? '<dl class="info-list">' + studioFactsHtml + '</dl>' : '') +
        nearbyParkingHtml(item);
      return '<article class="info-card is-studio' + visitedClass('studio', item) + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(sub) + nearBadgeHtml(item) + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        cardFoldHtml(studioSummary, studioDetail) +
        saveRow +
        mapActionsHtml(item) +
        '</article>';
    }
    function renderStudio(tabDef, q) {
      var tab = data.tabs.studio || {};
      var items = (tab.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (state.studioKind !== 'all' && (item.sub || '사진관') !== state.studioKind) return false;
        return matchHay(studioHay(item), q);
      });
      /* ↕️ 리뷰 정렬(rs1): 기본순(기본) · 합산순 · 블로그순 · 방문자순 */
      items = reviewSortItems(items, state.studioSort);
      items = orderByNear(items);
      items = visitedLast(items, 'studio');
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');
      var studioBanner = tourAffiliateHtml('studio');
      if (!items.length) {
        resultArea.innerHTML = studioBanner + emptyStateHtml(tab.emptyText || '검색어나 필터를 바꿔 다시 찾아보세요.');
        ensureMrtClock();
        return;
      }
      resultArea.innerHTML = studioBanner + listGridHtml(items, function (it) { return studioCardHtml(it); }, '곳');
      ensureMrtClock();
    }

    /* ----- 입장료·이용요금 비교 탭 (실제 공개 요금) ----- */
    function feeText(v) {
      if (v == null) return '-';
      if (v === 0) return '무료';
      return Number(v).toLocaleString('ko-KR') + '원';
    }

    /* 요금비교 부제: 시·군·구는 지도 링크와 한 줄에 두고('서산시 · 네이버 지도 · 카카오맵'),
       실제 조건은 아래 줄에 따로 보여 준다.
       '영유아~초등', '전 연령', '어린이~성인', '37개월 이상 어린이' 같은 연령대 문구는 빼고,
       신장·키 제한, 대관·인원, 할인처럼 알아야 할 조건이 적힌 경우만 함께 보여 준다. */
    var PRICE_GENERIC_AGE = /(영유아|유아|어린이|초등|중학|성인|전 연령|미취학|키즈|가족|세|개월|나이|연령)/;
    var PRICE_TARGET_DETAIL = /(cm|신장|키\s*\d|대관|인원|명|할인)/;
    function priceSubParts(item) {
      var district = String(item.district || '').trim();
      var cond = '';
      var target = String(item.target || '').trim();
      if (target && !(PRICE_GENERIC_AGE.test(target) && !PRICE_TARGET_DETAIL.test(target))) cond = target;
      return { district: district, cond: cond };
    }

    /* ----- 📊 요금비교 테마 칩 + 자동 연동 (2026-12-25) -----
       직접 정리한 무료/유료 groups 에 더해, 이미 실제 요금이 적힌 다른 탭의 항목을 자동으로 모은다.
       · 키즈카페(kids)     ← 놀이터·키즈카페 탭의 유료 항목 중 실제 금액(원)이 있는 곳
       · 관광지(tour)       ← 관광지 탭의 admission/fee 에 실제 요금이 있는 곳 ('현장 확인' 같은 빈 문구는 제외)
       · 아동공연(festival) ← 축제·공연 탭의 아동공연(kind==='kids') 중 fee 가 있는 곳
       사진관은 전용 '사진관' 탭에서만 보여 준다(요금비교 제외, 2026-12-25).
       이름+시군구를 정규화한 키로 중복을 빼고, 테마 칩으로 골라 볼 수 있다. */
    var PRICE_THEMES = [
      { id: 'all', label: '전체' },
      { id: 'kids', label: '키즈카페' },
      { id: 'tour', label: '관광지' },
      { id: 'festival', label: '아동공연' }
    ];
    var PRICE_THEME_LABEL = { kids: '키즈카페', tour: '관광지', festival: '아동공연' };
    function priceKey(name, district) {
      return normalize(String(name || '').replace(/\s+/g, '')) + '|' + normalize(String(district || '').replace(/\s+/g, ''));
    }
    function priceHasWon(v) {
      return /\d[\d,]*\s*원/.test(String(v == null ? '' : v));
    }
    /* '현장 확인'·'확인 필요' 같은 빈 안내 문구는 실제 요금이 아니므로 뺀다. */
    function priceRealFeeText(v) {
      var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
      if (!s) return '';
      if (!priceHasWon(s) && !/무료/.test(s) && /확인|문의|미정/.test(s)) return '';
      return s;
    }
    /* 직접 정리한 요금 항목의 테마: 수목원·정원·식물원은 관광지, 키즈카페·놀이·대관은 키즈카페 */
    var PRICE_TOUR_WORD = /(수목원|식물원|정원|가든|농원|화담숲|세미원|휴양림|유아숲|생태원|습지원|수피아|오솔길)/;
    var PRICE_KIDS_WORD = /(키즈|놀이|대관|트램폴린|파크|액티비티|캐릭터|직업체험|정글짐|짚라인|클라이밍|볼풀|카트|레스토랑|주니어|보호자|점핑|발판|게임|체험관|아동)/;
    function priceCuratedTheme(item) {
      var text = normalize([item && item.name, item && item.feature, item && item.target].join(' '));
      if (PRICE_TOUR_WORD.test(text)) return 'tour';
      if (PRICE_KIDS_WORD.test(text)) return 'kids';
      return 'tour';
    }
    /* 운영·휴관의 '월요일,화요일,수요일…' 목록을 '월~일'·'월, 수~일'처럼 압축한다. */
    var PRICE_DOW = ['월', '화', '수', '목', '금', '토', '일'];
    function priceHoursText(hours) {
      var s = String(hours == null ? '' : hours).trim();
      if (!s) return '';
      return s.replace(/(?:[월화수목금토일]요일)(?:\s*,\s*[월화수목금토일]요일)*/g, function (m) {
        var days = m.split(',').map(function (d) { return d.trim().replace('요일', ''); });
        var parts = [];
        var start = 0;
        for (var i = 1; i <= days.length; i++) {
          var prev = PRICE_DOW.indexOf(days[i - 1]);
          var cur = i < days.length ? PRICE_DOW.indexOf(days[i]) : -2;
          if (i < days.length && cur === prev + 1) continue;
          if (i - start >= 3) parts.push(days[start] + '~' + days[i - 1]);
          else parts.push(days.slice(start, i).join('·'));
          start = i;
        }
        return parts.join(', ');
      });
    }
    function priceCuratedRows(tab) {
      var out = [];
      ((tab && tab.groups) || []).forEach(function (group) {
        (group.items || []).forEach(function (item) {
          out.push({
            name: item.name,
            district: item.district,
            target: item.target,
            feeChild: item.feeChild,
            feeAdult: item.feeAdult,
            hours: item.hours,
            feature: item.feature,
            source: item.source,
            address: item.address || '',
            lat: item.lat,
            lng: item.lng,
            naverPlaceId: item.naverPlaceId,
            placeUrl: item.placeUrl,
            group: group.id,
            groupLabel: group.label || (group.id === 'paid' ? '유료' : '무료'),
            theme: priceCuratedTheme(item),
            curated: true
          });
        });
      });
      return out;
    }
    /* 놀이터·키즈카페 탭: 유료(tier==='paid')이면서 '15,000원' 같은 실제 금액이 적힌 곳만 */
    function pricePlayRows(seen) {
      var items = (data && data.tabs && data.tabs.play && data.tabs.play.items) || [];
      var out = [];
      items.forEach(function (it) {
        if (!it || it.tier !== 'paid') return;
        var price = String(it.price || '').trim();
        if (!priceHasWon(price)) return;
        var key = priceKey(it.name, it.district);
        if (seen[key]) return;
        seen[key] = true;
        var priceClean = price.replace(/^유료\s*[·:：-]\s*/, '').trim();
        var childM = priceClean.match(/(\d[\d,]*)\s*원/);
        var adultM = (priceClean + ' ' + (it.priceNote || '')).match(/(?:보호자|성인|어른|대인|일반)[^0-9]{0,8}(\d[\d,]*)\s*원/);
        out.push({
          name: it.name,
          district: it.district,
          target: '',
          feeChild: childM ? Number(childM[1].replace(/,/g, '')) : null,
          feeAdult: adultM ? Number(adultM[1].replace(/,/g, '')) : null,
          hours: it.hours || '',
          feature: ['키즈카페', priceClean, it.priceNote].filter(Boolean).join(' · '),
          source: sval(it.source),
          address: it.address || '',
          lat: it.lat,
          lng: it.lng,
          naverPlaceId: it.naverPlaceId,
          placeUrl: it.placeUrl,
          group: 'paid',
          groupLabel: '유료',
          theme: 'kids'
        });
      });
      return out;
    }
    /* 관광지 탭: admission/fee 에 실제 요금이 적힌 곳 (현재 데이터에는 거의 없어 없으면 건너뛴다) */
    function priceTourRows(seen) {
      var items = (data && data.tabs && data.tabs.tour && data.tabs.tour.items) || [];
      var out = [];
      items.forEach(function (it) {
        if (!it) return;
        if (tourIsPetOnly(it)) return;
        var fee = priceRealFeeText(it.admission) || priceRealFeeText(it.fee);
        if (!fee) return;
        var key = priceKey(it.name, it.district);
        if (seen[key]) return;
        seen[key] = true;
        var isFree = /무료/.test(fee) && !priceHasWon(fee);
        out.push({
          name: it.name,
          district: it.district,
          target: '',
          feeChild: null,
          feeAdult: null,
          feeText: isFree ? '무료' : '입장료 ' + fee,
          hours: it.hours || '',
          feature: ['관광지', it.ttype].filter(Boolean).join(' · '),
          source: sval(it.src),
          address: it.address || '',
          lat: it.lat,
          lng: it.lng,
          naverPlaceId: it.naverPlaceId,
          placeUrl: it.placeUrl,
          group: isFree ? 'free' : 'paid',
          groupLabel: isFree ? '무료' : '유료',
          theme: 'tour'
        });
      });
      return out;
    }
    /* 축제·공연 탭: 아동공연(kind==='kids') 중 fee 가 있는 곳 (이미 끝난 공연은 뺀다) */
    function priceFestivalRows(seen) {
      var items = (data && data.tabs && data.tabs.festival && data.tabs.festival.items) || [];
      var today = festivalToday();
      var out = [];
      items.forEach(function (it) {
        if (!it) return;
        if (festivalKindOf(it) !== 'kids') return;
        if (festivalStatus(it, today) === 'ended') return;
        var fee = String(it.fee || '').replace(/\s+/g, ' ').trim();
        if (!fee) return;
        var key = priceKey(it.name, it.district);
        if (seen[key]) return;
        seen[key] = true;
        var isFree = /무료/.test(fee) && !priceHasWon(fee);
        var period = festivalPeriodText(it);
        var mapItem = festivalMapItem(it);
        out.push({
          name: it.name,
          district: it.district,
          target: '',
          feeChild: null,
          feeAdult: null,
          feeText: fee,
          hours: [period, it.time].filter(Boolean).join(' · '),
          feature: ['아동공연', it.genre].filter(Boolean).join(' · '),
          source: 'KOPIS 공연예술통합전산망',
          address: it.address || mapItem.address || '',
          lat: it.lat,
          lng: it.lng,
          mapItem: mapItem,
          group: isFree ? 'free' : 'paid',
          groupLabel: isFree ? '무료' : '유료',
          theme: 'festival'
        });
      });
      return out;
    }
    /* 요금비교표 전체 목록 = 직접 정리한 groups + 자동 연동(중복 제거) */
    function priceAllRows(tab) {
      var rows = priceCuratedRows(tab);
      var seen = {};
      rows.forEach(function (r) { seen[priceKey(r.name, r.district)] = true; });
      return rows.concat(pricePlayRows(seen), priceTourRows(seen), priceFestivalRows(seen));
    }
    /* 요금비교는 관광지·축제(extra) 데이터에서도 요금을 모아 오므로
       아직 안 불러온 파일이 있으면 불러와서 다시 그린다(첫 로딩 속도를 위해 필요할 때만). */
    function ensurePricesSources() {
      if (!data || !meta) return;
      var regionId = meta.id;
      var needExtra = !(data.tabs && data.tabs.tour && data.tabs.festival);
      if (!needExtra) return;
      loadExtraScript(regionId, function () {
        var tab = data.tabs.prices || {};
        if (data.counts) data.counts.prices = priceAllRows(tab).length;
        fillHeader();
        if (state.tab !== 'prices' || !meta || meta.id !== regionId) return;
        renderDistrictChips();
        renderChips();
        renderResults();
      });
    }

    function renderPrices(tab, q) {
      tab = tab || {};
      var groups = tab.groups || [];
      var allItems = priceAllRows(tab);

      /* 지역·검색·테마까지 고른 목록(무료/유료 칩 선택 자체는 빼고 센다 — 칩과 같은 교차 필터 기준) */
      var themeRows = allItems.filter(function (item) {
        if (state.district !== 'all' && (item.district || '') !== state.district) return false;
        if (state.priceTheme !== 'all' && item.theme !== state.priceTheme) return false;
        return matchHay(priceHay(item, item.groupLabel), q);
      });

      /* 한눈에 보는 이용요금 막대: 지금 고른 지역·테마 안의 무료/유료 개수 */
      var stats = groups.map(function (group) {
        return {
          id: group.id,
          label: group.label,
          count: themeRows.filter(function (it) { return it.group === group.id; }).length
        };
      });
      if (!stats.length) stats = [{ id: 'free', label: '무료', count: 0 }, { id: 'paid', label: '유료', count: 0 }];
      var maxCount = 1;
      stats.forEach(function (s) { maxCount = Math.max(maxCount, s.count); });

      var barsHtml = '' +
        '<section class="price-summary" aria-label="요금 구간 요약">' +
          '<h3>한눈에 보는 이용요금</h3>' +
          '<div class="bar-chart">' +
            stats.map(function (s) {
              var tone = s.id === 'paid' ? 'tone-coral' : 'tone-mint';
              var pct = Math.max(8, Math.round((s.count / maxCount) * 100));
              return '' +
                '<div class="bar-group">' +
                  '<p class="bar-label">' + esc(s.label) + '</p>' +
                  '<div class="bar-row">' +
                    '<span class="bar-key">시설 수</span>' +
                    '<div class="bar-track"><span class="bar-fill ' + tone + '" style="width:' + pct + '%"></span></div>' +
                    '<strong>' + s.count + '곳</strong>' +
                  '</div>' +
                '</div>';
            }).join('') +
          '</div>' +
        '</section>';

      var rows = themeRows.filter(function (item) {
        return state.price === 'all' || item.group === state.price;
      });

      if (countEl) countEl.textContent = '결과 ' + rows.length + '곳' +
        (state.district !== 'all' ? ' · ' + state.district : '') +
        (state.priceTheme !== 'all' ? ' · ' + PRICE_THEME_LABEL[state.priceTheme] : '');

      var tableHtml;
      if (!rows.length) {
        tableHtml = emptyStateHtml(tab.emptyText);
      } else {
        /* 단일 요금만 있는 테마(사진관·아동공연 등)는 어린이/성인 대신 '요금' 한 칸(colspan 2)으로 보여 준다. */
        var singleFeeOnly = rows.every(function (r) { return r.feeText != null; });
        tableHtml = '' +
          '<p class="price-note">※ 공개 요금 확인된 곳만 모았어요.</p>' +
          '<div class="table-scroll" tabindex="0" role="region" aria-label="입장료·이용요금 비교표 (가로로 스크롤할 수 있어요)">' +
            '<table class="price-table">' +
              '<caption>표가 잘리면 좌우로 스크롤해 주세요.</caption>' +
              '<thead>' +
                '<tr>' +
                  '<th scope="col">시설명</th>' +
                  (singleFeeOnly
                    ? '<th scope="col" colspan="2">요금</th>'
                    : '<th scope="col">어린이</th><th scope="col">성인</th>') +
                  '<th scope="col">운영·휴관</th>' +
                  '<th scope="col">특징</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' +
                rows.map(function (it) {
                  var isPaid = it.group === 'paid';
                  var sub = priceSubParts(it);
                  var mapIt = it.mapItem || it;
                  return '' +
                    '<tr>' +
                      '<td class="cell-name">' +
                        '<div class="price-name"><span class="type-badge ' + (isPaid ? 'tone-coral' : 'tone-mint') + '">' + (isPaid ? '유료' : '무료') + '</span><strong>' + esc(it.name) + '</strong></div>' +
                        '<div class="price-meta">' +
                          (sub.district ? '<small class="price-sub">' + esc(sub.district) + '</small><span class="price-sep" aria-hidden="true">·</span>' : '') +
                          '<span class="price-map-links">' +
                            '<a class="price-map-link" href="' + esc(naverMapUrl(mapIt)) + '">네이버 지도</a>' +
                            '<span class="price-sep" aria-hidden="true">·</span>' +
                            '<a class="price-map-link" href="' + esc(kakaoMapUrl(mapIt)) + '">카카오맵</a>' +
                          '</span>' +
                        '</div>' +
                        (sub.cond ? '<small class="price-cond">' + esc(sub.cond) + '</small>' : '') +
                      '</td>' +
                      (it.feeText != null
                        ? '<td class="num price-fee-text" colspan="2">' + esc(it.feeText) + '</td>'
                        : '<td class="num">' + esc(feeText(it.feeChild)) + '</td><td class="num">' + esc(feeText(it.feeAdult)) + '</td>') +
                      '<td>' + esc(priceHoursText(it.hours)) + '</td>' +
                      '<td>' + esc(it.feature) + '</td>' +
                    '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>';
      }

      resultArea.innerHTML = barsHtml + tableHtml;
    }

    function renderResults() {
      if (!data || !resultArea) return;
      var tabDef = TAB_MAP[state.tab];
      if (EXTRA_KINDS[tabDef.kind] && (!data.tabs || !data.tabs[tabDef.kind])) return;
      var q = normalize(state.query);
      var npPlan = tabDef.kind === 'medical' ? nonpayPlan() : null;
      if (toolbar) toolbar.classList.toggle('is-nonpay', !!npPlan);
      updateNonpayShortcut(npPlan);
      if (tabDef.kind === 'play') renderPlay(tabDef, q);
      else if (tabDef.kind === 'food') renderFood(tabDef, q);
      else if (tabDef.kind === 'medical') {
        if (npPlan) renderNonpay(npPlan);
        else renderMedical(tabDef, q);
      }
      else if (tabDef.kind === 'parking') renderParking(tabDef, q);
      else if (tabDef.kind === 'park') renderPark(tabDef, q);
      else if (tabDef.kind === 'library') renderLibrary(tabDef, q);
      else if (tabDef.kind === 'tour') renderTour(tabDef, q);
      else if (tabDef.kind === 'festival') renderFestival(tabDef, q);
      else if (tabDef.kind === 'mart') renderMart(tabDef, q);
      else if (tabDef.kind === 'vet') renderVet(tabDef, q);
      else if (tabDef.kind === 'studio') renderStudio(tabDef, q);
      else renderPrices(data.tabs.prices, q);
    }

    /* ----- 이벤트 (한 번만 등록) ----- */
    if (chipsEl) {
      chipsEl.addEventListener('click', function (event) {
        /* 💉 비급여 가격 비교 안내 칩 → 검색창에 '비급여'를 넣고 비급여 항목 고르기 */
        var npBtn = event.target.closest ? event.target.closest('[data-nonpay-query]') : null;
        if (npBtn) {
          var npq = npBtn.getAttribute('data-nonpay-query') || '';
          if (searchInput) searchInput.value = npq;
          state.query = npq;
          nonpayLimit = 50;
          renderDistrictChips();
          renderChips();
          renderResults();
          return;
        }
        var chip = event.target.closest ? event.target.closest('.chip') : null;
        if (!chip) return;
        var group = chip.getAttribute('data-filter-group');
        var val = chip.getAttribute('data-filter');
        if (group === 'tier') state.tier = val;
        else if (group === 'kind') {
          /* 다른 '종류' 칩으로 바꾸면 2단 세부 선택은 전체로 되돌린다(같은 칩을 다시 눌러 세부를 유지하는 건 그대로). */
          if (state.kind !== val) state.playSub = 'all';
          state.kind = val;
        }
        else if (group === 'playSub') state.playSub = val;
        else if (group === 'medical') state.medical = val;
        else if (group === 'medType') {
          state.medType = val;
          /* 약국은 진료과가 따로 없으므로, '약국'을 고르면 진료과 선택을 '전체 진료과'로 되돌린다
             (예전 진료과 줄에 약국이 있던 때와 같은 동작). */
          if (val === '약국') state.dept = 'all';
        }
        else if (group === 'medDept') {
          /* '더보기 ▾'는 진료과 필터를 바꾸지 않고 나머지 4개 진료과 칩만 펼치거나 접는다. */
          if (val === '__more') { state.medDeptMore = !state.medDeptMore; renderChips(); return; }
          state.dept = val;
          /* 진료과를 고르면 '약국' 유형 선택은 해제한다 — 약국에는 진료과가 없다. */
          if (val !== 'all' && state.medType === '약국') state.medType = 'all';
        }
        else if (group === 'price') state.price = val;
        else if (group === 'priceTheme') state.priceTheme = val;
        else if (group === 'foodKind') state.foodKind = val;
        else if (group === 'foodReview') state.foodReview = val;
        else if (group === 'foodSort') {
          state.foodSort = val;
          /* 📍 내 주변순(거리순)이 켜져 있으면 거리순이 정렬을 덮어쓰므로, 정렬 칩을 누르면 거리순을 해제해
             고른 정렬(합산순·블로그순·방문자순)이 바로 보이게 한다. */
          if (nearbyActive()) {
            geo = { mode: '', name: '', lat: null, lng: null };
            updateNearbyUi();
          }
        }
        else if (group === 'playSort' || group === 'tourSort' || group === 'vetSort' || group === 'studioSort') {
          state[group] = val;
          /* 📍 내 주변순(거리순)이 켜져 있으면 거리순이 정렬을 덮어쓰므로, 정렬 칩을 누르면 거리순을 해제해
             고른 정렬(기본순·합산순·블로그순·방문자순)이 바로 보이게 한다. */
          if (nearbyActive()) {
            geo = { mode: '', name: '', lat: null, lng: null };
            updateNearbyUi();
          }
        }
        else if (group === 'parkingKind') state.parkingKind = val;
        else if (group === 'parkingFee') state.parkingFee = val;
        else if (group === 'parkType') state.parkType = val;
        else if (group === 'libraryKind') state.libraryKind = val;
        else if (group === 'tourKind') {
          /* 다른 1단 칩으로 바꾸면 2단 세부 선택은 전체로 되돌린다(같은 칩을 다시 눌러 세부를 유지하는 건 그대로). */
          if (state.tourKind !== val) state.tourSub = 'all';
          state.tourKind = val;
        }
        else if (group === 'tourSub') state.tourSub = val;
        else if (group === 'tourInfant') state.tourInfant = val;
        else if (group === 'festStatus') state.festStatus = val;
        else if (group === 'festMonth') state.festMonth = val;
        else if (group === 'festKind') state.festKind = val;
        else if (group === 'martFilter') state.martFilter = val;
        else if (group === 'marketFilter') state.marketFilter = val;
        else if (group === 'vetKind') {
          state.vetKind = val;
          /* 동물병원 조건(반려동물·24시·농장동물)은 🏥 동물병원 분류일 때만 보인다.
             전체·애견카페·고양이카페·애견호텔로 바꾸면 조건을 전체로 초기화해
             (조건 칩이 숨겨진 상태에서 이전 조건이 남아 결과가 0곳이 되지 않도록) 결과가 빠지지 않게 한다. */
          if (val !== 'vet') state.vetSub = 'all';
        }
        else if (group === 'vetSub') state.vetSub = val;
        else if (group === 'studioKind') state.studioKind = val;
        renderDistrictChips();
        renderChips();
        renderResults();
      });
    }

    /* 🏬 복합몰·마트 ↔ 🏮 시장·5일장 2분류 토글 */
    if (martModeEl) {
      martModeEl.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('[data-mart-mode]') : null;
        if (!btn) return;
        var mode = btn.getAttribute('data-mart-mode');
        if (!mode || mode === state.martMode) return;
        if (mode === 'market' && !(data && data.tabs && data.tabs.market)) return;
        state.martMode = mode;
        state.martFilter = 'all';
        state.marketFilter = 'all';
        state.query = '';
        if (searchInput) searchInput.value = '';
        renderDistrictChips();
        renderChips();
        renderResults();
      });
      martModeEl.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        var btns = martModeEl.querySelectorAll('[data-mart-mode]');
        if (btns.length < 2) return;
        event.preventDefault();
        var next = btns[0].classList.contains('is-active') ? btns[1] : btns[0];
        next.focus();
        next.click();
      });
    }

    if (regionEl) {
      regionEl.addEventListener('change', function () {
        var id = String(regionEl.value || '').toLowerCase();
        var curId = (meta && meta.id) || '';
        if (!id || id === curId) return;
        var list = regionSelectList(), found = false;
        for (var i = 0; i < list.length; i++) { if (list[i].id === id) { found = true; break; } }
        if (!found) { if (curId) regionEl.value = curId; return; }
        /* 최근 지역을 먼저 저장하고(home-region.js도 ?id= 를 보고 저장한다) 지금 보던 탭 해시를 그대로 달아 이동 */
        try { window.localStorage.setItem('yookaon_home_region_v1', id); } catch (e) { /* noop */ }
        var hash = window.location.hash || ('#' + state.tab);
        window.location.href = 'index.html?id=' + encodeURIComponent(id) + hash;
      });
    }

    if (districtEl) {
      districtEl.addEventListener('change', function (event) {
        var sel = event.target && event.target.id === 'districtSelect' ? event.target : null;
        if (!sel) return;
        state.district = sel.value || 'all';
        updateDaisoLink();
        updateMartCalLink();
        renderDistrictChips();
        updateOpenNowStat();
        renderChips();
        renderResults();
        syncDistrictUrl();
      });
    }

    if (nearbyToggle) {
      nearbyToggle.addEventListener('click', function () {
        if (nearbyActive()) { clearNearby(); return; }
        requestNearbyMe();
      });
    }

    if (statEl) {
      statEl.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('[data-stat-tab]') : null;
        if (!btn) return;
        var tab = btn.getAttribute('data-stat-tab');
        var opts = btn.getAttribute('data-stat-open') === '1' ? { medical: 'open' } : null;
        activateTab(tab, opts);
        scrollToToolbar();
      });
    }

    /* 1분마다 '영업 중인 병원·약국' 개수 갱신 (영업 시작·점심시간·종료 반영) */
    if (window.setInterval) {
      window.setInterval(function () {
        if (data) updateOpenNowStat();
      }, 60000);
    }

    var searchTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          state.query = searchInput.value.trim();
          renderDistrictChips();
          renderChips();
          renderResults();
        }, 120);
      });
    }

    if (resultArea) {
      resultArea.addEventListener('click', function (event) {
        /* 💉 비급여 검색: 항목 고르기 · 더 보기 · 전체 지역 보기 · 전국 비교 페이지 */
        var npPick = event.target.closest ? event.target.closest('[data-nonpay-pick]') : null;
        if (npPick) {
          var npItem = npPick.getAttribute('data-nonpay-pick') || '';
          if (searchInput) searchInput.value = npItem;
          state.query = npItem;
          nonpayLimit = 50;
          renderDistrictChips();
          renderChips();
          renderResults();
          scrollToToolbar();
          return;
        }
        var npMore = event.target.closest ? event.target.closest('[data-nonpay-more]') : null;
        if (npMore) {
          nonpayLimit += 50;
          renderResults();
          return;
        }
        /* 💉 비급여 세부 코드 필터 칩 (예: 대상포진 전체 · 싱그릭스 · 스카이조스터 · 조스타박스) */
        var npCodeBtn = event.target.closest ? event.target.closest('[data-nonpay-code]') : null;
        if (npCodeBtn) {
          nonpayCode = +npCodeBtn.getAttribute('data-nonpay-code');
          nonpayLimit = 50;
          renderDistrictChips();
          renderChips();
          renderResults();
          return;
        }
        var npAllDist = event.target.closest ? event.target.closest('[data-nonpay-alldistrict]') : null;
        if (npAllDist) {
          state.district = 'all';
          updateDaisoLink();
          updateMartCalLink();
          renderDistrictChips();
          updateOpenNowStat();
          renderChips();
          renderResults();
          syncDistrictUrl();
          return;
        }
        /* 💉 비급여 정렬 칩: 가격 낮은순 · 가격 높은순 · 📍 가까운 순 · 이름순 */
        var npSortBtn = event.target.closest ? event.target.closest('[data-nonpay-sort]') : null;
        if (npSortBtn) {
          var nps = npSortBtn.getAttribute('data-nonpay-sort');
          if (nps === 'near') {
            if (npGeo) {
              nonpaySort = 'near'; nonpayLimit = 50; renderResults();
              showToast('📍 내 위치 기준 가까운 순으로 정렬했어요.');
            } else {
              npSortBtn.classList.add('is-loading');
              npRequestGeo(function () {
                npSortBtn.classList.remove('is-loading');
                nonpaySort = 'near'; nonpayLimit = 50; renderResults();
                showToast('📍 내 위치 기준 가까운 순으로 정렬했어요.');
              }, function (why) {
                npSortBtn.classList.remove('is-loading');
                nonpaySort = 'lo'; nonpayLimit = 50; renderResults();
                showToast(why === 'unsupported' ? '이 기기에서는 위치 정보를 사용할 수 없어요.' : '위치 권한을 허용하면 가까운 순으로 정렬할 수 있어요.');
              });
            }
          } else {
            nonpaySort = nps; nonpayLimit = 50; renderResults();
          }
          return;
        }
        /* 🗺️ 목록 | 지도 보기 전환 */
        var npViewBtn = event.target.closest ? event.target.closest('[data-nonpay-view]') : null;
        if (npViewBtn) {
          var npv = npViewBtn.getAttribute('data-nonpay-view');
          if (npv === nonpayView) return;
          nonpayView = npv;
          if (npv === 'map') npMapFailed = false;
          renderResults();
          if (npv === 'map') {
            try {
              var vbar = resultArea.querySelector('.npm-viewbar');
              if (vbar) window.scrollTo({ top: Math.max(0, vbar.getBoundingClientRect().top + (window.pageYOffset || 0) - 70), behavior: 'smooth' });
            } catch (e) {}
          }
          return;
        }
        var npOpen = event.target.closest ? event.target.closest('[data-nonpay-open]') : null;
        if (npOpen) {
          window.open('../nonpay/?q=' + encodeURIComponent(npOpen.getAttribute('data-nonpay-open') || ''), '_blank', 'noopener');
          return;
        }
        /* 카드의 '📍 이 장소 기준 가까운 순' — GPS 없이도 그 장소를 기준점으로 거리 정렬 */
        var nearBaseBtn = event.target.closest ? event.target.closest('[data-near-lat]') : null;
        if (nearBaseBtn) {
          var nlat = parseFloat(nearBaseBtn.getAttribute('data-near-lat'));
          var nlng = parseFloat(nearBaseBtn.getAttribute('data-near-lng'));
          var nname = nearBaseBtn.getAttribute('data-near-name') || '이 장소';
          if (isFinite(nlat) && isFinite(nlng)) {
            geo = { mode: 'place', name: nname, lat: nlat, lng: nlng };
            updateNearbyUi();
            renderResults();
            showToast('📍 ' + nname + ' 주변순으로 정렬했어요.');
          }
          return;
        }
        /* 카드 '더보기 ▾ / 접기 ▴' — 상세(.card-more)를 열고 닫는다. */
        var cardMoreBtn = event.target.closest ? event.target.closest('[data-card-more]') : null;
        if (cardMoreBtn) {
          var cardMoreId = cardMoreBtn.getAttribute('aria-controls') || '';
          var cardMorePanel = cardMoreId ? document.getElementById(cardMoreId) : null;
          if (cardMorePanel) {
            var cardMoreOpen = cardMoreBtn.getAttribute('aria-expanded') === 'true';
            cardMorePanel.hidden = cardMoreOpen;
            cardMoreBtn.setAttribute('aria-expanded', cardMoreOpen ? 'false' : 'true');
            cardMoreBtn.textContent = cardMoreOpen ? '더보기 ▾' : '접기 ▴';
          }
          return;
        }
        var copyMapBtn = event.target.closest ? event.target.closest('[data-copy-url]') : null;
        if (copyMapBtn) {
          var copyUrl = copyMapBtn.getAttribute('data-copy-url') || '';
          var copyLabel = copyMapBtn.getAttribute('data-copy-label') || '지도';
          if (copyUrl) {
            copyTextToClipboard(copyUrl, function (ok) {
              showToast(ok
                ? copyLabel + ' 링크를 복사했어요'
                : copyLabel + ' 링크 복사가 안 됐어요. 브라우저 주소창에 붙여넣어 확인해 주세요.');
            });
          }
          return;
        }
        /* 주소 옆 📋 — 카드 주소를 클립보드로 복사하고 토스트로 알려 준다 */
        var copyAddrBtn = event.target.closest ? event.target.closest('[data-copy-addr]') : null;
        if (copyAddrBtn) {
          var copyAddr = copyAddrBtn.getAttribute('data-copy-addr') || '';
          if (copyAddr) {
            copyTextToClipboard(copyAddr, function (ok) {
              showToast(ok
                ? '주소를 복사했어요'
                : '주소 복사가 안 됐어요. 주소를 길게 눌러 복사해 주세요.');
            });
          }
          return;
        }
        var listMoreBtn = event.target.closest ? event.target.closest('[data-list-more]') : null;
        if (listMoreBtn) {
          listLimit += LIST_PAGE_SIZE;
          renderResults();
          return;
        }
        if (!event.target.closest || !event.target.closest('#resetFilter')) return;
        state.tier = 'all';
        state.kind = 'all';
        state.medical = 'all';
        state.medType = 'all';
        state.dept = 'all';
        state.medDeptMore = false;
        state.price = 'all';
        state.foodKind = 'all';
        state.foodReview = 'all';
        state.foodSort = 'sum';
        state.playSort = 'base';
        state.playSub = 'all';
        state.tourSort = 'base';
        state.vetSort = 'base';
        state.studioSort = 'base';
        state.parkingKind = 'all';
        state.parkingFee = 'all';
        state.parkType = 'all';
        state.libraryKind = 'all';
        state.tourKind = 'all';
        state.tourSub = 'all';
        state.tourInfant = 'all';
        state.festStatus = 'all';
        state.festMonth = 'all';
        state.festKind = 'all';
        state.martFilter = 'all';
        state.marketFilter = 'all';
        state.vetKind = 'all';
        state.vetSub = 'all';
        state.district = 'all';
        state.query = '';
        updateDaisoLink();
        updateMartCalLink();
        if (searchInput) searchInput.value = '';
        renderDistrictChips();
        updateOpenNowStat();
        renderChips();
        renderResults();
        syncDistrictUrl();
      });
      /* <details class="nearby-parking"> 는 열릴 때만(toggle, 캐치 단계) 목록을 채워
         카드가 많아도 DOM을 가볍게 유지한다. */
      resultArea.addEventListener('toggle', function (event) {
        var det = event.target;
        if (det && det.classList && det.classList.contains('nearby-parking') && det.open) {
          fillNearbyParking(det);
        }
      }, true);
    }

    function scrollToToolbar() {
      if (!toolbar) return;
      var top = toolbar.getBoundingClientRect().top + window.pageYOffset - 150;
      if (window.pageYOffset > top || Math.abs(window.pageYOffset - top) > 4) {
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }
    }

    tabBtns.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var id = tab.getAttribute('data-tab');
        if (id === state.tab) return;
        activateTab(id);
        scrollToToolbar();
      });

      tab.addEventListener('keydown', function (event) {
        var idx = TAB_ORDER.indexOf(tab.getAttribute('data-tab'));
        var next = null;
        if (event.key === 'ArrowRight') next = TAB_ORDER[(idx + 1) % TAB_ORDER.length];
        if (event.key === 'ArrowLeft') next = TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length];
        if (event.key === 'Home') next = TAB_ORDER[0];
        if (event.key === 'End') next = TAB_ORDER[TAB_ORDER.length - 1];
        if (!next) return;
        event.preventDefault();
        activateTab(next);
        var nextTab = tabBtns.filter(function (t) { return t.getAttribute('data-tab') === next; })[0];
        if (nextTab) nextTab.focus();
      });
    });

    function resolveHash(hash) {
      var h = String(hash || '').replace('#', '').trim();
      if (h.indexOf('region-') === 0) return null;
      if (!h) return null;
      if (h === 'public') return { tab: 'play-all', kind: '공공 놀이터' };
      if (h === 'free') return { tab: 'play-all', tier: 'free' };
      if (h === 'paid' || h === 'under10k' || h === 'over10k') return { tab: 'play-all', tier: 'paid' };
      if (h === 'playground') return { tab: 'play-all', kind: '일반 놀이터' };
      if (h === 'play') return { tab: 'play-all' };
      if (h === 'matjip' || h === 'cafe' || h === 'restaurant' || h === 'foods') return { tab: 'food' };
      if (h === 'pet' || h === 'pets' || h === 'dog') return { tab: 'vet' };
      if (TAB_MAP[h]) return { tab: h };
      return null;
    }

    window.addEventListener('hashchange', function () {
      if (!data) return;
      var resolved = resolveHash(window.location.hash);
      if (!resolved) return;
      if (resolved.tab === state.tab && (resolved.kind || 'all') === state.kind && (resolved.tier || 'all') === state.tier) return;
      activateTab(resolved.tab, { silent: true, kind: resolved.kind, tier: resolved.tier });
    });

    /* ----- 지역 데이터 불러오기 (동적 로딩 + 시·군·구 파라미터) ----- */
    function showNotFound(regionId) {
      meta = null; data = null;
      if (resultArea) {
        var backHref = hashEnabled ? '../index.html' : '#hub';
        resultArea.innerHTML = '<div class="empty-state">' +
          '<span aria-hidden="true">🧭</span>' +
          '<strong>지역 페이지를 찾을 수 없어요</strong>' +
          '<p>요청한 지역(' + esc(regionId || '') + ')을 찾지 못했어요. 전국 허브에서 다시 골라 주세요.</p>' +
          '<a class="btn btn-outline" href="' + backHref + '" data-nav-back>전국 허브로 가기</a>' +
          '</div>';
        if (countEl) countEl.textContent = '';
        if (districtEl) districtEl.innerHTML = '';
        if (chipsEl) chipsEl.innerHTML = '';
      }
    }

    function load(regionId, opts) {
      opts = opts || {};
      return new Promise(function (resolve) {
        var store = window.YookaonData;
        var nextMeta = store && store.getMeta(regionId);
        if (!nextMeta) {
          showNotFound(regionId);
          resolve(false);
          return;
        }
        meta = nextMeta;
        data = null;
        renderRegionSelect();
        updateDaisoLink();
        updateMartCalLink();
        if (resultArea) {
          resultArea.innerHTML = '<div class="loading-state" role="status">⏳ ' + esc(meta.name) + ' 지역 데이터를 불러오는 중…</div>';
        }
        if (districtEl) districtEl.innerHTML = '';
        if (chipsEl) chipsEl.innerHTML = '';
        if (countEl) countEl.textContent = '';

        loadRegionScript(regionId, function (ok) {
          var loaded = window.YookaonData.getRegion(regionId);
          if (!ok || !loaded) {
            showNotFound(regionId);
            resolve(false);
            return;
          }
          data = loaded;
          parkingIndex = null;
          fillHeader();
          var wanted = opts.district || (hashEnabled ? getQueryParam('district') : '') || 'all';
          wanted = String(wanted).trim();
          if (wanted && wanted !== 'all' && (data.districts || []).indexOf(wanted) !== -1) state.district = wanted;
          else state.district = 'all';
          updateDaisoLink();
          updateMartCalLink();
          updateOpenNowStat();
          renderDistrictChips();
          updateNearbyUi();
          var initial = hashEnabled ? resolveHash(window.location.hash) : null;
          if (initial) activateTab(initial.tab, { silent: true, kind: initial.kind, tier: initial.tier });
          else activateTab('play-all', { silent: true });
          /* 복합몰·마트·시장 탭 숫자(복합몰·마트 + 시장 합계)는 marts_all.js·traditional_markets.js를 불러와야
             알 수 있어서, 첫 화면이 뜬 뒤 조용히 미리 불러와 12칸 탭의 숫자가 비어 보이지 않게 한다. */
          /* 요금비교·관광지·반려동물 탭 배지 숫자도 extra 파일(관광지·축제·공원·도서관·동물병원)을 불러와야
             정확히 셀 수 있어서, 첫 화면이 뜬 뒤 조용히 미리 불러와 배지 숫자를 실시간으로 맞춘다.
             (데이터 절약 모드·2G는 건너뛰고, 탭을 직접 열 때 그대로 지연 로드한다) */
          if (!(data.tabs && data.tabs.tour)) {
            var prefetchExtra = function () {
              if (!meta || meta.id !== regionId || !data) return;
              var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
              if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;
              loadExtraScript(regionId, function (ok) {
                if (!ok || !data || !meta || meta.id !== regionId) return;
                fillHeader();
              });
            };
            if (window.requestIdleCallback) window.requestIdleCallback(prefetchExtra, { timeout: 2500 });
            else setTimeout(prefetchExtra, 1200);
          }
          if (!(data.tabs && data.tabs.mart)) {
            setTimeout(function () {
              if (!meta || meta.id !== regionId) return;
              var pre = { marts: false, markets: false }, preLeft = 2;
              var preDone = function () {
                preLeft--;
                if (preLeft > 0) return;
                if (!data || !meta || meta.id !== regionId) return;
                if (pre.marts && !(data.tabs && data.tabs.mart) && window.YOOKAON_MARTS && window.YOOKAON_MARTS.regions) attachMartData(regionId);
                if (pre.markets && !(data.tabs && data.tabs.market) && window.TRADITIONAL_MARKETS && window.TRADITIONAL_MARKETS.items) attachMarketData(regionId);
                fillHeader();
              };
              loadMartsScript(regionId, function (ok) { pre.marts = ok; preDone(); });
              loadMarketsScript(function (ok) { pre.markets = ok; preDone(); });
            }, 900);
          }
          resolve(true);
        });
      });
    }

    /* 🧳 목록 끝·푸터 위 하단 슬림 여행 제휴 바 (승인 링크 상수는 이 컨트롤러 안에 있다) */
    initBottomAffiliate();

    return {
      load: load,
      activateTab: activateTab,
      setDistrict: function (d) {
        state.district = d || 'all';
        updateDaisoLink();
        updateMartCalLink();
        updateOpenNowStat();
        renderDistrictChips();
        renderChips();
        renderResults();
        syncDistrictUrl();
      },
      getState: function () { return state; },
      getData: function () { return data; },
      rerender: function () { renderResults(); }
    };
  }

  /* ======================================================================
     💬 기능·장소 요청 모달
     ====================================================================== */
  function initRequestModal() {
    var modal = document.getElementById('requestModal');
    if (!modal) return;
    var openBtns = $$('[data-open-request]');
    /* 💬 기능·장소 요청은 Google 설문으로 바로 여는 링크(a.fab-request)라 모달을 열 버튼이 없으면 초기화하지 않는다 */
    if (!openBtns.length) return;
    var closeBtns = $$('[data-close-request]', modal);
    var regionSel = document.getElementById('reqRegion');
    var nameEl = document.getElementById('reqName');
    var kindEl = document.getElementById('reqKind');
    var tierEl = document.getElementById('reqTier');
    var addrEl = document.getElementById('reqAddr');
    var memoEl = document.getElementById('reqMemo');
    var formLink = document.getElementById('requestFormLink');
    var copyBtn = document.getElementById('copyRequestBtn');
    var previewEl = document.getElementById('requestPreview');
    var lastFocused = null;

    var REQUEST_FORM_BASE = 'https://docs.google.com/forms/d/e/1FAIpQLSeiPcfv54WjBsWcippuDZDTiexA6uqVQoMLb0fyorAsLFidFA/viewform?usp=pp_url';
    var FORM_ENTRY = {
      region: 'entry.522074368',
      name: 'entry.1306816007',
      kind: 'entry.1601094930',
      memo: 'entry.797905350'
    };

    /* 모달의 종류 선택 → Google 설문의 4개 객관식 값 중 하나로 매핑 (그 외는 기타) */
    function mapKindToForm(kind) {
      var k = String(kind || '').trim();
      if (k === '실내 키즈카페' || k === '체험형 놀이공간' || k === '공공 놀이터' || k === '일반 놀이터' ||
          k.indexOf('놀이터') !== -1 || k.indexOf('키즈카페') !== -1) return '놀이터, 키즈카페';
      if (k === '소아과·병원' || k === '약국' || k.indexOf('병원') !== -1 || k.indexOf('약국') !== -1) return '병원, 약국';
      if (k === '맛집·카페' || k.indexOf('맛집') !== -1) return '맛집, 카페';
      return '기타';
    }

    function buildFormMemo() {
      var tier = tierEl ? tierEl.value : '';
      var addr = addrEl ? addrEl.value.trim() : '';
      var memo = memoEl ? memoEl.value.trim() : '';
      var parts = [];
      if (addr) parts.push('주소: ' + addr);
      if (tier) parts.push('가격대: ' + tier);
      if (memo) parts.push(memo);
      return parts.join(' / ');
    }

    function selectedRegionLabel() {
      if (!regionSel) return '';
      var opt = regionSel.options[regionSel.selectedIndex];
      return opt ? opt.textContent : '';
    }

    function buildRequestText() {
      var region = selectedRegionLabel();
      var name = nameEl ? nameEl.value.trim() : '';
      var kind = kindEl ? kindEl.value : '';
      var tier = tierEl ? tierEl.value : '';
      var addr = addrEl ? addrEl.value.trim() : '';
      var memo = memoEl ? memoEl.value.trim() : '';
      var lines = [
        '[오늘 뭐하고 놀지? 기능·장소 요청]',
        '• 지역: ' + (region || '(미선택)'),
        '• 장소명: ' + (name || '(미입력)'),
        '• 종류: ' + (kind || '(미선택)'),
        '• 가격대: ' + (tier || '(미선택)'),
        '• 주소: ' + (addr || '(미입력)'),
        '• 참고 링크·메모: ' + (memo || '(없음)')
      ];
      return lines.join('\n');
    }

    function updateRequestLinks() {
      var text = buildRequestText();
      if (previewEl) previewEl.textContent = text;
      var region = selectedRegionLabel();
      var name = nameEl ? nameEl.value.trim() : '';
      var kind = kindEl ? kindEl.value : '';
      if (formLink) {
        formLink.setAttribute('href', REQUEST_FORM_BASE +
          '&' + FORM_ENTRY.region + '=' + encodeURIComponent(region || '') +
          '&' + FORM_ENTRY.name + '=' + encodeURIComponent(name || '') +
          '&' + FORM_ENTRY.kind + '=' + encodeURIComponent(mapKindToForm(kind)) +
          '&' + FORM_ENTRY.memo + '=' + encodeURIComponent(buildFormMemo()));
      }
    }

    function openModal(trigger) {
      lastFocused = trigger || document.activeElement;
      if (regionSel) {
        var currentRegion = document.body.getAttribute('data-region');
        var meta = CURRENT_META || (window.YookaonData && window.YookaonApp && null);
        if (document.body.getAttribute('data-page') === 'region' || window.YookaonApp && document.body.getAttribute('data-view') === 'region') {
          var ctrlData = window.YookaonApp && window.YookaonApp.getController && window.YookaonApp.getController();
          var cur = ctrlData && ctrlData.getData && ctrlData.getData();
          var curId = (cur && cur.id) || currentRegion;
          if (curId) regionSel.value = curId;
        }
      }
      updateRequestLinks();
      modal.hidden = false;
      document.body.classList.add('modal-open');
      setTimeout(function () { if (nameEl) nameEl.focus(); }, 30);
    }

    function closeModal() {
      modal.hidden = true;
      document.body.classList.remove('modal-open');
      if (lastFocused && lastFocused.focus) { try { lastFocused.focus(); } catch (e) { /* noop */ } }
    }

    openBtns.forEach(function (btn) {
      btn.addEventListener('click', function () { openModal(btn); });
    });
    closeBtns.forEach(function (btn) {
      btn.addEventListener('click', closeModal);
    });
    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeModal();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !modal.hidden) closeModal();
    });

    [regionSel, nameEl, kindEl, tierEl, addrEl, memoEl].forEach(function (el) {
      if (!el) return;
      el.addEventListener('input', updateRequestLinks);
      el.addEventListener('change', updateRequestLinks);
    });

    function selectPreviewText() {
      if (!previewEl) return;
      try {
        var range = document.createRange();
        range.selectNodeContents(previewEl);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (e) { /* noop */ }
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = buildRequestText();
        var done = function () { showToast('제보 내용을 복사했어요. Google 설문의 참고 링크·메모 칸에 붙여넣어 주세요.'); };
        var manual = function () {
          selectPreviewText();
          showToast('이 기기에서는 자동 복사가 안 돼요. 미리보기 내용을 길게 눌러 복사해 주세요.');
        };
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, ta.value.length);
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          if (ok) done();
          else manual();
        } catch (e) {
          manual();
        }
      });
    }
  }

  /* ======================================================================
     ⭐ 내 저장 (찜 · 가봤어요) — 이 기기의 localStorage 에만 저장
     키: yookaon_saved_v1
     항목: { id, regionId, regionName, district, tab, tabLabel, name,
             categoryLabel, address, naverPlaceUrl, kakaoMapUrl,
             wish, visited, updatedAt }
     ====================================================================== */
  var SAVED_STORAGE_KEY = 'yookaon_saved_v1';
  var SAVED_TAB_LABELS = {
    'play-all': '놀이터·키즈카페',
    food: '맛집·카페',
    medical: '병원·약국',
    parking: '주차장',
    park: '공원',
    library: '도서관',
    tour: '관광지',
    festival: '축제·공연',
    mart: '복합몰·마트·시장',
    vet: '반려동물',
    studio: '사진관'
  };
  var savedStore = null;
  var savedFilter = 'all';

  function savedLoad() {
    if (savedStore) return savedStore;
    savedStore = {};
    try {
      var raw = window.localStorage ? window.localStorage.getItem(SAVED_STORAGE_KEY) : null;
      if (raw) {
        var parsed = JSON.parse(raw);
        var items = parsed && parsed.items ? parsed.items : parsed;
        if (items && typeof items === 'object') {
          Object.keys(items).forEach(function (k) {
            var e = items[k];
            if (e && typeof e === 'object' && e.id && (e.wish || e.visited)) savedStore[e.id] = e;
          });
        }
      }
    } catch (e) { savedStore = {}; }
    return savedStore;
  }

  function savedPersist() {
    try {
      if (!window.localStorage) return false;
      window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify({ version: 1, items: savedLoad() }));
      return true;
    } catch (e) { return false; }
  }

  function savedEntries() {
    var store = savedLoad();
    return Object.keys(store).map(function (k) { return store[k]; })
      .sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
  }

  function savedCounts() {
    var list = savedEntries();
    var wish = 0, visited = 0;
    list.forEach(function (e) { if (e.wish) wish++; if (e.visited) visited++; });
    return { total: list.length, wish: wish, visited: visited };
  }

  /* 저장 항목 고유 키: ${regionId}:${tab}:${item.naverPlaceId || item.id || item.name} */
  function savedPlaceKey(regionId, tab, item) {
    var pid = naverPlaceIdOf(item) ||
      (item && item.id != null && item.id !== '' ? String(item.id) : '') ||
      (item && item.name != null ? String(item.name) : '');
    return String(regionId || '') + ':' + String(tab || '') + ':' + pid;
  }

  function savedDataAttrs(c) {
    return ' data-save-key="' + esc(c.key) + '"' +
      ' data-save-region="' + esc(c.regionId) + '"' +
      ' data-save-region-name="' + esc(c.regionName) + '"' +
      ' data-save-district="' + esc(c.district) + '"' +
      ' data-save-tab="' + esc(c.tab) + '"' +
      ' data-save-tab-label="' + esc(c.tabLabel) + '"' +
      ' data-save-name="' + esc(c.name) + '"' +
      ' data-save-category="' + esc(c.categoryLabel) + '"' +
      ' data-save-address="' + esc(c.address) + '"' +
      ' data-save-naver="' + esc(c.naver) + '"' +
      ' data-save-kakao="' + esc(c.kakao) + '"';
  }

  function savedPillHtml(field, on) {
    var cls = field === 'wish' ? 'save-pill save-wish' : 'save-pill save-visited';
    var label = field === 'wish' ? (on ? '★ 찜' : '☆ 찜') : (on ? '✓ 가봤어요' : '가봤어요');
    return '<button type="button" class="' + cls + (on ? ' is-active' : '') + '" data-save-toggle="' + field + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>';
  }

  /* 카드용 저장 버튼 한 줄 (지도 버튼 바로 위) — ★ 찜 · 가봤어요 · 📍 가까운 순을 한 줄에 둔다. */
  function savedCardRowHtml(c, extraHtml) {
    var cur = savedLoad()[c.key];
    return '<div class="save-row"' + savedDataAttrs(c) + ' role="group" aria-label="내 저장">' +
      savedPillHtml('wish', !!(cur && cur.wish)) +
      savedPillHtml('visited', !!(cur && cur.visited)) +
      (extraHtml || '') +
      '</div>';
  }

  function savedEntryFromEl(el) {
    return {
      id: el.getAttribute('data-save-key') || '',
      regionId: el.getAttribute('data-save-region') || '',
      regionName: el.getAttribute('data-save-region-name') || '',
      district: el.getAttribute('data-save-district') || '',
      tab: el.getAttribute('data-save-tab') || '',
      tabLabel: el.getAttribute('data-save-tab-label') || '',
      name: el.getAttribute('data-save-name') || '',
      categoryLabel: el.getAttribute('data-save-category') || '',
      address: el.getAttribute('data-save-address') || '',
      naverPlaceUrl: el.getAttribute('data-save-naver') || '',
      kakaoMapUrl: el.getAttribute('data-save-kakao') || '',
      wish: false,
      visited: false,
      updatedAt: 0
    };
  }

  function savedSetPill(btn, field, on) {
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = field === 'wish' ? (on ? '★ 찜' : '☆ 찜') : (on ? '✓ 가봤어요' : '가봤어요');
  }

  /* 같은 장소의 카드 버튼 · 모달 버튼 · 개수 배지를 한 번에 맞춘다. */
  function savedSyncKey(key) {
    var cur = savedLoad()[key] || null;
    var nodes = document.querySelectorAll('[data-save-key]');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.getAttribute('data-save-key') !== key) continue;
      var wb = node.querySelector('[data-save-toggle="wish"]');
      var vb = node.querySelector('[data-save-toggle="visited"]');
      if (wb) savedSetPill(wb, 'wish', !!(cur && cur.wish));
      if (vb) savedSetPill(vb, 'visited', !!(cur && cur.visited));
      node.classList.toggle('is-saved', !!cur);
    }
    savedUpdateBadges();
  }

  function savedUpdateBadges() {
    var c = savedCounts();
    $$('[data-saved-count]').forEach(function (el) {
      el.textContent = String(c.total);
      el.hidden = c.total === 0;
    });
    $$('[data-open-saved]').forEach(function (btn) {
      btn.classList.toggle('has-saved', c.total > 0);
    });
    $$('[data-saved-filter]').forEach(function (btn) {
      var f = btn.getAttribute('data-saved-filter');
      var n = f === 'all' ? c.total : (f === 'wish' ? c.wish : c.visited);
      var cnt = btn.querySelector('[data-saved-filter-count]');
      if (cnt) cnt.textContent = String(n);
      btn.classList.toggle('is-active', f === savedFilter);
      btn.setAttribute('aria-selected', f === savedFilter ? 'true' : 'false');
    });
  }

  function savedToggle(el, field) {
    var entry = savedEntryFromEl(el);
    if (!entry.id) return null;
    var store = savedLoad();
    var cur = store[entry.id];
    if (!cur) {
      cur = entry;
    } else {
      ['regionId', 'regionName', 'district', 'tab', 'tabLabel', 'name', 'categoryLabel', 'address', 'naverPlaceUrl', 'kakaoMapUrl']
        .forEach(function (k) { if (entry[k]) cur[k] = entry[k]; });
    }
    cur[field] = !cur[field];
    cur.updatedAt = Date.now();
    if (!cur.wish && !cur.visited) delete store[entry.id];
    else store[entry.id] = cur;
    savedPersist();
    savedSyncKey(entry.id);
    return store[entry.id] || null;
  }

  /* 내 저장 항목은 kind 필드가 없으므로 저장 당시 탭(tab)·분류(categoryLabel)로
     주소 검색 대상(공원·주차장·도서관·공공 놀이터)을 판별한다. */
  function savedAddressSearchMode(e) {
    var tab = String((e && e.tab) || '');
    if (tab === 'park' || tab === 'parking' || tab === 'library') return true;
    if (tab === 'play-all' && /^공공 놀이터/.test(String((e && e.categoryLabel) || ''))) return true;
    return false;
  }
  function savedRowHtml(e) {
    var meta = [e.regionName, e.district, e.tabLabel].filter(Boolean).join(' · ');
    var nameForUrl = e.name || '';
    /* 공원·주차장·도서관·공공 놀이터는 깨끗한 도로명/지번 주소로 지도를 검색한다. */
    var savedAddrQuery = savedAddressSearchMode(e) ? cleanAddressForMap(e.address || '') : '';
    if (savedAddrQuery && !hasAddressNumber(savedAddrQuery)) savedAddrQuery = '';
    /* 저장해 둔 예전 검색 링크(시설명만 들어간 주소)는 시·도·시·군·구·동이 들어간 새 검색어로 다시 만든다.
       네이버 플레이스 상세 링크(m.place.naver.com/place/<id>)는 그대로 둔다. */
    var savedQuery = savedAddrQuery || mapQueryText({ name: nameForUrl, district: e.district || '', address: e.address || '' });
    var savedNaver = /^https:\/\/m\.place\.naver\.com\/place\/\d+/.test(e.naverPlaceUrl || '')
      ? e.naverPlaceUrl
      : naverSearchUrl(savedQuery);
    var c = {
      key: e.id,
      regionId: e.regionId || '',
      regionName: e.regionName || '',
      district: e.district || '',
      tab: e.tab || '',
      tabLabel: e.tabLabel || '',
      name: nameForUrl,
      categoryLabel: e.categoryLabel || '',
      address: e.address || '',
      naver: savedNaver,
      kakao: kakaoSearchUrl(savedQuery)
    };
    return '<article class="saved-row"' + savedDataAttrs(c) + '>' +
      '<div class="saved-row-head">' +
        '<p class="saved-meta">' + esc(meta) + '</p>' +
        '<button type="button" class="saved-del" data-save-delete aria-label="' + esc(nameForUrl) + ' 저장에서 삭제">✕</button>' +
      '</div>' +
      '<h3 class="saved-name">' + esc(nameForUrl) + (e.categoryLabel ? ' <small>' + esc(e.categoryLabel) + '</small>' : '') + '</h3>' +
      (e.address ? '<p class="saved-addr">📍 ' + esc(e.address) + '</p>' : '') +
      '<div class="saved-row-actions">' +
        savedPillHtml('wish', !!e.wish) +
        savedPillHtml('visited', !!e.visited) +
        '<a class="saved-map-link" href="' + esc(c.naver) + '">🗺️ 지도 보기</a>' +
      '</div>' +
      '</article>';
  }

  function renderSavedModal() {
    var listEl = document.getElementById('savedList');
    if (!listEl) return;
    var all = savedEntries();
    var list = all.filter(function (e) {
      if (savedFilter === 'wish') return !!e.wish;
      if (savedFilter === 'visited') return !!e.visited;
      return true;
    });
    if (!all.length) {
      listEl.innerHTML = '<div class="saved-empty">' +
        '<span aria-hidden="true">⭐</span>' +
        '<strong>아직 저장한 곳이 없어요</strong>' +
        '<p>마음에 드는 곳의 ☆ 찜이나 가봤어요 버튼을 눌러 보세요!</p>' +
        '</div>';
    } else if (!list.length) {
      listEl.innerHTML = '<div class="saved-empty is-small">' +
        '<strong>' + (savedFilter === 'wish' ? '찜한 곳이 아직 없어요' : '가봤어요로 표시한 곳이 아직 없어요') + '</strong>' +
        '<p>다른 필터를 눌러 저장한 곳을 확인해 보세요.</p>' +
        '</div>';
    } else {
      listEl.innerHTML = list.map(savedRowHtml).join('');
    }
    savedUpdateBadges();
  }

  /* ======================================================================
     🔍 헤더 '검색창으로 이동' 버튼 (지역 페이지)
     — 현재 탭에 보이는 검색창(#itemSearch)이 스티키 헤더 위로 스크롤되면
       헤더 오른쪽(← 전국 허브 옆)에 동그란 🔍 버튼을 보여 주고,
       누르면 검색창을 헤더 바로 아래로 올린 뒤 포커스한다.
     ====================================================================== */
  function initSearchJump() {
    var btn = document.getElementById('headerSearchJump');
    if (!btn) return;
    var header = document.querySelector('.site-header');
    var ticking = false;

    function visibleSearchInput() {
      var list = $$('#itemSearch');
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
        var r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return el;
      }
      return null;
    }

    function update() {
      ticking = false;
      var input = visibleSearchInput();
      var show = false;
      if (input && header) {
        var hb = header.getBoundingClientRect().bottom;
        var ir = input.getBoundingClientRect();
        /* 검색창이 스티키 헤더 위로 완전히 지나갔을 때만 보여 준다. */
        show = ir.bottom <= hb + 1;
      }
      btn.classList.toggle('is-visible', show);
    }

    function schedule() {
      if (ticking) return;
      ticking = true;
      if (window.requestAnimationFrame) window.requestAnimationFrame(update);
      else setTimeout(update, 60);
    }

    btn.addEventListener('click', function () {
      var input = visibleSearchInput();
      if (!input) { update(); return; }
      /* 모바일 키보드가 바로 열리도록 클릭 처리 안에서 먼저 포커스한다. */
      try { input.focus({ preventScroll: true }); } catch (e) { try { input.focus(); } catch (e2) { /* noop */ } }
      var headerH = header ? header.getBoundingClientRect().height : 0;
      var y = input.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop || 0) - headerH - 10;
      if (y < 0) y = 0;
      if (window.scrollTo) {
        try { window.scrollTo({ top: y, behavior: 'smooth' }); }
        catch (e) { window.scrollTo(0, y); }
      }
      /* 스크롤이 끝난 뒤 포커스가 풀렸으면(모바일 브라우저) 한 번 더 잡아 준다. */
      setTimeout(function () {
        if (document.activeElement === input) return;
        var ae = document.activeElement;
        if (!ae || ae === document.body || ae === btn) {
          try { input.focus({ preventScroll: true }); } catch (e) { /* noop */ }
        }
      }, 450);
      update();
    });

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    refreshSearchJump = schedule;
    update();
  }

  /* 아래로 스크롤해 위쪽 '내 저장' 버튼이 가려지면 플로팅 버튼을 보여 준다. */
  function initSavedFabReveal() {
    var fabs = $$('.fab-saved');
    if (!fabs.length) return;
    var ticking = false;
    function update() {
      ticking = false;
      var anchors = $$('[data-open-saved]:not(.fab-saved)');
      var anchor = anchors.length ? anchors[0] : null;
      var show = false;
      if (anchor) {
        var r = anchor.getBoundingClientRect();
        show = r.bottom < 70;
      } else {
        show = window.pageYOffset > 300;
      }
      fabs.forEach(function (f) { f.classList.toggle('is-visible', show); });
    }
    function onScroll() {
      if (ticking) return;
      ticking = true;
      if (window.requestAnimationFrame) window.requestAnimationFrame(update);
      else setTimeout(update, 60);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  }

  function initSaved() {
    var modal = document.getElementById('savedModal');
    var lastFocused = null;

    function openSaved(trigger) {
      if (!modal) return;
      lastFocused = trigger || document.activeElement;
      savedFilter = 'all';
      renderSavedModal();
      modal.hidden = false;
      document.body.classList.add('modal-open');
      var closeBtn = modal.querySelector('[data-close-saved]');
      setTimeout(function () { if (closeBtn) closeBtn.focus(); }, 30);
    }
    function closeSaved() {
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      if (!document.querySelector('.modal-backdrop:not([hidden])')) {
        document.body.classList.remove('modal-open');
      }
      if (lastFocused && lastFocused.focus) { try { lastFocused.focus(); } catch (e) { /* noop */ } }
    }

    document.addEventListener('click', function (event) {
      var t = event.target;
      if (!t || !t.closest) return;
      var openBtn = t.closest('[data-open-saved]');
      if (openBtn) { event.preventDefault(); openSaved(openBtn); return; }
      var closeBtn = t.closest('[data-close-saved]');
      if (closeBtn) { closeSaved(); return; }
      if (modal && event.target === modal) { closeSaved(); return; }

      var filterBtn = t.closest('[data-saved-filter]');
      if (filterBtn) {
        savedFilter = filterBtn.getAttribute('data-saved-filter') || 'all';
        renderSavedModal();
        return;
      }

      var delBtn = t.closest('[data-save-delete]');
      if (delBtn) {
        var rowD = delBtn.closest('[data-save-key]');
        var keyD = rowD ? rowD.getAttribute('data-save-key') : '';
        var st = savedLoad();
        if (keyD && st[keyD]) {
          delete st[keyD];
          savedPersist();
          savedSyncKey(keyD);
          renderSavedModal();
          showToast('🗑️ 내 저장에서 지웠어요.');
        }
        return;
      }

      var pill = t.closest('[data-save-toggle]');
      if (pill) {
        var scope = pill.closest('[data-save-key]');
        if (!scope) return;
        var inModal = !!(modal && modal.contains(scope));
        var field = pill.getAttribute('data-save-toggle') === 'visited' ? 'visited' : 'wish';
        var after = savedToggle(scope, field);
        if (modal && !modal.hidden) renderSavedModal();
        if (field === 'visited' && !inModal) {
          /* 목록 카드에서 '가봤어요'를 누르면 바로 다시 그려 맨 아래(해제 시 제자리)로 옮긴다. */
          var ctrl = window.YookaonApp && window.YookaonApp.getController && window.YookaonApp.getController();
          if (ctrl && ctrl.rerender) ctrl.rerender();
          showToast(after && after.visited ? '가봤어요 표시 — 목록 맨 아래로 내렸어요' : '가봤어요 해제');
          return;
        }
        if (!after) showToast('🗑️ 저장에서 지웠어요.');
        else if (field === 'wish') showToast(after.wish ? '★ 찜에 담았어요. ⭐ 내 저장에서 모아 볼 수 있어요.' : '☆ 찜을 해제했어요.');
        else showToast(after.visited ? '✓ 가봤어요로 표시했어요.' : '가봤어요 표시를 해제했어요.');
        return;
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && modal && !modal.hidden) closeSaved();
    });

    savedUpdateBadges();
    renderSavedModal();
    initSavedFabReveal();
  }

  /* ======================================================================
     📲 앱 설치 (PWA) — beforeinstallprompt 프롬프트 + 설치 안내 모달
     ====================================================================== */
  function initInstallApp() {
    var deferredPrompt = null;
    var installBtns = $$('[data-install-app]');
    var modal = document.getElementById('installModal');
    var lastFocused = null;

    function isStandalone() {
      try {
        return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
          window.navigator.standalone === true;
      } catch (e) {
        return false;
      }
    }

    function hideInstallButtons() {
      installBtns.forEach(function (btn) { btn.hidden = true; });
    }

    function openGuide(trigger) {
      if (!modal) return;
      lastFocused = trigger || document.activeElement;
      modal.hidden = false;
      document.body.classList.add('modal-open');
      var closeBtn = modal.querySelector('[data-close-install]');
      setTimeout(function () { if (closeBtn) closeBtn.focus(); }, 30);
    }

    function closeGuide() {
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      if (!document.querySelector('.modal-backdrop:not([hidden])')) {
        document.body.classList.remove('modal-open');
      }
      if (lastFocused && lastFocused.focus) { try { lastFocused.focus(); } catch (e) { /* noop */ } }
    }

    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      deferredPrompt = event;
      if (isStandalone()) hideInstallButtons();
    });

    window.addEventListener('appinstalled', function () {
      deferredPrompt = null;
      hideInstallButtons();
      showToast('📲 홈 화면에 오늘 뭐하고 놀지? 앱을 설치했어요!');
    });

    installBtns.forEach(function (btn) {
      btn.hidden = isStandalone();
      btn.addEventListener('click', function () {
        if (deferredPrompt) {
          var promptEvent = deferredPrompt;
          deferredPrompt = null;
          try {
            promptEvent.prompt();
            if (promptEvent.userChoice && promptEvent.userChoice.then) {
              promptEvent.userChoice.then(function (choice) {
                if (choice && choice.outcome === 'accepted') hideInstallButtons();
              }).catch(function () {});
            }
          } catch (e) {
            openGuide(btn);
          }
          return;
        }
        openGuide(btn);
      });
    });

    document.addEventListener('click', function (event) {
      var t = event.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-close-install]')) { closeGuide(); return; }
      if (modal && event.target === modal) closeGuide();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && modal && !modal.hidden) closeGuide();
    });
  }

  /* ======================================================================
     📤 친구에게 추천 — Web Share API(모바일) · 안 되면 링크 복사 + 토스트
     ====================================================================== */
  function initShareApp() {
    var shareBtns = $$('[data-share-app]');
    if (!shareBtns.length) return;

    var SHARE_TITLE = '오늘 뭐하고 놀지?';
    /* 제목과 같은 문구를 text에 또 넣으면 카톡 공유에서 "오늘 뭐하고 놀지? - 오늘 뭐하고 놀지?"처럼 두 번 찍히므로,
       공유 페이로드에는 제목·URL만 싣고(빈 text 생략), 링크 복사문은 '오늘 뭐하고 놀지? <주소>' 한 줄로 만든다. */
    var HUB_URL = 'https://kids-info-kr.github.io/';
    var COPY_TOAST = '🔗 링크를 복사했어요! 친구에게 붙여넣어 공유해 보세요.';

    function currentShareUrl() {
      if (document.body.getAttribute('data-page') === 'region') {
        /* GA 제외용 ?noga=1 이 주소에 남아 있어도 친구에게 전해지지 않게 뺀다 */
        try {
          var u = new URL(window.location.href);
          u.searchParams.delete('noga');
          return u.toString();
        } catch (e) { return window.location.href; }
      }
      return HUB_URL;
    }

    function copyAndToast(url) {
      function finish(ok) {
        showToast(ok ? COPY_TOAST : '링크 복사가 안 됐어요. 주소창의 주소를 복사해 친구에게 보내 주세요.');
      }
      var copyText = SHARE_TITLE + ' ' + url;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyText).then(function () { finish(true); }).catch(function () {
            finish(copyViaTextarea(copyText));
          });
          return;
        }
      } catch (e) { /* 아래 textarea 방식으로 이어서 시도 */ }
      finish(copyViaTextarea(copyText));
    }

    function share(url) {
      var payload = { title: SHARE_TITLE, url: url };
      if (typeof navigator.share === 'function') {
        try {
          var result = navigator.share(payload);
          if (result && typeof result.catch === 'function') {
            result.catch(function (err) {
              if (err && err.name === 'AbortError') return; /* 사용자가 공유를 취소해도 조용히 무시 */
              copyAndToast(url);
            });
          }
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      copyAndToast(url);
    }

    shareBtns.forEach(function (btn) {
      btn.addEventListener('click', function () { share(currentShareUrl()); });
    });
  }

  /* ---------- 🟡 골드박스 배너 카운트다운 (매일 07:00 한국 시간 기준) ---------- */
  function initGoldboxCountdown() {
    var nodes = document.querySelectorAll('[data-gb]');
    if (!nodes.length) return;
    function tick() {
      var now = nowSeoul();
      var target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7, 0, 0, 0);
      if (now.getTime() >= target.getTime()) {
        target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 7, 0, 0, 0);
      }
      var diff = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
      var h = Math.floor(diff / 3600), m = Math.floor((diff % 3600) / 60), s = diff % 60;
      for (var i = 0; i < nodes.length; i++) {
        var k = nodes[i].getAttribute('data-gb');
        nodes[i].textContent = pad2(k === 'h' ? h : (k === 'm' ? m : s));
      }
    }
    tick();
    setInterval(tick, 1000);
  }

  /* ---------- 시작 ---------- */
  function init() {
    initPlaceholderLinks();
    initRequestModal();
    initNaverMapIntent();
    initSaved();
    initSearchJump();
    initInstallApp();
    initShareApp();
    initGoldboxCountdown();

    var page = document.body.getAttribute('data-page');
    var regionRoot = document.getElementById('view-region');
    var controller = null;

    if (page === 'region' || (page === 'hub' && regionRoot)) {
      controller = createRegionController(regionRoot || document);
    }

    if (page === 'hub') {
      initHub(document);
    }

    if (page === 'region' && controller) {
      var id = getQueryParam('id') || document.body.getAttribute('data-region') || 'seoul';
      controller.load(id);
    }

    window.YookaonApp = {
      loadRegion: function (id, opts) { return controller ? controller.load(id, opts) : Promise.resolve(false); },
      getOpenStatus: getOpenStatus,
      formatGroupedSchedule: formatGroupedSchedule,
      getController: function () { return controller; },
      showToast: showToast
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
