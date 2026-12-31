/* ==========================================================================
   🗺️ 전국 지도 보기 + 📋 내 코스 담기 (/map/) — assets/map.js
   --------------------------------------------------------------------------
   · 지도: Leaflet 1.9.4 + leaflet.markercluster 1.5.3 + OpenStreetMap(CARTO Voyager) 타일
     (API 키 0원)
   · 데이터: 기존 assets/data/<region>.js · <region>_extra.js · traditional_markets.js 를
     읽기만 해서 좌표(lat/lng)가 있는 장소를 마커로 표시한다 (기존 파일 수정 없음)
   · 내 코스: localStorage 저장 · 순서 변경 · 삭제 · 방문 시간(선택, time: "HH:MM") · 지도 위 번호 마커 + 점선 경로
     · 텍스트/링크 복사(URL ?c= 초단축 · 기존 ?course= 긴 링크도 계속 복원 · 시간은 ?c= 세 번째 토큰)
   ========================================================================== */
(function () {
  'use strict';

  var DATA_BASE = '../assets/data/';
  var LAST_KEY = 'yookaon_map_region_v1';
  var COURSE_KEY = 'yookaon_map_course_v1';
  var DEFAULT_RID = 'chungnam';

  var REGIONS = window.YOOKAON_REGIONS || [];
  var REGION_BY_ID = {};
  for (var ri = 0; ri < REGIONS.length; ri++) REGION_BY_ID[REGIONS[ri].id] = REGIONS[ri];

  /* 데이터가 비었거나 좌표가 없을 때만 쓰는 대략 중심 */
  var CENTERS = {
    seoul: [37.5665, 126.9780], busan: [35.1796, 129.0756], daegu: [35.8714, 128.6014],
    incheon: [37.4563, 126.7052], gwangju: [35.1595, 126.8526], daejeon: [36.3504, 127.3845],
    ulsan: [35.5384, 129.3114], sejong: [36.4800, 127.2890], gyeonggi: [37.4138, 127.5183],
    gangwon: [37.8228, 128.1555], chungbuk: [36.6357, 127.4914], chungnam: [36.5184, 126.8000],
    jeonbuk: [35.7175, 127.1530], jeonnam: [34.8679, 126.9910], gyeongbuk: [36.4919, 128.8889],
    gyeongnam: [35.2377, 128.6919], jeju: [33.4890, 126.4983]
  };

  var CATS = [
    { id: 'all', emoji: '', chip: '전체', label: '전체' },
    { id: 'play', emoji: '🛝', chip: '놀이터', label: '놀이터·키즈카페' },
    { id: 'food', emoji: '🍽️', chip: '맛집·카페', label: '맛집·카페' },
    { id: 'tour', emoji: '🎡', chip: '관광지', label: '관광지' },
    { id: 'medical', emoji: '🏥', chip: '병원·약국', label: '병원·약국' },
    { id: 'pet', emoji: '🐾', chip: '반려동물', label: '반려동물' },
    { id: 'market', emoji: '🏮', chip: '전통시장', label: '전통시장' },
    { id: 'parking', emoji: '🅿️', chip: '주차장', label: '주차장' }
  ];
  var CAT_BY_ID = {};
  for (var ci = 0; ci < CATS.length; ci++) CAT_BY_ID[CATS[ci].id] = CATS[ci];

  /* ?c= 초단축 코스 코드표 — 17개 시·도(2글자) + 카테고리(1글자, CATS 7종 전부) */
  var REGION_CODE = { seoul: 'sl', incheon: 'ic', gyeonggi: 'gg', busan: 'bs', daegu: 'dg', gwangju: 'gj', daejeon: 'dj', ulsan: 'us', sejong: 'sj', gangwon: 'gw', chungbuk: 'cb', chungnam: 'cn', jeonbuk: 'jb', jeonnam: 'jn', gyeongbuk: 'gb', gyeongnam: 'gn', jeju: 'jj' };
  var REGION_BY_CODE = {};
  for (var rcy in REGION_CODE) if (Object.prototype.hasOwnProperty.call(REGION_CODE, rcy)) REGION_BY_CODE[REGION_CODE[rcy]] = rcy;
  var CAT_CODE = { play: 'p', food: 'f', tour: 't', medical: 'm', pet: 'a', market: 'k', parking: 'c' };
  var CAT_BY_CODE = {};
  for (var ccy in CAT_CODE) if (Object.prototype.hasOwnProperty.call(CAT_CODE, ccy)) CAT_BY_CODE[CAT_CODE[ccy]] = ccy;
  var SHORT_MATCH_M = 150; /* ?c= 링크는 같은 카테고리에서 이 거리 안의 가장 가까운 장소로 복원 */

  /* ---------------- DOM ---------------- */
  function $(id) { return document.getElementById(id); }
  var mapEl = $('mpMap');
  var regionSel = $('mpRegion');
  var searchEl = $('mpSearch');
  var searchBtn = $('mpSearchBtn');
  var searchListEl = $('mpSearchList');
  var chipsEl = $('mpChips');
  var locateBtn = $('mpLocate');
  var courseBtn = $('mpCourseBtn');
  var courseNEl = $('mpCourseN');
  var loadingEl = $('mpLoading');
  var loadingTextEl = $('mpLoadingText');
  var emptyEl = $('mpEmpty');
  var toastEl = $('mpToast');
  var placeSheet = $('mpPlaceSheet');
  var placeBadge = $('mpPlaceBadge');
  var placeReg = $('mpPlaceReg');
  var placeClose = $('mpPlaceClose');
  var placeName = $('mpPlaceName');
  var placeAddr = $('mpPlaceAddr');
  var addrCopyBtn = $('mpAddrCopy');
  var placeMeta = $('mpPlaceMeta');
  var addBtn = $('mpAddBtn');
  var kakaoLink = $('mpKakao');
  var naverLink = $('mpNaver');
  var courseSheet = $('mpCourseSheet');
  var courseCount = $('mpCourseCount');
  var courseClearBtn = $('mpCourseClear');
  var courseClose = $('mpCourseClose');
  var courseList = $('mpCourseList');
  var copyTextBtn = $('mpCopyText');
  var copyUrlBtn = $('mpCopyUrl');
  var timeBack = $('mpTimeBack');
  var timeSheet = $('mpTimeSheet');
  var timePlaceEl = $('mpTimePlace');
  var timePreviewEl = $('mpTimePreview');
  var timeClose = $('mpTimeClose');
  var timeHoursEl = $('mpTimeHours');
  var timeMinsEl = $('mpTimeMins');
  var timeClearBtn = $('mpTimeClear');
  var timeApplyBtn = $('mpTimeApply');
  var tripBtn = $('mpTripBtn');
  var tripSheet = $('mpTripSheet');
  var tripClose = $('mpTripClose');
  var tripScope = $('mpTripScope');
  var tripTabCheck = $('mpTripTabCheck');
  var tripTabBud = $('mpTripTabBud');
  var tripCheckBadge = $('mpTripCheckBadge');
  var tripBudBadge = $('mpTripBudBadge');
  var tripCheckPane = $('mpTripCheckPane');
  var tripBudPane = $('mpTripBudPane');
  var tripTplEl = $('mpTripTpl');
  var chkInput = $('mpChkInput');
  var chkAddBtn = $('mpChkAdd');
  var chkListEl = $('mpChkList');
  var chkCountEl = $('mpChkCount');
  var chkResetBtn = $('mpChkReset');
  var budNameEl = $('mpBudName');
  var budAmtEl = $('mpBudAmt');
  var budCatEl = $('mpBudCat');
  var budAddBtn = $('mpBudAdd');
  var budListEl = $('mpBudList');
  var peopleMinusBtn = $('mpPeopleMinus');
  var peoplePlusBtn = $('mpPeoplePlus');
  var peopleNEl = $('mpPeopleN');
  var budTotalEl = $('mpBudTotal');
  var budPerEl = $('mpBudPer');
  var budPerWhoEl = $('mpBudPerWho');
  var budPerNoteEl = $('mpBudPerNote');
  var tripCopyBtn = $('mpTripCopy');

  /* ---------------- 상태 ---------------- */
  var state = {
    rid: '',
    cat: 'all',
    q: '',
    items: [],
    itemByKey: {},
    shown: [],
    sel: null,
    baseLoading: false,
    clearArmed: false,
    searchAutoDone: false,
    pendingAuto: false,
    results: [],
    locateAfterLoad: null
  };
  /* 24시간 시간 선택 시트 상태 — h/m은 0~23 / 0~59, 미선택은 -1 */
  var timePick = { i: -1, h: -1, m: -1 };
  /* 🎒 준비물 · 💰 경비 — localStorage 버킷(코스별) · 현재 탭 */
  var TRIP_KEY = 'yookaon_map_trip_v1';
  var TRIP_PEOPLE_MAX = 20;
  var TRIP_TPL = [
    { id: 'baby', label: '👶 아이랑 외출', items: ['물티슈', '여벌 옷', '기저귀/휴지', '간식·물', '돗자리', '상비약'] },
    { id: 'rain', label: '☔ 비 오는 날', items: ['우산/우비', '여벌 양말', '방수팩', '수건'] },
    { id: 'drive', label: '🚗 당일치기 드라이브', items: ['충전기·보조배터리', '선크림/모자', '휴지', '텀블러', '상비약'] }
  ];
  var TRIP_CAT = {
    '입장': { emoji: '🎟️', cls: 'fee' },
    '식비': { emoji: '🍽️', cls: 'food' },
    '교통': { emoji: '🚗', cls: 'move' },
    '기타': { emoji: '📦', cls: 'etc' }
  };
  var tripStore = null;
  var tripTab = 'check';
  var regionCache = {}; /* rid -> { baseItems, extraItems, marketItems, baseLoaded, extraLoaded, marketLoaded, _loadingExtra, _loadingMarket } */
  var loadToken = 0;
  var renderSeq = 0;

  var map = null, cluster = null, courseLayer = null, routeLine = null, meMarker = null, selMarker = null;
  var course = [];
  var iconCache = {}, numIcons = {};
  var searchTimer = null, toastTimer = null, clearTimer = null;
  var composing = false;
  var MARKER_SIZE = 44; /* 모바일 손가락 터치 영역 (마커 히트박스) */
  var HOME_REGION_KEY = 'yookaon_home_region_v1';

  /* ---------------- 유틸 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtNum(n) {
    var v = +n || 0;
    return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function regionName(rid) {
    var m = REGION_BY_ID[rid];
    return m ? m.name : rid;
  }
  function regionFull(rid) {
    var m = REGION_BY_ID[rid];
    return m ? (m.fullName || m.name) : rid;
  }
  function catLabel(cid) {
    var c = CAT_BY_ID[cid];
    return c ? c.label : cid;
  }
  function catBadgeText(cid) {
    var c = CAT_BY_ID[cid];
    if (!c) return '';
    return (c.emoji ? c.emoji + ' ' : '') + c.label;
  }
  function validLL(lat, lng) {
    return lat >= 33 && lat <= 39.3 && lng >= 124 && lng <= 132;
  }
  function pidOf(raw) {
    var x = raw.naverPlaceId || raw.placeId || '';
    if (!x && raw.placeUrl) {
      var m = String(raw.placeUrl).match(/place\/(\d+)/);
      if (m) x = m[1];
    }
    return String(x || '').replace(/[^0-9]/g, '');
  }

  /* ---------------- 방문 시간 (선택) — 24시간제 "HH:MM" ---------------- */
  function normTime(v) {
    var m = String(v == null ? '' : v).match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return '';
    var h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return '';
    return (h < 10 ? '0' + h : String(h)) + ':' + (mi < 10 ? '0' + mi : String(mi));
  }
  function timeToMin(v) {
    var s = normTime(v);
    return s ? (+s.slice(0, 2)) * 60 + (+s.slice(3, 5)) : -1;
  }
  function minToTime(n) {
    n = +n;
    if (!isFinite(n) || n < 0 || n > 1439) return '';
    var h = Math.floor(n / 60), mi = n % 60;
    return (h < 10 ? '0' + h : String(h)) + ':' + (mi < 10 ? '0' + mi : String(mi));
  }

  /* ---------------- 저장소 ---------------- */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }

  function loadLastRegion() {
    var v = lsGet(LAST_KEY);
    return v && REGION_BY_ID[v] ? v : '';
  }
  function saveLastRegion(rid) { lsSet(LAST_KEY, rid); }

  function placeKey(r, c, lat, lng, name) {
    return r + '|' + c + '|' + (+lat).toFixed(5) + '|' + (+lng).toFixed(5) + '|' + name;
  }

  function loadCourse() {
    var raw = lsGet(COURSE_KEY);
    if (!raw) return [];
    try {
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (x) {
        return x && x.r && x.c && x.n && isFinite(x.lat) && isFinite(x.lng);
      }).map(function (x) {
        x.key = x.key || placeKey(x.r, x.c, x.lat, x.lng, x.n);
        x.rn = x.rn || regionName(x.r);
        var tt = normTime(x.time);
        if (tt) x.time = tt; else delete x.time;
        return x;
      });
    } catch (e) { return []; }
  }
  function saveCourse() { lsSet(COURSE_KEY, JSON.stringify(course)); }

  /* ---------------- 내 코스 URL 인코딩 ---------------- */
  function b64enc(str) {
    return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64dec(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return decodeURIComponent(escape(atob(s)));
  }
  function courseCode() {
    var arr = course.map(function (c) {
      var row = [c.r, c.c, c.lat, c.lng, c.n, c.a || '', c.d || ''];
      var tt = normTime(c.time);
      if (tt) row.push(tt); /* 8번째 값 = 방문 시간(선택) — 예전 7개짜리 링크와 그대로 호환 */
      return row;
    });
    return b64enc(JSON.stringify(arr));
  }
  function parseCourseParam(v) {
    if (!v) return null;
    try {
      var arr = JSON.parse(b64dec(v));
      if (!Array.isArray(arr)) return null;
      var out = [];
      for (var i = 0; i < arr.length && out.length < 60; i++) {
        var a = arr[i];
        if (!a || a.length < 5) continue;
        var lat = +a[2], lng = +a[3];
        if (!isFinite(lat) || !isFinite(lng) || !validLL(lat, lng)) continue;
        var rid = String(a[0] || ''), cid = String(a[1] || ''), n = String(a[4] || '');
        if (!rid || !cid || !n) continue;
        var item = {
          key: placeKey(rid, cid, lat, lng, n),
          r: rid, rn: regionName(rid), c: cid, n: n,
          a: String(a[5] || ''), d: String(a[6] || ''),
          lat: lat, lng: lng
        };
        var tt = normTime(a[7]);
        if (tt) item.time = tt;
        out.push(item);
      }
      return out.length ? out : null;
    } catch (e) { return null; }
  }
  /* ---------------- ?c= 초단축 코스 코드 ----------------
     형식: <지역2글자>.<카테고리1글자><lat36>,<lng36>[,<시간36>].<카테고리1글자><Δlat36>,<Δlng36>[,<시간36>]...
       · 좌표는 1e-5도 정수(약 1.1m)를 36진수로. 같은 지역 묶음의 첫 곳은 절대좌표, 뒤는 직전 곳과의 차이(Δ, 음수는 '-') → 짧아짐
       · 지역이 바뀌면 '.' + 새 지역2글자 토큰
       · 세 번째 토큰(선택) = 방문 시간을 자정부터 분으로 바꾼 값의 36진수(11:30 = 690 = 'j6'). 없으면 시간 없음 → 예전 2토큰 코드와 100% 동일
       · URL-safe 문자만 써서 % 인코딩 팽창 0
       · 예) cn.f2m1x,1zp5z.c-1v,-1b...  /  cn.f26su6,7j10z,j6.c-v,-1b */
  function encSigned36(n) {
    return (n < 0 ? '-' : '') + Math.abs(n).toString(36);
  }
  function decSigned36(s) {
    if (!s) return NaN;
    var neg = s.charAt(0) === '-';
    var v = parseInt(neg ? s.slice(1) : s, 36);
    if (!isFinite(v)) return NaN;
    return neg ? -v : v;
  }
  function shortCourseCode() {
    var out = [], prevR = '', prevLatI = 0, prevLngI = 0, fresh = true;
    for (var i = 0; i < course.length; i++) {
      var c = course[i];
      var rc = REGION_CODE[c.r];
      var cc = CAT_CODE[c.c];
      if (!rc || !cc) return '';
      var lat = +c.lat, lng = +c.lng;
      if (!isFinite(lat) || !isFinite(lng)) return '';
      var latI = Math.round(lat * 1e5), lngI = Math.round(lng * 1e5);
      var tm = timeToMin(c.time);
      var tpart = tm >= 0 ? (',' + tm.toString(36)) : ''; /* 시간 있는 항목만 ,j6 같은 세 번째 토큰 */
      if (c.r !== prevR) {
        out.push(rc);
        fresh = true;
      }
      if (fresh) {
        out.push(cc + latI.toString(36) + ',' + lngI.toString(36) + tpart);
        fresh = false;
      } else {
        out.push(cc + encSigned36(latI - prevLatI) + ',' + encSigned36(lngI - prevLngI) + tpart);
      }
      prevR = c.r; prevLatI = latI; prevLngI = lngI;
    }
    return out.join('.');
  }
  function parseShortCourse(v) {
    if (!v) return null;
    var toks = String(v).split('.');
    var out = [], rid = '', prevLatI = 0, prevLngI = 0, fresh = true;
    for (var i = 0; i < toks.length && out.length < 60; i++) {
      var t = toks[i];
      if (!t) continue;
      if (t.indexOf(',') < 0) {
        var nr = REGION_BY_CODE[t.toLowerCase()];
        if (!nr) continue;
        rid = nr; fresh = true;
        continue;
      }
      if (!rid) continue;
      var cc = t.charAt(0);
      var cid = CAT_BY_CODE[cc] || CAT_BY_CODE[cc.toLowerCase()];
      var parts = t.slice(1).split(',');
      if (!cid || (parts.length !== 2 && parts.length !== 3)) continue;
      var latI, lngI;
      if (fresh) {
        latI = parseInt(parts[0], 36);
        lngI = parseInt(parts[1], 36);
      } else {
        latI = prevLatI + decSigned36(parts[0]);
        lngI = prevLngI + decSigned36(parts[1]);
      }
      if (!isFinite(latI) || !isFinite(lngI)) continue;
      var lat = latI / 1e5, lng = lngI / 1e5;
      if (!validLL(lat, lng)) continue;
      var item = { r: rid, rn: regionName(rid), c: cid, lat: lat, lng: lng };
      if (parts.length === 3 && /^[0-9a-z]+$/i.test(parts[2])) {
        var tt = minToTime(parseInt(parts[2], 36)); /* 세 번째 토큰 = 방문 시간(분, 36진수) */
        if (tt) item.time = tt;
      }
      out.push(item);
      prevLatI = latI; prevLngI = lngI; fresh = false;
    }
    return out.length ? out : null;
  }
  function shareUrl() {
    var sc = shortCourseCode();
    if (sc) return location.origin + location.pathname + '?c=' + sc;
    return location.origin + location.pathname + '?course=' + courseCode();
  }
  function getParam(name) {
    var re = new RegExp('[?&]' + name + '=([^&#]*)');
    var m = location.search.match(re);
    if (!m) return '';
    var v = m[1].replace(/\+/g, ' ');
    try { return decodeURIComponent(v); } catch (e) { return v; }
  }
  function updateUrl() {
    try {
      var q = '?id=' + encodeURIComponent(state.rid);
      if (location.search !== q) history.replaceState(null, '', location.pathname + q);
    } catch (e) {}
  }

  /* ---------------- 토스트 · 로딩 ---------------- */
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2400);
  }
  function setLoading(msg) {
    if (msg) loadingTextEl.textContent = msg;
    loadingEl.hidden = false;
  }
  function hideLoading() { loadingEl.hidden = true; }

  function updateLoading() {
    var rc = regionCache[state.rid];
    if (state.baseLoading || !rc || !rc.baseLoaded) {
      setLoading('불러오는 중…');
      emptyEl.hidden = true;
      return;
    }
    var needExtra = (state.cat === 'all' || state.cat === 'tour' || state.cat === 'pet');
    var needMkt = (state.cat === 'all' || state.cat === 'market');
    var waitingExtra = needExtra && !rc.extraLoaded;
    var waitingMkt = needMkt && !rc.marketLoaded;
    if ((waitingExtra || waitingMkt) && state.shown.length === 0) {
      var msg = state.cat === 'tour' ? '관광지 불러오는 중…'
        : state.cat === 'pet' ? '반려동물 불러오는 중…'
        : state.cat === 'market' ? '전통시장 불러오는 중…'
        : '불러오는 중…';
      setLoading(msg);
      emptyEl.hidden = true;
      return;
    }
    hideLoading();
    var isEmpty = state.shown.length === 0;
    if (isEmpty) {
      emptyEl.textContent = state.q ? '“' + state.q + '” 검색 결과가 없어요' : '이 분류에는 표시할 장소가 없어요';
    }
    emptyEl.hidden = !isEmpty;
  }

  function copyText(text, okMsg) {
    function ok() { toast(okMsg || '복사했어요'); }
    function fail() { toast('복사가 안 돼요. 길게 눌러 복사해 주세요'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, function () {
        if (legacyCopy(text)) ok(); else fail();
      });
    } else if (legacyCopy(text)) ok(); else fail();
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var r = document.execCommand('copy');
      document.body.removeChild(ta);
      return r;
    } catch (e) { return false; }
  }

  /* ---------------- 데이터 정규화 ---------------- */
  function mkPlace(rid, cat, raw, o) {
    o = o || {};
    var lat = +raw.lat, lng = +raw.lng;
    if (!isFinite(lat) || !isFinite(lng) || !validLL(lat, lng)) return null;
    var name = String(raw.name || raw.n || '').trim();
    if (!name) return null;
    var fee = o.fee == null ? '' : String(o.fee);
    if (fee.length > 34) fee = fee.slice(0, 33) + '…';
    return {
      r: rid, c: cat,
      n: name,
      a: String(raw.address || raw.a || '').trim(),
      d: String(raw.district || raw.sg || '').trim(),
      p: String(raw.phone || '').trim(),
      lat: lat, lng: lng,
      sub: o.sub || '',
      hours: o.hours || '',
      fee: fee,
      rating: +o.rating || 0,
      vr: +o.vr || 0,
      br: +o.br || 0,
      pid: o.pid || '',
      extra: o.extra || '',
      key: placeKey(rid, cat, lat, lng, name)
    };
  }

  function buildBase(rid) {
    var d = window.YOOKAON_DATA && window.YOOKAON_DATA[rid];
    var out = [];
    if (!d || !d.tabs) return out;
    var i, list, it, p, t;

    t = d.tabs.play;
    if (t && t.items) {
      list = t.items;
      for (i = 0; i < list.length; i++) {
        it = list[i];
        p = mkPlace(rid, 'play', it, {
          sub: it.kind || '놀이터·키즈카페',
          hours: it.hours || '',
          fee: it.price || '',
          rating: it.visitorScore, vr: it.visitorReviews, br: it.blogReviews,
          pid: pidOf(it)
        });
        if (p) out.push(p);
      }
    }

    t = d.tabs.food;
    if (t && t.items) {
      list = t.items;
      for (i = 0; i < list.length; i++) {
        it = list[i];
        var fsub = it.kind === 'cafe' ? '카페' : (it.type || '맛집');
        if (it.noKidsZone) fsub += ' · 노키즈존';
        p = mkPlace(rid, 'food', it, {
          sub: fsub,
          hours: it.hours || '',
          rating: it.visitorScore, vr: it.visitorReviews, br: it.blogReviews,
          pid: pidOf(it)
        });
        if (p) out.push(p);
      }
    }

    t = d.tabs.medical;
    if (t && t.items) {
      list = t.items;
      for (i = 0; i < list.length; i++) {
        it = list[i];
        var mtype = String(it.type || '').split(' · ')[0];
        var mfee = String(it.price || '');
        if (mfee.length > 22) mfee = '';
        p = mkPlace(rid, 'medical', it, {
          sub: mtype || '병원·약국',
          hours: it.hours || '',
          fee: mfee
        });
        if (p) out.push(p);
      }
    }

    t = d.tabs.parking;
    if (t && t.items) {
      list = t.items;
      for (i = 0; i < list.length; i++) {
        it = list[i];
        p = mkPlace(rid, 'parking', it, {
          sub: [it.kind || '', it.ptype || ''].filter(Boolean).join(' ') || '주차장',
          hours: it.hours || '',
          fee: it.feeNote || it.fee || '',
          extra: it.spaces ? '주차면 ' + fmtNum(it.spaces) + '면' : ''
        });
        if (p) out.push(p);
      }
    }

    return out;
  }

  function buildExtra(rid) {
    var d = window.YOOKAON_DATA && window.YOOKAON_DATA[rid];
    var out = [];
    if (!d || !d.tabs) return out;
    var i, list, it, p, t;

    t = d.tabs.vet;
    if (t && t.items) {
      list = t.items;
      for (i = 0; i < list.length; i++) {
        it = list[i];
        p = mkPlace(rid, 'pet', it, {
          sub: '동물병원',
          hours: it.hours || '',
          rating: it.visitorScore, vr: it.visitorReviews, br: it.blogReviews,
          pid: pidOf(it)
        });
        if (p) out.push(p);
      }
    }

    t = d.tabs.tour;
    if (t && t.items) {
      list = t.items;
      for (i = 0; i < list.length; i++) {
        it = list[i];
        if (it.dogcafe || it.doghotel) {
          /* 애견카페·애견호텔은 🐾 반려동물로 모은다 */
          var psub = it.dogcafe && it.doghotel ? '애견카페·호텔' : (it.dogcafe ? '애견카페' : '애견호텔');
          if (it.sub && it.sub.indexOf('동물') >= 0) psub = it.sub;
          p = mkPlace(rid, 'pet', it, {
            sub: psub,
            hours: it.hours || '',
            rating: it.visitorScore, vr: it.visitorReviews, br: it.blogReviews,
            pid: pidOf(it)
          });
        } else {
          p = mkPlace(rid, 'tour', it, {
            sub: it.sub || it.ttype || '관광지',
            hours: it.hours || '',
            fee: it.fee || '',
            rating: it.visitorScore, vr: it.visitorReviews, br: it.blogReviews,
            pid: pidOf(it)
          });
        }
        if (p) out.push(p);
      }
    }

    return out;
  }

  function buildMarkets(rid) {
    var M = window.TRADITIONAL_MARKETS;
    var out = [];
    if (!M || !M.items) return out;
    var list = M.items;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.r !== rid) continue;
      var lat = +it.la, lng = +it.lo;
      if (!isFinite(lat) || !isFinite(lng) || !validLL(lat, lng)) continue;
      var name = String(it.n || '').trim();
      if (!name) continue;
      var extra = [];
      if (it.s) extra.push('점포 ' + fmtNum(it.s) + '개');
      if (it.p) extra.push(String(it.p).split('+').join('·'));
      if (it.k) extra.push('주차 가능');
      out.push({
        r: rid, c: 'market',
        n: name,
        a: String(it.a || '').trim(),
        d: String(it.sg || '').trim(),
        p: '',
        lat: lat, lng: lng,
        sub: [it.t || '', it.c || ''].filter(Boolean).join(' · ') || '전통시장',
        hours: '',
        fee: '',
        rating: 0, vr: 0, br: 0,
        pid: '',
        extra: extra.join(' · '),
        key: placeKey(rid, 'market', lat, lng, name)
      });
    }
    return out;
  }

  /* ---------------- 스크립트 로더 ---------------- */
  function loadScript(src, cb) {
    var s = document.createElement('script');
    s.src = src;
    s.async = true;
    var done = false;
    s.onload = function () { if (done) return; done = true; cb(true); };
    s.onerror = function () { if (done) return; done = true; cb(false); };
    document.head.appendChild(s);
  }

  /* ---------------- 지도 초기화 ---------------- */
  /* 투명 44×44 컨테이너 안에 점(16px)을 가운데 정렬 — 폰에서 콩알만해 안 눌리던 문제 해결 */
  function dotIcon(cat, sel) {
    var key = cat + (sel ? '|sel' : '');
    if (!iconCache[key]) {
      iconCache[key] = L.divIcon({
        className: 'mp-dot-wrap' + (sel ? ' is-sel-wrap' : ''),
        html: '<span class="mp-dot cat-' + cat + (sel ? ' is-sel' : '') + '"></span>',
        iconSize: [MARKER_SIZE, MARKER_SIZE],
        iconAnchor: [MARKER_SIZE / 2, MARKER_SIZE / 2]
      });
    }
    return iconCache[key];
  }
  function numIcon(n) {
    if (!numIcons[n]) {
      numIcons[n] = L.divIcon({
        className: 'mp-num-wrap',
        html: '<span class="mp-num">' + n + '</span>',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
    }
    return numIcons[n];
  }
  function clusterIcon(clusterObj) {
    var n = clusterObj.getChildCount();
    var size = n < 10 ? 28 : n < 100 ? 34 : n < 1000 ? 40 : 46;
    var cls = n < 100 ? '' : n < 1000 ? ' is-mid' : ' is-big';
    var label;
    if (n < 1000) label = String(n);
    else if (n < 10000) label = (Math.round(n / 100) / 10) + '천';
    else label = Math.round(n / 1000) + '천';
    return L.divIcon({
      html: '<div class="mp-cl' + cls + '" style="width:' + size + 'px;height:' + size + 'px;font-size:' + (n < 100 ? 11 : 12) + 'px">' + label + '</div>',
      className: 'mp-cl-wrap',
      iconSize: L.point(size, size)
    });
  }

  function initMap() {
    if (!window.L) {
      mapEl.innerHTML = '<p class="mp-nolib">지도를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 새로고침해 주세요.</p>';
      return false;
    }
    map = L.map(mapEl, {
      zoomControl: true,
      attributionControl: true,
      minZoom: 6,
      maxZoom: 19,
      zoomSnap: 0.5
    }).setView([36.3, 127.8], 7);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    }).addTo(map);

    if (L.markerClusterGroup) {
      cluster = L.markerClusterGroup({
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        maxClusterRadius: 46,
        iconCreateFunction: clusterIcon
      });
    } else {
      cluster = L.layerGroup();
    }
    map.addLayer(cluster);

    routeLine = L.polyline([], {
      color: '#F26B4E', weight: 3, opacity: 0.85, dashArray: '7 7', lineCap: 'round', interactive: false
    });
    courseLayer = L.layerGroup().addTo(map);

    map.on('click', function () { closePlace(); hideSearchList(); });
    map.on('zoomend', function () { /* 코스 번호 마커는 고정 크기라 별도 처리 없음 */ });

    setTimeout(function () { try { map.invalidateSize(); } catch (e) {} }, 120);
    return true;
  }

  /* ---------------- 렌더링 ---------------- */
  function filterItems() {
    var q = (state.q || '').trim().toLowerCase();
    var toks = q ? q.split(/\s+/) : [];
    var cat = state.cat;
    var out = [];
    var list = state.items;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (cat !== 'all' && p.c !== cat) continue;
      if (toks.length) {
        var hay = (p.n + ' ' + p.d + ' ' + p.a + ' ' + p.sub + ' ' + catLabel(p.c)).toLowerCase();
        var ok = true;
        for (var t = 0; t < toks.length; t++) {
          if (hay.indexOf(toks[t]) < 0) { ok = false; break; }
        }
        if (!ok) continue;
      }
      out.push(p);
    }
    return out;
  }

  var BATCH = 400;
  function renderAll(opts) {
    opts = opts || {};
    if (!map) return;
    var seq = ++renderSeq;
    var shown = filterItems();
    state.shown = shown;
    cluster.clearLayers();

    var markers = [];
    for (var i = 0; i < shown.length; i++) {
      var p = shown[i];
      if (!p._m) {
        p._m = L.marker([p.lat, p.lng], { icon: dotIcon(p.c), keyboard: false, title: p.n });
        p._m.on('click', (function (pl) {
          return function () { openPlace(pl); };
        })(p));
      }
      markers.push(p._m);
    }
    addInBatches(markers, seq, 0);

    renderCourseOverlay();
    updateCourseBtn();
    updateLoading();
    if (opts.refit) fitTo(shown);
    if ((state.q || '').trim()) syncResultList();
  }

  function addInBatches(list, seq, start) {
    if (seq !== renderSeq) return;
    if (!list.length) return;
    var end = Math.min(start + BATCH, list.length);
    cluster.addLayers(list.slice(start, end));
    if (end < list.length) {
      setTimeout(function () { addInBatches(list, seq, end); }, 0);
    }
  }

  function fitTo(list) {
    if (!map) return;
    if (!list || !list.length) {
      var c = CENTERS[state.rid] || [36.3, 127.8];
      map.setView(c, 9, { animate: false });
      return;
    }
    var b = L.latLngBounds([list[0].lat, list[0].lng], [list[0].lat, list[0].lng]);
    for (var i = 1; i < list.length; i++) b.extend([list[i].lat, list[i].lng]);
    map.fitBounds(b, { padding: [16, 16], maxZoom: 12, animate: false });
  }

  function recomputeItems() {
    var rc = regionCache[state.rid];
    if (!rc) { state.items = []; state.itemByKey = {}; return; }
    var next = [].concat(rc.baseItems || [], rc.extraItems || [], rc.marketItems || []);
    var mapByKey = {};
    for (var i = 0; i < next.length; i++) mapByKey[next[i].key] = next[i];
    state.items = next;
    state.itemByKey = mapByKey;
  }

  /* ---------------- 지역 불러오기 ---------------- */
  /* 같은 파일을 두 번 불러오지 않도록 진행 중 콜백을 모아 두는 로더 */
  /* 🍽️ 맛집·카페는 <region>_food.js · <region>_cafe.js 로 나누어 둔 지연 로딩 파일.
     <region>.js 를 읽은 뒤 두 파일을 함께 불러와 tabs.food.items 에 원래 순서대로 병합한다. */
  var FOOD_SPLIT_VER = '20261231fs1';
  function loadRegionFood(rid, cb) {
    var d = window.YOOKAON_DATA && window.YOOKAON_DATA[rid];
    var foodTab = d && d.tabs && d.tabs.food;
    if (!foodTab) { cb(true); return; }
    var items = foodTab.items || [];
    var want = (d.counts && d.counts.food) || 0;
    /* 분리 전 <region>.js 캐시(맛집·카페가 이미 다 들어 있음)라면 그대로 쓴다. */
    if (items.length && items.length >= want) { d._foodSplit = true; cb(true); return; }
    if (d._foodSplit) { cb(true); return; }
    if (d._foodCbs) { d._foodCbs.push(cb); return; }
    d._foodCbs = [cb];
    var left = 2;
    var finish = function () {
      if (--left > 0) return;
      var R = window.YOOKAON_FOOD && window.YOOKAON_FOOD[rid];
      var okAll = !!(R && R.food && R.cafe);
      var cbs = d._foodCbs || [];
      d._foodCbs = null;
      if (okAll) {
        var food = R.food, cafe = R.cafe, fp = R.foodPos || [], cp = R.cafePos || [];
        var out = [];
        if (fp.length === food.length && cp.length === cafe.length) {
          var i = 0, j = 0;
          while (i < food.length || j < cafe.length) {
            if (j >= cafe.length || (i < food.length && fp[i] < cp[j])) out.push(food[i++]);
            else out.push(cafe[j++]);
          }
        } else {
          out = food.concat(cafe);
        }
        if (!foodTab.items) foodTab.items = [];
        for (var k = 0; k < out.length; k++) foodTab.items.push(out[k]);
        d._foodSplit = true;
      }
      for (var c = 0; c < cbs.length; c++) { try { cbs[c](okAll); } catch (e) {} }
    };
    loadScript(DATA_BASE + rid + '_food.js?v=' + FOOD_SPLIT_VER, finish);
    loadScript(DATA_BASE + rid + '_cafe.js?v=' + FOOD_SPLIT_VER, finish);
  }

  function loadRegionBase(rid, cb) {
    var rc = regionCache[rid] || (regionCache[rid] = {});
    if (rc.baseLoaded) { cb(!rc.baseFailed); return; }
    if (rc._baseCbs) { rc._baseCbs.push(cb); return; }
    rc._baseCbs = [cb];
    loadScript(DATA_BASE + rid + '.js', function (ok) {
      var okData = !!(ok && window.YOOKAON_DATA && window.YOOKAON_DATA[rid]);
      var finish = function () {
        var cbs = rc._baseCbs || [];
        rc._baseCbs = null;
        if (okData) {
          rc.baseItems = buildBase(rid);
          rc.baseLoaded = true;
          rc.baseFailed = false;
        } else {
          rc.baseLoaded = true;
          rc.baseFailed = true;
          rc.extraLoaded = true;
          rc.marketLoaded = true;
          rc.baseItems = [];
          rc.extraItems = [];
          rc.marketItems = [];
        }
        for (var i = 0; i < cbs.length; i++) { try { cbs[i](okData); } catch (e) {} }
      };
      if (okData) loadRegionFood(rid, function () { finish(); });
      else finish();
    });
  }

  function loadRegionExtra(rid, cb) {
    var rc = regionCache[rid] || (regionCache[rid] = {});
    if (rc.extraLoaded) { cb(!!rc.extraItems); return; }
    if (rc._extraCbs) { rc._extraCbs.push(cb); return; }
    rc._loadingExtra = true;
    rc._extraCbs = [cb];
    loadScript(DATA_BASE + rid + '_extra.js', function (ok) {
      var okData = !!(ok && window.YOOKAON_DATA && window.YOOKAON_DATA[rid]);
      var cbs = rc._extraCbs || [];
      rc._extraCbs = null;
      rc._loadingExtra = false;
      rc.extraLoaded = true;
      rc.extraItems = okData ? buildExtra(rid) : [];
      for (var i = 0; i < cbs.length; i++) { try { cbs[i](okData); } catch (e) {} }
    });
  }

  function loadRegionMarket(rid, cb) {
    var rc = regionCache[rid] || (regionCache[rid] = {});
    if (rc.marketLoaded) { cb(!!rc.marketItems); return; }
    if (rc._marketCbs) { rc._marketCbs.push(cb); return; }
    rc._marketCbs = [cb];
    function finish(ok) {
      var cbs = rc._marketCbs || [];
      rc._marketCbs = null;
      rc.marketLoaded = true;
      rc.marketItems = ok ? buildMarkets(rid) : [];
      for (var i = 0; i < cbs.length; i++) { try { cbs[i](!!ok); } catch (e) {} }
    }
    if (window.TRADITIONAL_MARKETS && window.TRADITIONAL_MARKETS.items) {
      finish(true);
      return;
    }
    rc._loadingMarket = true;
    loadScript(DATA_BASE + 'traditional_markets.js', function (ok) {
      rc._loadingMarket = false;
      finish(ok);
    });
  }

  /* ?c= 공유 코스 복원용 — 베이스 먼저, 그다음 필요한 추가·시장 파일 순서 보장 */
  function loadRegionForMatch(rid, needExtra, needMarket, cb) {
    loadRegionBase(rid, function () {
      var left = 1 + (needExtra ? 1 : 0) + (needMarket ? 1 : 0);
      function tick() { if (--left <= 0) cb(); }
      tick();
      if (needExtra) loadRegionExtra(rid, tick);
      if (needMarket) loadRegionMarket(rid, tick);
    });
  }

  function selectRegion(rid, opts) {
    opts = opts || {};
    if (!REGION_BY_ID[rid]) rid = DEFAULT_RID;
    state.rid = rid;
    saveLastRegion(rid);
    updateUrl();
    regionSel.value = rid;

    var token = ++loadToken;
    closePlace();
    closeCourseSheet();
    hideSearchList();
    state.items = [];
    state.itemByKey = {};
    state.shown = [];
    if (cluster) cluster.clearLayers();
    renderCourseOverlay();
    updateCourseBtn();

    var rc = regionCache[rid];
    if (rc && rc.baseLoaded) {
      state.baseLoading = false;
      recomputeItems();
      renderAll({ refit: true });
      applyPendingLocate();
      ensureExtras(rid, token);
      return;
    }

    state.baseLoading = true;
    setLoading('불러오는 중…');
    loadRegionBase(rid, function (ok) {
      if (token !== loadToken) return;
      state.baseLoading = false;
      if (ok && window.YOOKAON_DATA && window.YOOKAON_DATA[rid]) {
        recomputeItems();
        renderAll({ refit: true });
        applyPendingLocate();
        ensureExtras(rid, token);
      } else {
        hideLoading();
        applyPendingLocate();
        toast('지역 정보를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요');
      }
    });
  }

  function applyPendingLocate() {
    if (!state.locateAfterLoad || !map) return;
    var ll = state.locateAfterLoad;
    state.locateAfterLoad = null;
    map.setView([ll.lat, ll.lng], 14, { animate: true });
  }

  function ensureExtras(rid, token) {
    var rc = regionCache[rid];
    if (!rc) return;
    var done = function () {
      if (state.rid === rid) updateLoading();
    };

    if (!rc.extraLoaded && !rc._extraCbs) {
      loadRegionExtra(rid, function () {
        if (state.rid === rid) {
          recomputeItems();
          renderAll({ refit: false });
          refreshAfterData();
        }
        done();
      });
    }

    if (!rc.marketLoaded && !rc._marketCbs) {
      loadRegionMarket(rid, function () {
        if (state.rid === rid) {
          recomputeItems();
          renderAll({ refit: false });
          refreshAfterData();
        }
        done();
      });
    }
  }

  /* ---------------- 장소 시트 ---------------- */
  function placeQuery(p) {
    if (p.a) return p.a;
    return [regionFull(p.r), p.d, p.n].filter(Boolean).join(' ');
  }
  function naverHref(p) {
    if (p.pid) return 'https://m.place.naver.com/place/' + p.pid + '/home';
    return 'https://m.map.naver.com/search2/search.naver?query=' + encodeURIComponent(placeQuery(p));
  }
  function kakaoHref(p) {
    return 'https://map.kakao.com/link/search/' + encodeURIComponent(placeQuery(p));
  }

  function metaHtml(p) {
    var out = [];
    if (p.rating) {
      out.push('<span class="mp-m-star">⭐ ' + (+p.rating).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + '</span>');
    }
    if (p.vr) out.push('<span>방문자 리뷰 ' + fmtNum(p.vr) + '</span>');
    if (p.br) out.push('<span>블로그 ' + fmtNum(p.br) + '</span>');
    if (p.hours) out.push('<span class="mp-m-hours">🕒 ' + esc(p.hours) + '</span>');
    if (p.fee) out.push('<span class="mp-m-fee">💰 ' + esc(p.fee) + '</span>');
    if (p.extra) out.push('<span>' + esc(p.extra) + '</span>');
    return out.join('');
  }

  function openPlace(p, opts) {
    if (!p) return;
    opts = opts || {};
    state.sel = p;
    closeCourseSheet();
    closeTripSheet();
    hideSearchList();

    var cat = CAT_BY_ID[p.c] || CAT_BY_ID.all;
    placeBadge.className = 'mp-badge mp-cat-' + p.c;
    placeBadge.textContent = catBadgeText(p.c);
    var regParts = [regionName(p.r), p.d, p.sub].filter(Boolean);
    placeReg.textContent = regParts.join(' · ');
    placeName.textContent = p.n;
    placeName.title = p.n;
    placeAddr.textContent = p.a || '주소 정보 없음';
    addrCopyBtn.hidden = !p.a;

    var mh = metaHtml(p);
    placeMeta.innerHTML = mh;
    placeMeta.hidden = !mh;

    kakaoLink.href = kakaoHref(p);
    naverLink.href = naverHref(p);
    updateAddBtn();

    placeSheet.hidden = false;
    placeSheet.classList.remove('is-open');
    void placeSheet.offsetWidth; /* 시트 올라오는 애니메이션 재시작 */
    placeSheet.classList.add('is-open');

    if (map) {
      var z = Math.max(map.getZoom(), opts.zoom || 15);
      map.setView([p.lat, p.lng], z, { animate: false });
      centerAboveSheet(p, true);
      updateSelMarker(p);
    }
  }

  /* 선택된 장소는 클러스터 위에 덮는 강조 마커(zIndexOffset 최상위)로 항상 보이게 */
  function updateSelMarker(p) {
    if (!map || !window.L) return;
    if (!selMarker) {
      selMarker = L.marker([p.lat, p.lng], {
        icon: dotIcon(p.c, true), interactive: false, keyboard: false, zIndexOffset: 3000
      });
    } else {
      selMarker.setLatLng([p.lat, p.lng]);
      selMarker.setIcon(dotIcon(p.c, true));
      selMarker.setZIndexOffset(3000);
    }
    if (!map.hasLayer(selMarker)) selMarker.addTo(map);
  }
  function clearSelMarker() {
    if (selMarker && map && map.hasLayer(selMarker)) map.removeLayer(selMarker);
  }

  /* 시트 위쪽 가시 영역의 중앙으로 선택 장소를 옮긴다 (지금 중심에서 그 픽셀이 보이는 만큼 반대편으로 이동) */
  function centerAboveSheet(p, animate) {
    if (!map || placeSheet.hidden) return;
    var size = map.getSize();
    var sh = placeSheet.offsetHeight || 190;
    var targetY = Math.max(56, (size.y - sh) * 0.5);
    var target = map.containerPointToLatLng(L.point(size.x / 2, size.y - targetY));
    if (animate === false) map.panTo(target, { animate: false });
    else map.panTo(target, { animate: true, duration: 0.25 });
  }

  function closePlace() {
    if (placeSheet.hidden) { state.sel = null; clearSelMarker(); return; }
    placeSheet.hidden = true;
    placeSheet.classList.remove('is-open');
    state.sel = null;
    clearSelMarker();
  }

  function updateAddBtn() {
    if (!state.sel) return;
    var has = inCourse(state.sel.key);
    addBtn.classList.toggle('is-in', has);
    addBtn.textContent = has ? '✓ 코스에 담김' : '+ 내 코스 담기';
    addBtn.setAttribute('aria-pressed', has ? 'true' : 'false');
  }

  /* ---------------- 내 코스 ---------------- */
  function inCourse(key) {
    for (var i = 0; i < course.length; i++) if (course[i].key === key) return true;
    return false;
  }
  function compactOf(p) {
    return {
      key: p.key, r: p.r, rn: regionName(p.r), c: p.c, n: p.n,
      a: p.a || '', d: p.d || '', lat: +p.lat, lng: +p.lng
    };
  }
  function addToCourse(p) {
    if (!p) return false;
    if (inCourse(p.key)) { toast('이미 내 코스에 있어요'); return false; }
    course.push(compactOf(p));
    saveCourse();
    afterCourseChange();
    toast('내 코스에 담았어요 (' + course.length + '곳)');
    return true;
  }
  function removeFromCourse(key) {
    var next = [], removed = false;
    for (var i = 0; i < course.length; i++) {
      if (course[i].key === key) { removed = true; continue; }
      next.push(course[i]);
    }
    if (!removed) return;
    course = next;
    saveCourse();
    afterCourseChange();
    toast('내 코스에서 뺐어요');
  }
  function moveCourse(i, dir) {
    var j = i + dir;
    if (i < 0 || j < 0 || i >= course.length || j >= course.length) return;
    var t = course[i]; course[i] = course[j]; course[j] = t;
    saveCourse();
    afterCourseChange();
  }
  function setCourseTime(i, v) {
    var c = course[i];
    if (!c) return;
    var tt = normTime(v);
    if (tt) c.time = tt; else delete c.time;
    saveCourse();
    refreshTimeRow(i);
  }
  function clearCourse() {
    if (!course.length) return;
    course = [];
    saveCourse();
    afterCourseChange();
    toast('내 코스를 비웠어요');
  }
  function afterCourseChange() {
    closeTimePicker();
    renderCourseOverlay();
    updateCourseBtn();
    if (!courseSheet.hidden) renderCourseSheet();
    if (state.sel) updateAddBtn();
    if (tripSheet && !tripSheet.hidden) renderTripAll();
  }

  function updateCourseBtn() {
    courseNEl.textContent = String(course.length);
    courseBtn.classList.toggle('is-empty', course.length === 0);
  }

  function fullOfCourse(c) {
    return state.itemByKey[c.key] || {
      key: c.key, r: c.r, c: c.c, n: c.n, a: c.a || '', d: c.d || '', p: '',
      lat: c.lat, lng: c.lng, sub: '', hours: '', fee: '', rating: 0, vr: 0, br: 0,
      pid: '', extra: ''
    };
  }

  function renderCourseOverlay() {
    if (!courseLayer || !routeLine) return;
    courseLayer.clearLayers();
    var pts = [];
    for (var i = 0; i < course.length; i++) {
      var c = course[i];
      if (c.r !== state.rid) continue;
      var m = L.marker([c.lat, c.lng], { icon: numIcon(i + 1), zIndexOffset: 1000, keyboard: false, title: c.n });
      m.on('click', (function (cc) {
        return function () { openPlace(fullOfCourse(cc)); };
      })(c));
      courseLayer.addLayer(m);
      pts.push([c.lat, c.lng]);
    }
    routeLine.setLatLngs(pts.length > 1 ? pts : []);
    if (pts.length > 1) {
      if (!map.hasLayer(routeLine)) routeLine.addTo(map);
    } else if (map.hasLayer(routeLine)) {
      map.removeLayer(routeLine);
    }
  }

  function haversine(a, b) {
    var R = 6371;
    var dLat = (b.lat - a.lat) * Math.PI / 180;
    var dLng = (b.lng - a.lng) * Math.PI / 180;
    var la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  function fmtKm(km) {
    if (km < 1) return Math.max(1, Math.round(km * 1000)) + 'm';
    return km.toFixed(1) + 'km';
  }
  function courseTotalKm() {
    var t = 0;
    for (var i = 0; i < course.length - 1; i++) t += haversine(course[i], course[i + 1]);
    return t;
  }

  function renderCourseSheet() {
    closeTimePicker();
    var n = course.length;
    var total = n > 1 ? courseTotalKm() : 0;
    courseCount.textContent = n ? (n + '곳' + (n > 1 ? ' · 직선 약 ' + fmtKm(total) : '')) : '';
    clearArmed(false);

    if (!n) {
      courseList.innerHTML = '<p class="mp-cs-empty">아직 담은 곳이 없어요.<br>지도에서 마커를 눌러 <b>+ 내 코스 담기</b>로 추가해 보세요.</p>';
      return;
    }
    var html = '';
    for (var i = 0; i < course.length; i++) {
      var c = course[i];
      var subParts = [catLabel(c.c), c.rn || regionName(c.r), c.d].filter(Boolean);
      var tt = normTime(c.time);
      html += '<div class="mp-cs-item" data-i="' + i + '">' +
        '<span class="mp-cs-num">' + (i + 1) + '</span>' +
        '<div class="mp-cs-info">' +
          '<button type="button" class="mp-cs-name" data-go="' + i + '" title="' + esc(c.n) + '">' + esc(c.n) + '</button>' +
          '<div class="mp-cs-subrow">' +
            '<span class="mp-cs-sub">' + esc(subParts.join(' · ')) + '</span>' +
            '<button type="button" class="mp-cs-time' + (tt ? ' is-set' : '') + '" data-act="timepick" data-i="' + i + '" title="방문 시간 선택" aria-haspopup="dialog" aria-controls="mpTimeSheet" aria-label="' + (i + 1) + '번 장소 방문 시간 선택' + (tt ? ', 지금 ' + esc(tt) : '') + '">' +
              '<span class="mp-cs-timeface" aria-hidden="true">' + timeFace(tt) + '</span>' +
            '</button>' +
            '<button type="button" class="mp-cs-timex" data-act="timeclr" data-i="' + i + '" aria-label="방문 시간 지우기"' + (tt ? '' : ' hidden') + '>✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="mp-cs-ops">' +
          '<button type="button" data-act="up" data-i="' + i + '" aria-label="위로"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" data-act="down" data-i="' + i + '" aria-label="아래로"' + (i === n - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" class="mp-del" data-act="del" data-i="' + i + '" aria-label="삭제">✕</button>' +
        '</div>' +
      '</div>';
      if (i < n - 1) {
        var km = haversine(c, course[i + 1]);
        html += '<div class="mp-cs-dist">↘ 직선 약 ' + fmtKm(km) + '</div>';
      }
    }
    courseList.innerHTML = html;
  }

  function timeFace(tt) {
    return tt ? '🕒 <b>' + esc(tt) + '</b>' : '🕒 시간';
  }

  /* 시간이 바뀐 항목만 그 자리에서 고친다(시트를 다시 그리지 않아 스크롤 위치 유지) */
  function refreshTimeRow(i) {
    var c = course[i];
    if (!c) return;
    var row = courseList.querySelector('.mp-cs-item[data-i="' + i + '"]');
    if (!row) return;
    var tt = normTime(c.time);
    var chip = row.querySelector('.mp-cs-time');
    var face = row.querySelector('.mp-cs-timeface');
    var xbtn = row.querySelector('.mp-cs-timex');
    if (chip) {
      chip.classList.toggle('is-set', !!tt);
      chip.setAttribute('aria-label', (i + 1) + '번 장소 방문 시간 선택' + (tt ? ', 지금 ' + tt : ''));
    }
    if (face) face.innerHTML = timeFace(tt);
    if (xbtn) xbtn.hidden = !tt;
  }

  /* ---------------- 24시간 방문 시간 선택 시트 (00~23시 / 00~55분) ---------------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function renderTimePicker() {
    if (!timeSheet) return;
    var hb = '', mb = '';
    for (var h = 0; h < 24; h++) {
      var hon = timePick.h === h;
      hb += '<button type="button" class="mp-tp-btn' + (hon ? ' is-on' : '') + '" data-tp="h" data-v="' + h + '" aria-pressed="' + (hon ? 'true' : 'false') + '">' + pad2(h) + '</button>';
    }
    for (var mm = 0; mm < 60; mm += 5) {
      var mon = timePick.m === mm;
      mb += '<button type="button" class="mp-tp-btn' + (mon ? ' is-on' : '') + '" data-tp="m" data-v="' + mm + '" aria-pressed="' + (mon ? 'true' : 'false') + '">' + pad2(mm) + '</button>';
    }
    timeHoursEl.innerHTML = hb;
    timeMinsEl.innerHTML = mb;
    updateTimePreview();
  }

  function updateTimePreview() {
    var ready = timePick.h >= 0 && timePick.m >= 0;
    var txt = (timePick.h >= 0 ? pad2(timePick.h) : '--') + ':' + (timePick.m >= 0 ? pad2(timePick.m) : '--');
    if (timePreviewEl) {
      timePreviewEl.textContent = txt;
      timePreviewEl.classList.toggle('is-ready', ready);
    }
    if (timeApplyBtn) timeApplyBtn.disabled = !ready;
  }

  function openTimePicker(i) {
    var c = course[i];
    if (!c || !timeSheet) return;
    var tt = normTime(c.time);
    timePick = { i: i, h: -1, m: -1 };
    if (tt) {
      timePick.h = +tt.slice(0, 2);
      timePick.m = +tt.slice(3, 5); /* 5분 단위가 아닌 기존 값(예: 14:32)도 그대로 유지되고, 분 버튼을 누르면 바뀜 */
    }
    if (timePlaceEl) timePlaceEl.textContent = c.n || '';
    timeBack.hidden = false;
    timeSheet.hidden = false;
    renderTimePicker();
  }

  function closeTimePicker() {
    if (!timeSheet || timeSheet.hidden) { timePick.i = -1; return; }
    timeSheet.hidden = true;
    if (timeBack) timeBack.hidden = true;
    timePick.i = -1;
  }

  function applyTimePicker() {
    if (timePick.i < 0 || timePick.h < 0 || timePick.m < 0) return;
    var i = timePick.i;
    var v = pad2(timePick.h) + ':' + pad2(timePick.m);
    setCourseTime(i, v);
    closeTimePicker();
  }

  function clearTimePicker() {
    if (timePick.i < 0) return;
    var i = timePick.i;
    setCourseTime(i, '');
    closeTimePicker();
  }

  function clearArmed(on) {
    state.clearArmed = !!on;
    clearTimeout(clearTimer);
    courseClearBtn.textContent = on ? '정말 비울까요?' : '전체 비우기';
    if (on) {
      clearTimer = setTimeout(function () { clearArmed(false); }, 3000);
    }
  }

  function openCourseSheet() {
    closePlace();
    closeTripSheet();
    courseSheet.hidden = false;
    renderCourseSheet();
    fitCourseView();
  }

  /* 내 코스를 열면 지도도 담은 곳 전체가 보이도록 맞춘다 (드로어에 가리지 않는 영역 기준) */
  function fitCourseView() {
    if (!map) return;
    var pts = [];
    for (var i = 0; i < course.length; i++) {
      if (course[i].r === state.rid) pts.push([course[i].lat, course[i].lng]);
    }
    if (!pts.length) return;
    var size = map.getSize();
    var sheetH = courseSheet.offsetHeight || 230;
    if (pts.length === 1) {
      map.setView(pts[0], Math.max(map.getZoom(), 14), { animate: false });
      var targetY = Math.max(56, (size.y - sheetH) * 0.5);
      var target = map.containerPointToLatLng(L.point(size.x / 2, size.y - targetY));
      map.panTo(target, { animate: true, duration: 0.25 });
      return;
    }
    var b = L.latLngBounds(pts[0], pts[0]);
    for (var j = 1; j < pts.length; j++) b.extend(pts[j]);
    map.fitBounds(b, {
      paddingTopLeft: L.point(16, 44),
      paddingBottomRight: L.point(16, Math.min(sheetH + 28, Math.max(40, size.y - 60))),
      maxZoom: 15,
      animate: true
    });
  }
  function closeCourseSheet() {
    closeTimePicker();
    if (courseSheet.hidden) return;
    courseSheet.hidden = true;
    clearArmed(false);
  }

  function courseText() {
    var lines = ['📋 내 코스 (' + course.length + '곳)'];
    for (var i = 0; i < course.length; i++) {
      var c = course[i];
      var where = [catLabel(c.c), c.rn || regionName(c.r), c.d].filter(Boolean).join(' · ');
      var tt = normTime(c.time);
      lines.push((i + 1) + '. ' + (tt ? tt + ' ' : '') + c.n + ' (' + where + ')' + (c.a ? ' — ' + c.a : ''));
    }
    if (course.length > 1) lines.push('직선거리 합계 약 ' + fmtKm(courseTotalKm()));
    lines.push('🗺️ ' + shareUrl());
    return lines.join('\n');
  }

  /* ---------------- 🎒 준비물 체크 + 💰 예상 경비(N빵) ----------------
     · 로그인·서버 없이 localStorage 저장 — 현재 내 코스(장소 목록)마다 별도 버킷
     · 기존 코스 데이터·?c= 공유 링크·시간 피커는 건드리지 않고 읽기만 한다 */
  function tripHash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  function tripBucketKey() {
    if (!course.length) return 'empty';
    var s = '';
    for (var i = 0; i < course.length; i++) s += (i ? '\n' : '') + course[i].key;
    return 'c' + course.length + '_' + tripHash(s);
  }
  function tripLoadStore() {
    var raw = lsGet(TRIP_KEY);
    if (raw) {
      try {
        var o = JSON.parse(raw);
        if (o && o.buckets && typeof o.buckets === 'object' && !Array.isArray(o.buckets)) return o;
      } catch (e) {}
    }
    return { v: 1, buckets: {} };
  }
  function tripSave() {
    if (!tripStore) tripStore = { v: 1, buckets: {} };
    lsSet(TRIP_KEY, JSON.stringify(tripStore));
  }
  function tripId(p) {
    return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function tripNorm(s) {
    return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase();
  }
  function tripBucket() {
    if (!tripStore) tripStore = tripLoadStore();
    if (!tripStore.buckets || typeof tripStore.buckets !== 'object') tripStore.buckets = {};
    var k = tripBucketKey();
    var b = tripStore.buckets[k];
    if (!b || typeof b !== 'object') b = tripStore.buckets[k] = { check: [], budget: [], people: 2 };
    if (!Array.isArray(b.check)) b.check = [];
    if (!Array.isArray(b.budget)) b.budget = [];
    var pp = parseInt(b.people, 10);
    b.people = (!pp || pp < 1) ? 2 : Math.min(TRIP_PEOPLE_MAX, pp);
    /* 손상된 로컬 값 정리 */
    var c2 = [], b2 = [], i, x;
    for (i = 0; i < b.check.length; i++) {
      x = b.check[i];
      if (!x || typeof x.t !== 'string' || !x.t.trim()) continue;
      c2.push({ id: String(x.id || tripId('c')), t: x.t.trim().slice(0, 30), d: !!x.d });
    }
    b.check = c2;
    for (i = 0; i < b.budget.length; i++) {
      x = b.budget[i];
      if (!x || !x.n || !isFinite(+x.a)) continue;
      b2.push({ id: String(x.id || tripId('b')), n: String(x.n).slice(0, 24), a: Math.max(0, Math.round(+x.a)), c: TRIP_CAT[x.c] ? x.c : '기타' });
    }
    b.budget = b2;
    return b;
  }
  /* 총액 → 1인당 N빵: 나누어떨어지면 그대로, 아니면 1만원 이상은 100원 단위 · 그 아래는 1원 단위 반올림 */
  function tripTotals(b) {
    var total = 0;
    for (var i = 0; i < b.budget.length; i++) total += b.budget[i].a;
    var people = b.people || 1;
    var raw = total / people;
    var per, note = '';
    if (Math.abs(raw - Math.round(raw)) < 1e-9) {
      per = Math.round(raw);
    } else if (raw >= 10000) {
      per = Math.round(raw / 100) * 100;
      note = '100원 단위 반올림';
    } else {
      per = Math.round(raw);
      note = '1원 단위 반올림';
    }
    return { total: total, people: people, per: per, note: note };
  }
  function tripScopeText() {
    return course.length ? ('📋 내 코스 ' + course.length + '곳 기준') : '📋 코스 없음 · 기본';
  }
  function renderTripCheck() {
    if (!chkListEl) return;
    var b = tripBucket();
    var done = 0, html = '';
    for (var i = 0; i < b.check.length; i++) {
      var it = b.check[i];
      if (it.d) done++;
      html += '<li class="mp-chk-item' + (it.d ? ' is-done' : '') + '" data-id="' + esc(it.id) + '">' +
        '<button type="button" class="mp-chk-box" data-act="toggle" role="checkbox" aria-checked="' + (it.d ? 'true' : 'false') + '" aria-label="' + esc(it.t) + ' 체크">' +
          '<span aria-hidden="true">✓</span></button>' +
        '<span class="mp-chk-tx">' + esc(it.t) + '</span>' +
        '<button type="button" class="mp-chk-del" data-act="delete" aria-label="' + esc(it.t) + ' 삭제">✕</button>' +
      '</li>';
    }
    if (!b.check.length) {
      html = '<li class="mp-trip-empty">아직 준비물이 없어요.<br>위 템플릿을 누르면 한 번에 채워져요.</li>';
    }
    chkListEl.innerHTML = html;
    var cnt = done + '/' + b.check.length;
    chkCountEl.textContent = '✅ 완료 ' + cnt;
    tripCheckBadge.textContent = cnt;
    chkResetBtn.disabled = done === 0;
    chkResetBtn.classList.toggle('is-off', done === 0);
  }
  function renderTripBudget() {
    if (!budListEl) return;
    var b = tripBucket();
    var t = tripTotals(b);
    var html = '';
    for (var i = 0; i < b.budget.length; i++) {
      var it = b.budget[i];
      var cat = TRIP_CAT[it.c] || TRIP_CAT['기타'];
      html += '<li class="mp-bud-item" data-id="' + esc(it.id) + '">' +
        '<span class="mp-bud-cmp mp-bud-c-' + cat.cls + '">' + cat.emoji + ' ' + esc(it.c) + '</span>' +
        '<span class="mp-bud-nm">' + esc(it.n) + '</span>' +
        '<span class="mp-bud-amt">' + fmtNum(it.a) + '원</span>' +
        '<button type="button" class="mp-bud-del" data-act="delete" aria-label="' + esc(it.n) + ' 삭제">✕</button>' +
      '</li>';
    }
    if (!b.budget.length) {
      html = '<li class="mp-trip-empty">예상 경비 항목을 추가해 보세요.<br>입장료 · 점심 · 주차비처럼 적으면 돼요.</li>';
    }
    budListEl.innerHTML = html;
    peopleNEl.textContent = String(t.people);
    peopleMinusBtn.disabled = t.people <= 1;
    peoplePlusBtn.disabled = t.people >= TRIP_PEOPLE_MAX;
    budTotalEl.textContent = fmtNum(t.total) + '원';
    budPerEl.textContent = fmtNum(t.per) + '원';
    budPerWhoEl.textContent = '(' + t.people + '명)';
    budPerNoteEl.textContent = t.note ? '(' + t.note + ')' : '';
    tripBudBadge.textContent = t.total ? fmtNum(t.total) + '원' : '';
    tripBudBadge.hidden = !t.total;
  }
  function setTripTab(tab) {
    tripTab = tab === 'budget' ? 'budget' : 'check';
    var isCheck = tripTab === 'check';
    tripTabCheck.classList.toggle('is-active', isCheck);
    tripTabBud.classList.toggle('is-active', !isCheck);
    tripTabCheck.setAttribute('aria-selected', isCheck ? 'true' : 'false');
    tripTabBud.setAttribute('aria-selected', isCheck ? 'false' : 'true');
    tripCheckPane.hidden = !isCheck;
    tripBudPane.hidden = isCheck;
  }
  function renderTripAll() {
    if (!tripSheet) return;
    tripScope.textContent = tripScopeText();
    renderTripCheck();
    renderTripBudget();
    setTripTab(tripTab);
  }
  function openTripSheet() {
    if (!tripSheet) return;
    closePlace();
    closeCourseSheet();
    tripSheet.hidden = false;
    renderTripAll();
  }
  function closeTripSheet() {
    if (!tripSheet || tripSheet.hidden) return;
    tripSheet.hidden = true;
  }
  function addTripTemplate(tplId) {
    var tpl = null;
    for (var k = 0; k < TRIP_TPL.length; k++) if (TRIP_TPL[k].id === tplId) tpl = TRIP_TPL[k];
    if (!tpl) return;
    var b = tripBucket();
    var have = {};
    for (var i = 0; i < b.check.length; i++) have[tripNorm(b.check[i].t)] = 1;
    var added = 0;
    for (var j = 0; j < tpl.items.length; j++) {
      var t = tpl.items[j];
      var key = tripNorm(t);
      if (have[key]) continue;
      have[key] = 1;
      b.check.push({ id: tripId('c'), t: t, d: false });
      added++;
    }
    if (!added) { toast('이미 있는 준비물만 있어요'); return; }
    tripSave();
    renderTripCheck();
    toast(tpl.label + ' ' + added + '개 추가했어요');
  }
  function addTripCheck(raw) {
    var t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!t) { toast('준비물 이름을 입력해 주세요'); return; }
    if (t.length > 30) t = t.slice(0, 30);
    var b = tripBucket();
    for (var i = 0; i < b.check.length; i++) {
      if (tripNorm(b.check[i].t) === tripNorm(t)) { toast('이미 있는 준비물이에요'); return; }
    }
    b.check.push({ id: tripId('c'), t: t, d: false });
    tripSave();
    chkInput.value = '';
    renderTripCheck();
    toast('준비물에 추가했어요');
  }
  function toggleTripCheck(id) {
    var b = tripBucket();
    for (var i = 0; i < b.check.length; i++) {
      if (b.check[i].id === id) { b.check[i].d = !b.check[i].d; break; }
    }
    tripSave();
    renderTripCheck();
  }
  function deleteTripCheck(id) {
    var b = tripBucket();
    var next = [], removed = false;
    for (var i = 0; i < b.check.length; i++) {
      if (b.check[i].id === id) { removed = true; continue; }
      next.push(b.check[i]);
    }
    if (!removed) return;
    b.check = next;
    tripSave();
    renderTripCheck();
  }
  function resetTripChecks() {
    var b = tripBucket();
    var any = false;
    for (var i = 0; i < b.check.length; i++) { if (b.check[i].d) { b.check[i].d = false; any = true; } }
    if (!any) return;
    tripSave();
    renderTripCheck();
    toast('체크를 모두 풀었어요');
  }
  function addTripBudget() {
    var name = String(budNameEl.value || '').replace(/\s+/g, ' ').trim();
    var amt = parseInt(String(budAmtEl.value || '').replace(/[^\d]/g, ''), 10);
    if (!name) { toast('항목 이름을 입력해 주세요'); try { budNameEl.focus(); } catch (e1) {} return; }
    if (!amt || amt <= 0) { toast('금액을 숫자로 입력해 주세요'); try { budAmtEl.focus(); } catch (e2) {} return; }
    if (amt > 999999999) amt = 999999999;
    var cat = budCatEl.value;
    if (!TRIP_CAT[cat]) cat = '기타';
    var b = tripBucket();
    b.budget.push({ id: tripId('b'), n: name.slice(0, 24), a: amt, c: cat });
    tripSave();
    budNameEl.value = '';
    budAmtEl.value = '';
    renderTripBudget();
    toast(name + ' ' + fmtNum(amt) + '원 추가');
  }
  function deleteTripBudget(id) {
    var b = tripBucket();
    var next = [], removed = false;
    for (var i = 0; i < b.budget.length; i++) {
      if (b.budget[i].id === id) { removed = true; continue; }
      next.push(b.budget[i]);
    }
    if (!removed) return;
    b.budget = next;
    tripSave();
    renderTripBudget();
  }
  function stepTripPeople(dir) {
    var b = tripBucket();
    var n = b.people + dir;
    if (n < 1) n = 1;
    if (n > TRIP_PEOPLE_MAX) n = TRIP_PEOPLE_MAX;
    if (n === b.people) return;
    b.people = n;
    tripSave();
    renderTripBudget();
  }
  /* 📋 코스+준비물+경비 텍스트 복사 — 카톡 단톡방에 붙여넣을 깔끔 요약 */
  function tripText() {
    var b = tripBucket();
    var t = tripTotals(b);
    var lines = [];
    if (course.length) {
      lines.push('📋 내 코스 (' + course.length + '곳)');
      for (var i = 0; i < course.length; i++) {
        var c = course[i];
        var where = [catLabel(c.c), c.rn || regionName(c.r), c.d].filter(Boolean).join(' · ');
        var tt = normTime(c.time);
        lines.push((i + 1) + '. ' + (tt ? tt + ' ' : '') + c.n + ' (' + where + ')' + (c.a ? ' — ' + c.a : ''));
      }
      if (course.length > 1) lines.push('직선거리 합계 약 ' + fmtKm(courseTotalKm()));
      lines.push('🗺️ ' + shareUrl());
    }
    if (b.check.length) {
      var done = 0;
      for (var k = 0; k < b.check.length; k++) if (b.check[k].d) done++;
      if (lines.length) lines.push('');
      lines.push('🎒 준비물 (' + done + '/' + b.check.length + ')');
      for (var m = 0; m < b.check.length; m++) {
        lines.push((b.check[m].d ? '✅ ' : '⬜ ') + b.check[m].t);
      }
    }
    if (b.budget.length) {
      if (lines.length) lines.push('');
      lines.push('💰 예상 경비 · ' + t.people + '명');
      for (var n = 0; n < b.budget.length; n++) {
        var bi = b.budget[n];
        lines.push('· ' + bi.n + ' ' + fmtNum(bi.a) + '원 (' + bi.c + ')');
      }
      lines.push('총 ' + fmtNum(t.total) + '원 · 1인당 ' + fmtNum(t.per) + '원' + (t.note ? ' (' + t.note + ')' : ''));
    }
    return lines.join('\n');
  }

  /* ---------------- 검색 자동 결과 · 드롭다운 ---------------- */
  function blurSearch() {
    try { if (document.activeElement === searchEl) searchEl.blur(); } catch (e) {}
  }
  function hideSearchList() {
    if (!searchListEl) return;
    if (!searchListEl.hidden) searchListEl.hidden = true;
    searchListEl.classList.remove('is-open');
  }
  function showSearchList(list) {
    if (!searchListEl) return;
    state.results = list.slice(0, 30);
    var html = '<div class="mp-res-head">검색 결과 ' + fmtNum(list.length) + '곳</div>';
    for (var i = 0; i < state.results.length; i++) {
      var p = state.results[i];
      var c = CAT_BY_ID[p.c] || {};
      var sub = [(c.emoji ? c.emoji + ' ' : '') + (c.label || ''), p.d, p.a].filter(Boolean).join(' · ');
      html += '<button type="button" class="mp-res-item" role="option" data-i="' + i + '">' +
        '<span class="mp-res-ic mp-cat-' + esc(p.c) + '" aria-hidden="true">' + (c.emoji || '📍') + '</span>' +
        '<span class="mp-res-tx"><strong>' + esc(p.n) + '</strong><small>' + esc(sub) + '</small></span>' +
        '<span class="mp-res-arrow" aria-hidden="true">›</span>' +
      '</button>';
    }
    searchListEl.innerHTML = html;
    searchListEl.hidden = false;
    searchListEl.classList.add('is-open');
  }
  function syncResultList() {
    var q = (state.q || '').trim();
    if (!q || state.sel) { hideSearchList(); return; }
    var list = state.shown || [];
    if (list.length >= 2 && list.length <= 30) { showSearchList(list); return; }
    if (list.length === 1 && composing) { showSearchList(list); return; }
    hideSearchList();
  }
  function selectResult(p) {
    if (!p) return;
    state.searchAutoDone = true;
    state.pendingAuto = false;
    hideSearchList();
    blurSearch();
    openPlace(p, { zoom: 16 });
  }
  function evaluateSearch(opts) {
    opts = opts || {};
    var q = (state.q || '').trim();
    if (!q) { hideSearchList(); return; }
    var list = state.shown || [];
    if (list.length === 1 && !composing) {
      if (!state.searchAutoDone) { selectResult(list[0]); return; }
      hideSearchList();
      return;
    }
    if (list.length >= 1 && list.length <= 30) {
      showSearchList(list);
      if (opts.blur) blurSearch();
      return;
    }
    hideSearchList();
    if (opts.blur) blurSearch();
    if (list.length === 0) {
      var rc = regionCache[state.rid];
      if (rc && (!rc.extraLoaded || !rc.marketLoaded)) state.pendingAuto = true;
    }
  }
  function applySearch(opts) {
    opts = opts || {};
    clearTimeout(searchTimer);
    var raw = searchEl.value || '';
    var q = raw.trim();
    var prevQ = (state.q || '').trim();
    var changed = q !== prevQ;
    state.q = raw;
    if (changed || opts.force) {
      state.searchAutoDone = false;
      state.pendingAuto = false;
    }
    var matches = q ? filterItems() : [];
    var willAuto = !!q && !composing && matches.length === 1;
    if (changed && state.sel) closePlace();
    var refit = (!q && prevQ && changed) ? true : (!!q && !willAuto);
    renderAll({ refit: refit });
    evaluateSearch(opts);
  }
  function scheduleSearch(delay) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { applySearch({ blur: false }); }, delay == null ? 170 : delay);
  }
  function refreshAfterData() {
    var q = (state.q || '').trim();
    if (!q) return;
    var list = state.shown || [];
    if (state.pendingAuto && list.length) {
      state.pendingAuto = false;
      if (list.length === 1 && !composing && !state.sel && !state.searchAutoDone) {
        selectResult(list[0]);
        return;
      }
    }
    syncResultList();
  }

  /* ---------------- 이벤트 ---------------- */
  function renderChips() {
    var html = '';
    for (var i = 0; i < CATS.length; i++) {
      var c = CATS[i];
      var on = c.id === state.cat;
      html += '<button type="button" class="mp-chip' + (on ? ' is-active' : '') + '" data-cat="' + c.id + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(c.label) + '">' +
        (c.emoji ? '<span class="mp-chip-ic" aria-hidden="true">' + c.emoji + '</span>' : '') +
        '<span class="mp-chip-tx">' + esc(c.chip) + '</span></button>';
    }
    chipsEl.innerHTML = html;
  }
  function setActiveChip() {
    var btns = chipsEl.querySelectorAll('.mp-chip');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-cat') === state.cat;
      btns[i].classList.toggle('is-active', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function renderRegionSelect() {
    var html = '';
    for (var i = 0; i < REGIONS.length; i++) {
      html += '<option value="' + esc(REGIONS[i].id) + '">' + esc(REGIONS[i].name) + '</option>';
    }
    regionSel.innerHTML = html;
  }

  function bindEvents() {
    chipsEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.mp-chip') : null;
      if (!btn) return;
      var cid = btn.getAttribute('data-cat');
      if (!cid || cid === state.cat) return;
      state.cat = cid;
      setActiveChip();
      renderAll({ refit: false });
    });

    regionSel.addEventListener('change', function () {
      state.q = '';
      searchEl.value = '';
      state.searchAutoDone = false;
      state.pendingAuto = false;
      state.locateAfterLoad = null;
      hideSearchList();
      closePlace();
      selectRegion(regionSel.value);
    });

    searchEl.addEventListener('compositionstart', function () { composing = true; });
    searchEl.addEventListener('compositionend', function () {
      composing = false;
      if (state.searchAutoDone && state.sel) blurSearch();
      scheduleSearch(40);
    });
    searchEl.addEventListener('input', function (e) {
      if (e && e.isComposing) composing = true;
      scheduleSearch(170);
    });
    searchEl.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      composing = false;
      applySearch({ force: true, blur: true });
    });
    if (searchBtn) {
      searchBtn.addEventListener('click', function () {
        composing = false;
        applySearch({ force: true, blur: true });
      });
    }
    searchEl.addEventListener('search', function () {
      /* type=search ✕ 클리어 */
      if (!searchEl.value) scheduleSearch(0);
    });
    if (searchListEl) {
      searchListEl.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.mp-res-item') : null;
        if (!btn) return;
        var idx = +btn.getAttribute('data-i');
        if (state.results[idx]) selectResult(state.results[idx]);
      });
    }
    document.addEventListener('pointerdown', function (e) {
      if (!searchListEl || searchListEl.hidden) return;
      if (e.target && e.target.closest && e.target.closest('.mp-rowwrap')) return;
      hideSearchList();
    });

    placeClose.addEventListener('click', closePlace);
    addrCopyBtn.addEventListener('click', function () {
      if (!state.sel) return;
      copyText(state.sel.a, '주소를 복사했어요');
    });
    addBtn.addEventListener('click', function () {
      if (!state.sel) return;
      if (inCourse(state.sel.key)) removeFromCourse(state.sel.key);
      else addToCourse(state.sel);
    });

    courseBtn.addEventListener('click', function () {
      if (!courseSheet.hidden) closeCourseSheet();
      else openCourseSheet();
    });
    courseClose.addEventListener('click', closeCourseSheet);

    courseList.addEventListener('click', function (e) {
      var t = e.target;
      var go = t.closest ? t.closest('.mp-cs-name') : null;
      if (go) {
        var gi = +go.getAttribute('data-go');
        if (course[gi]) {
          openPlace(fullOfCourse(course[gi]));
        }
        return;
      }
      var actBtn = t.closest ? t.closest('button[data-act]') : null;
      if (!actBtn) return;
      var idx = +actBtn.getAttribute('data-i');
      var act = actBtn.getAttribute('data-act');
      if (act === 'up') moveCourse(idx, -1);
      else if (act === 'down') moveCourse(idx, 1);
      else if (act === 'del' && course[idx]) removeFromCourse(course[idx].key);
      else if (act === 'timeclr' && course[idx]) setCourseTime(idx, '');
      else if (act === 'timepick' && course[idx]) openTimePicker(idx);
    });
    if (timeSheet) {
      timeSheet.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('.mp-tp-btn') : null;
        if (!b) return;
        var kind = b.getAttribute('data-tp');
        var v = +b.getAttribute('data-v');
        if (kind === 'h') timePick.h = v;
        else if (kind === 'm') timePick.m = v;
        renderTimePicker();
      });
      timeClose.addEventListener('click', closeTimePicker);
      if (timeBack) timeBack.addEventListener('click', closeTimePicker);
      timeApplyBtn.addEventListener('click', applyTimePicker);
      timeClearBtn.addEventListener('click', clearTimePicker);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !timeSheet.hidden) closeTimePicker();
      });
    }

    courseClearBtn.addEventListener('click', function () {
      if (!course.length) return;
      if (!state.clearArmed) { clearArmed(true); return; }
      clearArmed(false);
      clearCourse();
    });

    copyTextBtn.addEventListener('click', function () {
      if (!course.length) { toast('담은 곳이 없어요'); return; }
      copyText(courseText(), '코스 텍스트를 복사했어요');
    });
    copyUrlBtn.addEventListener('click', function () {
      if (!course.length) { toast('담은 곳이 없어요'); return; }
      var url = shareUrl();
      try {
        var sc = shortCourseCode();
        history.replaceState(null, '', location.pathname + (sc ? ('?c=' + sc) : ('?id=' + encodeURIComponent(state.rid) + '&course=' + courseCode())));
      } catch (e) {}
      copyText(url, '코스 링크를 복사했어요');
    });

    /* 🎒 준비물 · 💰 경비 */
    if (tripBtn && tripSheet) {
      tripBtn.addEventListener('click', function () {
        if (!tripSheet.hidden) closeTripSheet();
        else openTripSheet();
      });
      tripClose.addEventListener('click', closeTripSheet);
      tripTabCheck.addEventListener('click', function () { setTripTab('check'); });
      tripTabBud.addEventListener('click', function () { setTripTab('budget'); });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !tripSheet.hidden) closeTripSheet();
      });
      tripTplEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-tpl]') : null;
        if (!b) return;
        addTripTemplate(b.getAttribute('data-tpl'));
      });
      chkAddBtn.addEventListener('click', function () { addTripCheck(chkInput.value); });
      chkInput.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        addTripCheck(chkInput.value);
      });
      chkListEl.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
        if (!btn) return;
        var li = btn.closest('.mp-chk-item');
        if (!li) return;
        var id = li.getAttribute('data-id');
        var act = btn.getAttribute('data-act');
        if (act === 'toggle') toggleTripCheck(id);
        else if (act === 'delete') deleteTripCheck(id);
      });
      chkResetBtn.addEventListener('click', resetTripChecks);

      budAmtEl.addEventListener('input', function () {
        var v = String(budAmtEl.value || '').replace(/[^\d]/g, '').slice(0, 9);
        if (v !== budAmtEl.value) budAmtEl.value = v;
      });
      budNameEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); budAmtEl.focus(); }
      });
      budAmtEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addTripBudget(); }
      });
      budAddBtn.addEventListener('click', addTripBudget);
      budListEl.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button[data-act="delete"]') : null;
        if (!btn) return;
        var li = btn.closest('.mp-bud-item');
        if (li) deleteTripBudget(li.getAttribute('data-id'));
      });
      peopleMinusBtn.addEventListener('click', function () { stepTripPeople(-1); });
      peoplePlusBtn.addEventListener('click', function () { stepTripPeople(1); });
      tripCopyBtn.addEventListener('click', function () {
        var txt = tripText();
        if (!txt) { toast('복사할 내용이 없어요'); return; }
        copyText(txt, '코스+준비물+경비 텍스트를 복사했어요');
      });
    }

    locateBtn.addEventListener('click', locateMe);
  }

  /* GPS 좌표에서 가장 가까운 시·도 (17개 시·도 대표 좌표 = CENTERS) */
  function nearestRegionId(lat, lng) {
    var best = '', bestD = Infinity;
    for (var i = 0; i < REGIONS.length; i++) {
      var id = REGIONS[i].id;
      var c = CENTERS[id];
      if (!c) continue;
      var d = haversine({ lat: lat, lng: lng }, { lat: c[0], lng: c[1] });
      if (d < bestD) { bestD = d; best = id; }
    }
    return best;
  }

  function locateMe() {
    if (!navigator.geolocation) { toast('이 브라우저에서는 내 위치를 쓸 수 없어요'); return; }
    var prev = locateBtn.textContent;
    locateBtn.textContent = '📍 찾는 중…';
    locateBtn.classList.add('is-busy');
    function reset() {
      locateBtn.textContent = prev;
      locateBtn.classList.remove('is-busy');
    }
    navigator.geolocation.getCurrentPosition(function (pos) {
      reset();
      var lat = pos.coords.latitude, lng = pos.coords.longitude;
      var ll = [lat, lng];
      if (!meMarker) {
        meMarker = L.marker(ll, {
          icon: L.divIcon({ className: 'mp-dot-wrap', html: '<span class="mp-me"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
          interactive: false,
          zIndexOffset: 900
        });
      } else {
        meMarker.setLatLng(ll);
      }
      if (!map.hasLayer(meMarker)) meMarker.addTo(map);
      closePlace();

      var nearId = nearestRegionId(lat, lng);
      if (nearId) {
        lsSet(HOME_REGION_KEY, nearId);
        try {
          window.dispatchEvent(new CustomEvent('yookaon:geo-region-change', {
            detail: { regionId: nearId, lat: lat, lng: lng }
          }));
        } catch (e2) { /* noop */ }
      }
      if (nearId && REGION_BY_ID[nearId] && nearId !== state.rid) {
        searchEl.value = '';
        state.q = '';
        state.searchAutoDone = false;
        state.pendingAuto = false;
        hideSearchList();
        state.locateAfterLoad = { lat: lat, lng: lng };
        selectRegion(nearId);
        toast(regionName(nearId) + ' 지역으로 전환했어요');
        return;
      }
      map.setView(ll, 14, { animate: true });
      toast('내 위치로 이동했어요');
    }, function (err) {
      reset();
      if (err && err.code === 1) toast('위치 권한이 꺼져 있어요. 브라우저 설정에서 허용해 주세요');
      else toast('내 위치를 확인하지 못했어요');
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  }

  /* ---------------- ?c= 초단축 공유 코스 복원 ---------------- */
  function shortPlace(it, i, total) {
    var nm = total > 1 ? '코스 장소 ' + (i + 1) : '코스 장소';
    var o = {
      key: placeKey(it.r, it.c, it.lat, it.lng, nm),
      r: it.r, rn: regionName(it.r), c: it.c, n: nm,
      a: '', d: '', lat: it.lat, lng: it.lng
    };
    var tt = normTime(it.time);
    if (tt) o.time = tt;
    return o;
  }
  function nearestCoursePlace(rid, cat, lat, lng) {
    var rc = regionCache[rid];
    if (!rc) return null;
    var pool = [].concat(rc.baseItems || [], rc.extraItems || [], rc.marketItems || []);
    var best = null, bestKm = Infinity;
    var q = { lat: lat, lng: lng };
    for (var i = 0; i < pool.length; i++) {
      var p = pool[i];
      if (p.c !== cat) continue;
      var km = haversine(q, p);
      if (km < bestKm) { bestKm = km; best = p; }
    }
    if (best && bestKm * 1000 <= SHORT_MATCH_M) return best;
    return null;
  }
  function resolveShortCourse(shortList, msg) {
    var need = {};
    for (var i = 0; i < shortList.length; i++) {
      var it = shortList[i];
      var n = need[it.r] || (need[it.r] = { extra: false, market: false });
      if (it.c === 'tour' || it.c === 'pet') n.extra = true;
      if (it.c === 'market') n.market = true;
    }
    var rids = Object.keys(need);
    var pending = rids.length;
    function finishShort() {
      var out = [];
      for (var j = 0; j < shortList.length; j++) {
        var item = shortList[j];
        var hit = nearestCoursePlace(item.r, item.c, item.lat, item.lng);
        var tt = normTime(item.time);
        if (hit) {
          var cp = compactOf(hit);
          if (tt) cp.time = tt;
          out.push(cp);
        } else {
          out.push(shortPlace(item, j, shortList.length));
        }
      }
      course = out;
      saveCourse();
      afterCourseChange();
      if (msg) toast(msg);
    }
    for (var k = 0; k < rids.length; k++) {
      (function (rid) {
        loadRegionForMatch(rid, need[rid].extra, need[rid].market, function () {
          if (--pending <= 0) finishShort();
        });
      })(rids[k]);
    }
    if (!rids.length) finishShort();
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    renderRegionSelect();

    var urlId = getParam('id');
    var short = parseShortCourse(getParam('c'));
    var shared = short ? null : parseCourseParam(getParam('course'));

    var rid = (urlId && REGION_BY_ID[urlId]) ? urlId : (loadLastRegion() || DEFAULT_RID);
    var sharedMsg = '';

    if (short && short.length) {
      course = short.map(function (it, i) { return shortPlace(it, i, short.length); });
      sharedMsg = '공유된 코스 ' + short.length + '곳을 불러왔어요';
      if (!urlId && REGION_BY_ID[short[0].r]) rid = short[0].r;
    } else if (shared && shared.length) {
      course = shared;
      saveCourse();
      sharedMsg = '공유된 코스 ' + shared.length + '곳을 불러왔어요';
      if (!urlId && REGION_BY_ID[shared[0].r]) rid = shared[0].r;
    } else {
      course = loadCourse();
    }

    renderChips();
    updateCourseBtn();
    tripStore = tripLoadStore();
    var okMap = initMap();
    regionSel.value = rid;
    bindEvents();

    if (okMap) {
      selectRegion(rid, { initial: true });
    } else {
      hideLoading();
      regionSel.disabled = true;
      searchEl.disabled = true;
    }

    if (short && short.length) resolveShortCourse(short, sharedMsg);
    else if (sharedMsg) setTimeout(function () { toast(sharedMsg); }, 800);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
