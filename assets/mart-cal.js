/* ==========================================================================
   🛒 전국 대형마트 휴무일 달력 (/mart/) — mart-cal.js · 2026-12-29
   --------------------------------------------------------------------------
   · 데이터: assets/data/marts_all.js 의 window.YOOKAON_MARTS 를 그대로 재사용
     (새 수집 없음). 5개 대형마트 브랜드 —
       E 이마트 · T 트레이더스 · H 홈플러스 · L 롯데마트 · C 코스트코
   · 의무휴업 규칙 계산은 app.js 의 martIsHolidayToday 와 같은 방식:
       r: [[요일(0=일~6=토), 몇째(1~4)], …]  ·  m: [매월 일, …]
     s:'temp'(임시휴업) · s:'unk'(확인 필요) 는 의무휴업·영업 어느 쪽도 아니다.
   · 화면: 지역(전국+17개 시·도) + 브랜드 칩 → 월간 달력(날짜별 의무휴업
     매장 수) → 날짜를 누르면 아래 '선택 날짜 휴무 / 영업 매장 목록' 펼침.
   · FAQPage JSON-LD(#mcFaqLd)는 오늘·이번 주 일요일 기준으로 매번 채워 넣는다.
   ========================================================================== */
(function () {
  'use strict';

  var BRANDS = [
    { code: 'E', label: '이마트' },
    { code: 'T', label: '트레이더스' },
    { code: 'H', label: '홈플러스' },
    { code: 'L', label: '롯데마트' },
    { code: 'C', label: '코스트코' }
  ];
  var BRAND_LABEL = {};
  var BRAND_ORDER = {};
  BRANDS.forEach(function (b, i) { BRAND_LABEL[b.code] = b.label; BRAND_ORDER[b.code] = i; });

  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var NTH = ['', '첫째', '둘째', '셋째', '넷째', '다섯째'];
  var FALLBACK_REGIONS = [
    { id: 'seoul', name: '서울' }, { id: 'gyeonggi', name: '경기' }, { id: 'incheon', name: '인천' },
    { id: 'gangwon', name: '강원' },
    { id: 'chungnam', name: '충남' }, { id: 'chungbuk', name: '충북' }, { id: 'daejeon', name: '대전' }, { id: 'sejong', name: '세종' },
    { id: 'jeonbuk', name: '전북' }, { id: 'jeonnam', name: '전남' }, { id: 'gwangju', name: '광주' },
    { id: 'gyeongbuk', name: '경북' }, { id: 'gyeongnam', name: '경남' }, { id: 'busan', name: '부산' }, { id: 'daegu', name: '대구' }, { id: 'ulsan', name: '울산' },
    { id: 'jeju', name: '제주' }
  ];
  var HOME_KEY = 'yookaon_home_region_v1';
  var PAGE = 30;

  /* ---------------- 유틸 ---------------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) {
    var p = String(s || '').split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  /* 한국 시간(Asia/Seoul) 기준 '오늘' — 기기 시간대와 상관없이 계산한다 */
  function seoulToday() {
    var n = new Date();
    var t = new Date(n.getTime() + (n.getTimezoneOffset() + 540) * 60000);
    return new Date(t.getFullYear(), t.getMonth(), t.getDate());
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function koDate(d) { return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }

  /* ---------------- 데이터 (marts_all.js 재사용) ---------------- */
  var DATA = window.YOOKAON_MARTS || null;
  var REGIONS = (function () {
    var src = window.YOOKAON_REGIONS;
    var out = [];
    if (src && src.length) {
      for (var i = 0; i < src.length; i++) if (src[i] && src[i].id && src[i].name) out.push({ id: src[i].id, name: src[i].name });
    }
    if (!out.length) out = FALLBACK_REGIONS.slice();
    return out;
  })();
  var REG_BY_ID = {};
  var REG_IDX = {};
  REGIONS.forEach(function (r, i) { REG_BY_ID[r.id] = r; REG_IDX[r.id] = i; });

  var ITEMS = [];
  var DISTRICT_ORDER = {};
  if (DATA && DATA.regions) {
    Object.keys(DATA.regions).forEach(function (rid) {
      var list = DATA.regions[rid] || [];
      if (!REG_BY_ID[rid]) { REG_BY_ID[rid] = { id: rid, name: rid }; REG_IDX[rid] = REGIONS.length; REGIONS.push(REG_BY_ID[rid]); }
      list.forEach(function (raw) {
        if (!raw || !BRAND_LABEL[raw.b]) return; /* 5개 대형마트 브랜드만 — SSM·복합몰 제외 */
        ITEMS.push({
          name: raw.n || '', brand: raw.b, district: raw.d || '', address: raw.a || '',
          region: rid, rule: raw.r || [], monthDays: raw.m || [],
          status: raw.s || '', uncertain: !!raw.u
        });
      });
    });
  }
  ITEMS.sort(function (a, b) {
    var r = (REG_IDX[a.region] || 0) - (REG_IDX[b.region] || 0);
    if (r) return r;
    var br = BRAND_ORDER[a.brand] - BRAND_ORDER[b.brand];
    if (br) return br;
    return a.name.localeCompare(b.name, 'ko');
  });

  /* ---------------- 의무휴업 규칙 ---------------- */
  function isHolidayOn(it, date) {
    if (it.status) return false; /* temp · unk 는 의무휴업 아님 */
    var day = date.getDate();
    if (it.monthDays.length && it.monthDays.indexOf(day) !== -1) return true;
    if (!it.rule.length) return false;
    var dow = date.getDay();
    var nth = Math.floor((day - 1) / 7) + 1;
    for (var i = 0; i < it.rule.length; i++) {
      if (it.rule[i][0] === dow && it.rule[i][1] === nth) return true;
    }
    return false;
  }
  function kindOn(it, date) {
    if (it.status === 'temp' || it.status === 'unk') return 'temp';
    return isHolidayOn(it, date) ? 'holiday' : 'open';
  }
  /* [[0,2],[0,4]] → '둘째·넷째 일요일' · [[0,4],[3,2]] → '둘째 수요일 · 넷째 일요일' (app.js martRuleText 와 같은 형식) */
  function ruleRoot(it) {
    var parts = [];
    if (it.rule.length) {
      var byDow = {};
      it.rule.forEach(function (p) { (byDow[p[0]] = byDow[p[0]] || []).push(p[1]); });
      var byNth = {};
      Object.keys(byDow).forEach(function (d) {
        var key = byDow[d].slice().sort().join(',');
        (byNth[key] = byNth[key] || []).push(Number(d));
      });
      parts.push(Object.keys(byNth).sort(function (a, b) { return Number(a.split(',')[0]) - Number(b.split(',')[0]); })
        .map(function (key) {
          var nths = key.split(',').map(function (n) { return NTH[Number(n)] || (n + '째'); }).join('·');
          return nths + ' ' + byNth[key].sort(function (a, b) { return a - b; })
            .map(function (d) { return DOW[d] + '요일'; }).join('·');
        }).join(' · '));
    }
    if (it.monthDays.length) parts.push('매월 ' + it.monthDays.join('일·') + '일');
    return parts.join(' · ');
  }
  function ruleText(it) {
    if (it.status === 'temp') return '임시휴업 (운영 중단)';
    if (it.status === 'unk') return '영업·휴무 확인 필요';
    var root = ruleRoot(it);
    if (!root) return '의무휴업일 확인 필요';
    return root + (it.uncertain ? ' (확인 필요)' : '');
  }

  /* ---------------- 상태 ---------------- */
  var today = seoulToday();
  function readHome() {
    try {
      var v = window.localStorage.getItem(HOME_KEY);
      return v && REG_BY_ID[v] ? v : '';
    } catch (e) { return ''; }
  }
  var homeRegion = readHome();

  var state = {
    region: homeRegion || 'all',
    sigungu: '',
    brand: 'all',
    viewY: today.getFullYear(),
    viewM: today.getMonth(),       /* 0-based */
    selKey: ymd(today),
    seg: 'open',
    limit: PAGE
  };

  /* ---------------- DOM ---------------- */
  var elSummary = document.getElementById('mcSummary');
  var elRegion = document.getElementById('mcRegion');
  var elSigungu = document.getElementById('mcSigungu');
  var elBrands = document.getElementById('mcBrands');
  var elPrev = document.getElementById('mcPrev');
  var elNext = document.getElementById('mcNext');
  var elCalTitle = document.getElementById('mcCalTitle');
  var elGrid = document.getElementById('mcGrid');
  var elDetailTitle = document.getElementById('mcDetailTitle');
  var elDetailSum = document.getElementById('mcDetailSum');
  var elSeg = document.getElementById('mcSeg');
  var elList = document.getElementById('mcList');
  var elMore = document.getElementById('mcMore');
  var elEmpty = document.getElementById('mcEmpty');
  var elHubLink = document.getElementById('mcHubLink');
  var elFaqLd = document.getElementById('mcFaqLd');

  function filtered() {
    return ITEMS.filter(function (it) {
      if (state.region !== 'all' && it.region !== state.region) return false;
      if (state.sigungu && it.district !== state.sigungu) return false;
      if (state.brand !== 'all' && it.brand !== state.brand) return false;
      return true;
    });
  }
  function countKinds(list, date) {
    var c = { holiday: 0, open: 0, temp: 0 };
    for (var i = 0; i < list.length; i++) c[kindOn(list[i], date)]++;
    return c;
  }
  function defaultSeg(list, date) {
    var c = countKinds(list, date);
    if (c.holiday > 0) return 'holiday';
    if (c.open > 0) return 'open';
    return c.temp > 0 ? 'temp' : 'open';
  }

  /* ---------------- 상단 요약 1줄 ---------------- */
  function renderSummary(list) {
    var c = countKinds(list, today);
    elSummary.innerHTML = '오늘(' + DOW[today.getDay()] + ') 의무휴업 매장 <b class="is-holiday">' + c.holiday +
      '곳</b> · 정상 영업 <b class="is-open">' + c.open + '곳</b>';
    elSummary.setAttribute('data-today-holiday', String(c.holiday));
    elSummary.setAttribute('data-today-open', String(c.open));
  }

  /* ---------------- 지역 드롭다운 (전국 + 17개 시·도) ---------------- */
  function renderRegionOptions() {
    var brandFiltered = ITEMS.filter(function (it) { return state.brand === 'all' || it.brand === state.brand; });
    var cnt = {};
    brandFiltered.forEach(function (it) { cnt[it.region] = (cnt[it.region] || 0) + 1; });
    var html = '<option value="all">전국 (' + brandFiltered.length + '곳)</option>';
    REGIONS.forEach(function (r) {
      html += '<option value="' + esc(r.id) + '">' + esc(r.name) + ' (' + (cnt[r.id] || 0) + '곳)</option>';
    });
    elRegion.innerHTML = html;
    elRegion.value = state.region;
  }

  /* ---------------- 시·군·구 드롭다운 (시·도 선택 시에만) ---------------- */
  function districtsForRegion(rid) {
    if (!rid || rid === 'all') return [];
    if (DISTRICT_ORDER[rid]) return DISTRICT_ORDER[rid];
    var cnt = {};
    ITEMS.forEach(function (it) {
      if (it.region === rid && it.district) cnt[it.district] = (cnt[it.district] || 0) + 1;
    });
    DISTRICT_ORDER[rid] = Object.keys(cnt).sort(function (a, b) {
      return (cnt[b] - cnt[a]) || a.localeCompare(b, 'ko');
    });
    return DISTRICT_ORDER[rid];
  }

  function renderSigunguOptions() {
    if (!elSigungu) return;
    var districts = districtsForRegion(state.region);
    if (!districts.length) {
      state.sigungu = '';
      elSigungu.innerHTML = '';
      elSigungu.hidden = true;
      return;
    }
    if (state.sigungu && districts.indexOf(state.sigungu) === -1) state.sigungu = '';
    var brandFiltered = ITEMS.filter(function (it) {
      return it.region === state.region && (state.brand === 'all' || it.brand === state.brand);
    });
    var cnt = {};
    brandFiltered.forEach(function (it) { cnt[it.district] = (cnt[it.district] || 0) + 1; });
    var html = '<option value="all">전체 (' + brandFiltered.length + '곳)</option>';
    districts.forEach(function (d) {
      html += '<option value="' + esc(d) + '">' + esc(d) + ' (' + (cnt[d] || 0) + '곳)</option>';
    });
    elSigungu.innerHTML = html;
    elSigungu.value = state.sigungu || 'all';
    elSigungu.hidden = false;
  }

  /* ---------------- URL 파라미터 반영 (?sido=..&sigungu=..) ---------------- */
  function syncUrl() {
    try {
      if (!window.history || !window.history.replaceState) return;
      var sp = new URLSearchParams(location.search);
      if (state.region && state.region !== 'all') sp.set('sido', state.region);
      else sp.delete('sido');
      if (state.region !== 'all' && state.sigungu) sp.set('sigungu', state.sigungu);
      else sp.delete('sigungu');
      var qs = sp.toString();
      window.history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    } catch (e) { /* noop */ }
  }

  /* ---------------- 브랜드 칩 ---------------- */
  function renderBrandChips() {
    var chips = elBrands.querySelectorAll('.mc-brand-chip');
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute('data-brand') === state.brand;
      chips[i].classList.toggle('is-active', on);
      chips[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  /* ---------------- 월간 달력 ---------------- */
  function renderCalendar(list) {
    var y = state.viewY, m = state.viewM;
    elCalTitle.textContent = y + '년 ' + (m + 1) + '월';
    elGrid.setAttribute('aria-label', y + '년 ' + (m + 1) + '월 대형마트 의무휴업 달력');
    var days = new Date(y, m + 1, 0).getDate();
    var firstDow = new Date(y, m, 1).getDay();
    var counts = [];
    var max = 0;
    for (var d = 1; d <= days; d++) {
      var date = new Date(y, m, d);
      var c = 0;
      for (var i = 0; i < list.length; i++) if (kindOn(list[i], date) === 'holiday') c++;
      counts[d] = c;
      if (c > max) max = c;
    }
    var html = '';
    for (var b = 0; b < firstDow; b++) html += '<span class="mc-day is-blank" aria-hidden="true"></span>';
    for (var day = 1; day <= days; day++) {
      var dt = new Date(y, m, day);
      var key = ymd(dt);
      var dow = dt.getDay();
      var n = counts[day] || 0;
      var cls = ['mc-day'];
      if (dow === 0) cls.push('is-sun');
      else if (dow === 6) cls.push('is-sat');
      if (n > 0 && max > 0) {
        var ratio = n / max;
        cls.push(ratio >= 0.5 ? 'lv3' : (ratio >= 0.25 ? 'lv2' : 'lv1'));
      }
      if (key === ymd(today)) cls.push('is-today');
      if (key === state.selKey) cls.push('is-selected');
      var label = (m + 1) + '월 ' + day + '일 ' + DOW[dow] + '요일, 의무휴업 ' + n + '곳';
      html += '<button type="button" class="' + cls.join(' ') + '" data-date="' + key + '"' +
        ' aria-pressed="' + (key === state.selKey ? 'true' : 'false') + '" aria-label="' + label + '">' +
        '<span class="mc-day-num">' + day + '</span>' +
        (n > 0 ? '<span class="mc-day-cnt">' + n + '</span>' : '') +
        '</button>';
    }
    elGrid.innerHTML = html;
  }

  /* ---------------- 선택 날짜 상세 (휴무 / 영업 / 임시휴업) ---------------- */
  function itemHtml(it, seg) {
    var regName = REG_BY_ID[it.region] ? REG_BY_ID[it.region].name : it.region;
    var rule = ruleText(it);
    var ruleCls = 'mc-item-rule' + (seg === 'holiday' ? '' : (seg === 'temp' ? ' is-temp' : ' is-open'));
    var ruleBody;
    if (seg === 'holiday') ruleBody = '⛔ ' + esc(rule);
    else if (seg === 'temp') ruleBody = esc(rule);
    else ruleBody = '<span class="mc-rule-label">휴무</span>' + esc(rule);
    return '<li class="mc-item' + (seg === 'holiday' ? ' is-holiday' : '') + '">' +
      '<div class="mc-item-top">' +
        '<span class="mc-badge b-' + esc(it.brand) + '">' + esc(BRAND_LABEL[it.brand]) + '</span>' +
        '<strong class="mc-name">' + esc(it.name) + '</strong>' +
        '<span class="mc-dist">' + esc(it.district) + '</span>' +
      '</div>' +
      '<p class="' + ruleCls + '">' + ruleBody + '</p>' +
      '<div class="mc-item-foot">' +
        '<span class="mc-addr">' + esc(it.address) + '</span>' +
        '<a class="mc-region-link" href="../region/index.html?id=' + encodeURIComponent(it.region) +
          '#mart" title="' + esc(regName) + ' 복합몰·마트·시장 페이지">' + esc(regName) + ' 지역 →</a>' +
      '</div>' +
    '</li>';
  }

  function renderDetail(list) {
    var date = parseYmd(state.selKey);
    var groups = { holiday: [], open: [], temp: [] };
    for (var i = 0; i < list.length; i++) groups[kindOn(list[i], date)].push(list[i]);

    /* 세그먼트 — 현재 seg 가 빈 칸이면 기본값으로 되돌린다 */
    if (state.seg === 'temp' && !groups.temp.length) state.seg = defaultSeg(list, date);
    if (state.seg === 'open' && !groups.open.length && groups.holiday.length) state.seg = 'holiday';
    var segDefs = [
      { id: 'holiday', label: '⛔ 의무휴업', n: groups.holiday.length },
      { id: 'open', label: '🟢 영업', n: groups.open.length }
    ];
    if (groups.temp.length) segDefs.push({ id: 'temp', label: '⏸ 임시휴업', n: groups.temp.length });

    var isToday = ymd(date) === ymd(today);
    var title = (date.getFullYear() !== today.getFullYear() || date.getFullYear() !== state.viewY ? date.getFullYear() + '년 ' : '') +
      (date.getMonth() + 1) + '월 ' + date.getDate() + '일 (' + DOW[date.getDay()] + ')';
    elDetailTitle.innerHTML = esc(title) + (isToday ? ' <span class="mc-today-pill">오늘</span>' : '');

    var sum = '의무휴업 <b class="is-holiday">' + groups.holiday.length + '곳</b> · 정상 영업 <b class="is-open">' +
      groups.open.length + '곳</b>';
    if (groups.temp.length) sum += ' · 임시휴업 <b class="is-temp">' + groups.temp.length + '곳</b>';
    elDetailSum.innerHTML = sum;

    var segHtml = '';
    segDefs.forEach(function (s) {
      var on = s.id === state.seg;
      segHtml += '<button type="button" class="mc-seg-btn" data-seg="' + s.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        s.label + ' <b>' + s.n + '</b></button>';
    });
    elSeg.innerHTML = segHtml;
    elSeg.classList.toggle('is-two', segDefs.length === 2);

    var rows = groups[state.seg] || [];
    if (!rows.length) {
      elList.innerHTML = '';
      elMore.hidden = true;
      elEmpty.hidden = false;
      elEmpty.textContent = state.seg === 'holiday' ? '이 날은 의무휴업 매장이 없어요' :
        (state.seg === 'temp' ? '임시휴업·확인 필요 매장이 없어요' : '이 날은 영업 매장이 없어요');
      return;
    }
    elEmpty.hidden = true;
    var show = rows.slice(0, state.limit);
    var html = '';
    for (var k = 0; k < show.length; k++) html += itemHtml(show[k], state.seg);
    elList.innerHTML = html;
    if (rows.length > state.limit) {
      elMore.hidden = false;
      elMore.textContent = '더 보기 ▾ (' + rows.length + '곳 중 ' + state.limit + '곳 표시)';
    } else {
      elMore.hidden = true;
    }
  }

  /* ---------------- 내 지역 허브 링크 ---------------- */
  function updateHubLink() {
    if (!elHubLink) return;
    if (homeRegion && REG_BY_ID[homeRegion]) {
      elHubLink.href = '../region/index.html?id=' + encodeURIComponent(homeRegion);
      elHubLink.textContent = '📍 ' + REG_BY_ID[homeRegion].name + ' 허브';
      elHubLink.setAttribute('title', REG_BY_ID[homeRegion].name + ' 지역 생활정보 허브');
    }
  }

  /* ---------------- FAQPage JSON-LD (오늘 · 이번 주 일요일 기준) ---------------- */
  function holidayCountOnAll(date) {
    var c = 0;
    for (var i = 0; i < ITEMS.length; i++) if (kindOn(ITEMS[i], date) === 'holiday') c++;
    return c;
  }
  function buildFaq() {
    var total = ITEMS.length;
    var tc = countKinds(ITEMS, today);
    var tempN = 0, unkN = 0;
    ITEMS.forEach(function (it) { if (it.status === 'temp') tempN++; else if (it.status === 'unk') unkN++; });

    /* 이번 주 일요일 (오늘이 일요일이면 오늘) */
    var sunday = addDays(today, (7 - today.getDay()) % 7);
    var sundayNth = Math.floor((sunday.getDate() - 1) / 7) + 1;
    var sundayType = NTH[sundayNth] + ' 일요일';
    var sundayH = holidayCountOnAll(sunday);

    var q1 = '오늘(' + koDate(today) + ') 대형마트 의무휴업 매장은 몇 곳인가요?';
    var a1 = '오늘(' + (today.getMonth() + 1) + '월 ' + today.getDate() + '일 ' + DOW[today.getDay()] + '요일)은 전국 이마트·트레이더스·홈플러스·롯데마트·코스트코 ' +
      total + '곳 중 의무휴업 ' + tc.holiday + '곳, 정상 영업 ' + tc.open + '곳입니다.' +
      ((tempN || unkN) ? ' 임시휴업 ' + tempN + '곳' + (unkN ? '과 확인 필요 ' + unkN + '곳' : '') + '은 제외했습니다.' : '');

    var q2 = '이번 주 일요일(' + koDate(sunday) + ')에 쉬는 대형마트는 어디인가요?';
    var a2 = '이번 주 일요일 ' + koDate(sunday) + '은 ' + sundayType + '로, 전국 ' + total + '곳 ' +
      (sundayH > 0 ? '중 ' + sundayH + '곳이 의무휴업입니다.' : '모두 의무휴업 매장이 없습니다.');
    if (sundayH === 0) {
      var next = addDays(sunday, 7);
      for (var w = 0; w < 5; w++) {
        var h = holidayCountOnAll(next);
        if (h > 0) {
          a2 += ' 대형마트는 주로 둘째·넷째 일요일에 쉬기 때문에 다음 의무휴업 일요일은 ' + koDate(next) + '이며, 이 날 전국 ' + h + '곳이 휴무합니다.';
          break;
        }
        next = addDays(next, 7);
      }
    }

    /* 정상 영업 매장의 휴무 규칙 분포 */
    var pat = {};
    ITEMS.forEach(function (it) {
      if (it.status) return;
      var k = ruleRoot(it) || '확인 필요';
      pat[k] = (pat[k] || 0) + 1;
    });
    var pats = Object.keys(pat).map(function (k) { return { k: k, n: pat[k] }; })
      .sort(function (a, b) { return b.n - a.n; });
    var active = pats.reduce(function (s, p) { return s + p.n; }, 0);
    var a3;
    if (pats.length >= 3) {
      var rest = pats.slice(3).map(function (p) { return p.k + ' ' + p.n + '곳'; }).join(', ');
      a3 = '지자체 조례에 따라 다르지만, 정상 영업 중인 ' + active + '곳 기준으로 ' + pats[0].n + '곳(' +
        Math.round(pats[0].n / active * 100) + '%)이 ' + pats[0].k + ', ' + pats[1].n + '곳이 ' + pats[1].k + ', ' +
        pats[2].n + '곳이 ' + pats[2].k + '입니다' + (rest ? '. 그 밖에 ' + rest + '입니다' : '') + '.';
    } else {
      a3 = '지자체 조례에 따라 정해지며, 대부분 둘째·넷째 일요일입니다.';
    }
    var q3 = '대형마트 의무휴업일은 보통 언제인가요?';
    var q4 = '지역별·브랜드별 대형마트 휴무일과 매장 목록은 어디서 보나요?';
    var a4 = '이 달력에서 지역(전국·17개 시·도)과 브랜드(이마트·트레이더스·홈플러스·롯데마트·코스트코)를 고르고 날짜를 누르면 그 날 의무휴업 매장과 정상 영업 매장의 휴무 규칙·주소가 바로 나옵니다. 지자체 조례나 점포 사정으로 임시 변경될 수 있으니 방문 전 매장 공식 안내를 확인하세요.';

    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [q1, q2, q3, q4].map(function (q, i) {
        return { '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: [a1, a2, a3, a4][i] } };
      })
    };
  }
  function updateFaqLd() {
    if (!elFaqLd || !ITEMS.length) return;
    try { elFaqLd.textContent = JSON.stringify(buildFaq()); } catch (e) { /* noop */ }
  }

  /* ---------------- 🏷️ 진행·예정 마트 할인·전단 (events_today.js 실시간 연동) ----------------
     · 새 데이터 파일 없이 매일 12:00·18:00 갱신되는 window.EVENTS_TODAY.items 를 그대로 읽는다.
     · cat:'mart' 안에는 편의점(CU·GS25·세븐일레븐·이마트24)이 섞여 있어 대형마트 브랜드만 남긴다.
     · 브랜드 칩(E·T·H·L·C) 선택에 맞춰 이 섹션도 같이 필터링한다. */
  var EV = window.EVENTS_TODAY || null;
  var elDealsList = document.getElementById('mcDealsList');
  var elDealsCount = document.getElementById('mcDealsCount');
  var elDealsEmpty = document.getElementById('mcDealsEmpty');
  var elDealsUpd = document.getElementById('mcDealsUpd');
  var CONV_BRAND_RE = /^(CU|GS25|세븐일레븐|이마트24|emart24|미니스톱|스토리웨이|바이더웨이)$/i;
  var CONV_ID_RE = /(^|[-_])(cu|gs25|seven|emart24)([-_]|$)/i;

  /* 행사 항목 → /mart/ 브랜드 코드(E·T·H·L·C) · 칩이 없는 마트 브랜드는 'G' · 편의점·비마트는 '' */
  function eventBrandCode(it) {
    var brand = String((it && it.brand) || '').replace(/\s+/g, ' ').trim();
    var id = String((it && it.id) || '');
    if (!brand) return '';
    if (CONV_BRAND_RE.test(brand) || /편의점/.test(brand) || /이마트24|emart24/i.test(brand)) return '';
    if (CONV_ID_RE.test(id)) return '';
    if (/트레이더스/.test(brand)) return 'T';
    if (/이마트/.test(brand)) return 'E';
    if (/홈플러스/.test(brand)) return 'H';
    if (/롯데마트|롯데슈퍼/.test(brand)) return 'L';
    if (/코스트코/.test(brand)) return 'C';
    if (/노브랜드|메가마트|하나로마트|농협하나로|GS더프레시|킴스클럽/.test(brand)) return 'G';
    return '';
  }
  function martDealsAll() {
    var items = (EV && EV.items) || [];
    var t = ymd(today);
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || it.cat !== 'mart') continue;
      if (!eventBrandCode(it)) continue;
      if (!it.endDate || it.endDate < t) continue;
      out.push(it);
    }
    out.sort(function (a, b) {
      var aUp = String(a.startDate || '') > t ? 1 : 0, bUp = String(b.startDate || '') > t ? 1 : 0;
      if (aUp !== bUp) return aUp - bUp;
      if (aUp && a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
      if (a.endDate !== b.endDate) return a.endDate < b.endDate ? -1 : 1;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
    return out;
  }
  function dealsFiltered() {
    var all = martDealsAll();
    if (state.brand === 'all') return all;
    return all.filter(function (it) { return eventBrandCode(it) === state.brand; });
  }
  function shortMd(iso) {
    var p = String(iso || '').split('-');
    return p.length >= 3 ? (Number(p[1]) + '.' + Number(p[2])) : '';
  }
  function dealCardHtml(it) {
    var t = ymd(today);
    var code = eventBrandCode(it);
    var isToday = it.endDate === t;
    var upcoming = String(it.startDate || '') > t;
    var flag = isToday ? '오늘 마감' : (upcoming ? '예정' : '진행 중');
    var flagCls = isToday ? ' is-today' : (upcoming ? ' is-upcoming' : ' is-live');
    var badgeCls = 'mc-badge' + (BRAND_LABEL[code] ? ' b-' + code : '');
    var period = shortMd(it.startDate) + (it.startDate === it.endDate ? '' : '~' + shortMd(it.endDate));
    var url = /^https?:\/\//i.test(String(it.url || '')) ? it.url : '';
    var srcTxt = it.source || it.brand || '출처';
    return '<article class="mc-deal' + (upcoming ? ' is-upcoming' : '') + (isToday ? ' is-today' : '') + '" data-id="' + esc(it.id) + '">' +
      '<div class="mc-deal-top">' +
        '<span class="' + badgeCls + '">' + esc(it.brand || BRAND_LABEL[code] || '마트') + '</span>' +
        '<span class="mc-deal-per">' + esc(period) + '</span>' +
        '<span class="mc-deal-flag' + flagCls + '">' + flag + '</span>' +
      '</div>' +
      '<h3 class="mc-deal-title">' + esc(it.title) + '</h3>' +
      (it.condition ? '<p class="mc-deal-cond">' + esc(it.condition) + '</p>' : '') +
      (it.where ? '<p class="mc-deal-where" title="' + esc(it.where) + '">' + esc(it.where) + '</p>' : '') +
      '<div class="mc-deal-foot">' +
        (url ? '<a class="mc-deal-src" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">출처: ' + esc(srcTxt) + ' →</a>'
             : '<span class="mc-deal-src is-text">출처: ' + esc(srcTxt) + '</span>') +
      '</div>' +
    '</article>';
  }
  function renderDeals() {
    if (!elDealsList) return;
    if (!EV || !EV.items) {
      elDealsList.innerHTML = '';
      if (elDealsCount) elDealsCount.textContent = '';
      if (elDealsEmpty) {
        elDealsEmpty.hidden = false;
        elDealsEmpty.textContent = '할인·행사 소식을 불러오지 못했어요. 잠시 후 다시 열어 주세요.';
      }
      return;
    }
    var list = dealsFiltered();
    if (elDealsCount) elDealsCount.textContent = list.length ? (list.length + '건') : '';
    if (elDealsUpd) elDealsUpd.textContent = EV.updatedAt ? (shortMd(EV.updatedAt) + ' 기준') : '';
    if (!list.length) {
      elDealsList.innerHTML = '';
      if (elDealsEmpty) {
        elDealsEmpty.hidden = false;
        if (martDealsAll().length) {
          elDealsEmpty.innerHTML = '현재 진행·예정 공식 행사가 없어요 · <button type="button" class="mc-deals-all" data-deal-all>전체 마트 행사 보기</button>';
        } else {
          elDealsEmpty.textContent = '현재 진행·예정 공식 마트 행사가 없어요.';
        }
      }
      return;
    }
    if (elDealsEmpty) { elDealsEmpty.hidden = true; elDealsEmpty.innerHTML = ''; }
    var html = '';
    for (var i = 0; i < list.length; i++) html += dealCardHtml(list[i]);
    elDealsList.innerHTML = html;
  }

  /* ---------------- 렌더 ---------------- */
  function render() {
    var list = filtered();
    renderRegionOptions();
    renderSigunguOptions();
    renderBrandChips();
    renderSummary(list);
    renderCalendar(list);
    renderDetail(list);
    renderDeals();
  }

  function selectDate(key) {
    state.selKey = key;
    state.limit = PAGE;
    state.seg = defaultSeg(filtered(), parseYmd(key));
    render();
  }

  function moveMonth(delta) {
    var d = new Date(state.viewY, state.viewM + delta, 1);
    state.viewY = d.getFullYear();
    state.viewM = d.getMonth();
    var days = new Date(state.viewY, state.viewM + 1, 0).getDate();
    var day = Math.min(parseYmd(state.selKey).getDate(), days);
    state.selKey = ymd(new Date(state.viewY, state.viewM, day));
    state.limit = PAGE;
    state.seg = defaultSeg(filtered(), parseYmd(state.selKey));
    render();
  }

  /* ---------------- 이벤트 ---------------- */
  elRegion.addEventListener('change', function () {
    state.region = elRegion.value;
    state.sigungu = '';
    state.limit = PAGE;
    syncUrl();
    render();
  });
  if (elSigungu) {
    elSigungu.addEventListener('change', function () {
      state.sigungu = elSigungu.value === 'all' ? '' : elSigungu.value;
      state.limit = PAGE;
      syncUrl();
      render();
    });
  }
  elBrands.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.mc-brand-chip') : null;
    if (!btn) return;
    var b = btn.getAttribute('data-brand');
    if (b === state.brand) return;
    state.brand = b;
    state.limit = PAGE;
    render();
  });
  elPrev.addEventListener('click', function () { moveMonth(-1); });
  elNext.addEventListener('click', function () { moveMonth(1); });
  elGrid.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('button.mc-day') : null;
    if (!btn) return;
    var key = btn.getAttribute('data-date');
    if (!key) return;
    selectDate(key);
  });
  elSeg.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.mc-seg-btn') : null;
    if (!btn) return;
    var s = btn.getAttribute('data-seg');
    if (!s || s === state.seg) return;
    state.seg = s;
    state.limit = PAGE;
    renderDetail(filtered());
  });
  elMore.addEventListener('click', function () {
    state.limit += PAGE;
    renderDetail(filtered());
  });
  if (elDealsEmpty) {
    elDealsEmpty.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-deal-all]') : null;
      if (!btn) return;
      state.brand = 'all';
      render();
    });
  }

  /* ---------------- 시작 ---------------- */
  if (!DATA || !ITEMS.length) {
    if (elEmpty) {
      elEmpty.hidden = false;
      elEmpty.textContent = '대형마트 데이터를 불러오지 못했어요. 잠시 후 다시 열어 주세요.';
    }
    return;
  }
  /* ?sido=<지역id>&sigungu=<시·군·구> 로 들어오면 그 지역을 바로 선택한다 */
  var sp0 = null;
  try { sp0 = new URLSearchParams(location.search); } catch (e) { sp0 = null; }
  if (sp0) {
    var sidoQ = sp0.get('sido') || '';
    if (sidoQ && REG_BY_ID[sidoQ]) state.region = sidoQ;
    var sgQ = (sp0.get('sigungu') || '').trim();
    if (state.region !== 'all' && sgQ && districtsForRegion(state.region).indexOf(sgQ) !== -1) state.sigungu = sgQ;
  }
  state.selKey = ymd(today);
  state.seg = defaultSeg(filtered(), today);
  updateHubLink();
  render();
  updateFaqLd();
})();
