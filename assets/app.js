/* ==========================================================================
   육아온 — 전국 육아 생활정보 (실제 공공데이터 + 공식 홈페이지 확인판 v0.4, 2026-12-20)
   공통 스크립트:
   - 지역별 데이터(assets/data/<region_id>.js) 동적 로딩
   - 지역 상세 페이지: 탭·시·군·구 필터·검색·가격 2단(무료·유료)·현재 운영 상태·입장료 비교표
   - 카드 한 줄 공간 설명 + 지도/사진/리뷰 검색 버튼 + 이미지 필드 지원
   - 상단 통계 칩 클릭 → 해당 탭 이동
   - 허브: 시·도 + 시·군·구 검색 바로가기
   - 📍 장소 추가 요청 모달 (GitHub 이슈 링크 / 복사 / Pickle prompt:)
   ========================================================================== */
(function () {
  'use strict';

  var SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
  if (!SCRIPT_SRC) {
    var sc = document.querySelector('script[src*="app.js"]');
    SCRIPT_SRC = sc ? sc.src : '';
  }
  var DATA_BASE = SCRIPT_SRC ? SCRIPT_SRC.replace(/app\.js(\?.*)?$/, 'data/') : 'assets/data/';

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
     textarea + execCommand('copy') 를 시도하고, 안 되면 카드 안에 보여 주는
     선택 가능한 주소 글(길게 눌러 복사)을 쓰게 한다. */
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

  /* ---------- 링크 자리 클릭 안내 ---------- */
  function initPlaceholderLinks() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('[data-placeholder-link]') : null;
      if (!link) return;
      event.preventDefault();
      showToast(link.getAttribute('data-placeholder-link') || '링크 연결 자리입니다.');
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

  /*
    지금 시각(now) 기준 운영 상태를 계산합니다.
    반환: { state: 'open'|'closing'|'open24'|'closed'|'unknown', isOpen, label, cls, detail }
    · schedule 이 없고 hoursUnknown 인 항목(심평원 병원·약국)은 운영시간을 지어내지 않고
      '운영시간 확인 필요 (낮 진료/영업)' 로 표시합니다.
  */
  function getOpenStatus(item, now) {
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
    now = now || new Date();
    var cur = now.getHours() * 60 + now.getMinutes();

    if (sch.is24h) {
      return { state: 'open24', isOpen: true, label: '🟢 24시간 운영', cls: 'status-open', detail: '' };
    }

    var today = scheduleIntervalForDay(sch, now.getDay());
    var prev = scheduleIntervalForDay(sch, (now.getDay() + 6) % 7);
    var active = null;
    if (today && cur >= today[0] && cur < today[1]) active = today;
    else if (prev && prev[1] > 1440 && cur < prev[1] - 1440) active = [0, prev[1] - 1440];
    if (active) {
      var remain = active[1] - cur;
      var closeTxt = active[1] > 1440 ? '내일 ' + minutesToHHMM(active[1]) : '오늘 ' + minutesToHHMM(active[1]);
      if (remain <= 30) {
        return {
          state: 'closing', isOpen: true, label: '🟡 곧 마감 (' + remain + '분 전)',
          cls: 'status-closing', detail: closeTxt + ' 마감'
        };
      }
      return {
        state: 'open', isOpen: true, label: '🟢 지금 운영 중',
        cls: 'status-open', detail: closeTxt + '까지'
      };
    }

    var detail = '';
    if (today && cur < today[0]) {
      detail = '오늘 ' + minutesToHHMM(today[0]) + ' 오픈';
    } else {
      for (var step = 1; step <= 7; step++) {
        var idx = (now.getDay() + step) % 7;
        var next = scheduleIntervalForDay(sch, idx);
        if (next) {
          detail = (step === 1 ? '내일 ' : step + '일 후 ') + minutesToHHMM(next[0]) + ' 오픈';
          break;
        }
      }
    }
    return { state: 'closed', isOpen: false, label: '⚪ 운영 종료', cls: 'status-closed', detail: detail };
  }

  function statusNow(d) {
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function hoursGridHtml(sch) {
    if (sch.is24h) {
      return '<div class="hours-grid is-24h">' +
        '<div><dt>평일</dt><dd>24시간</dd></div>' +
        '<div><dt>토요일</dt><dd>24시간</dd></div>' +
        '<div><dt>일요일</dt><dd>24시간</dd></div>' +
        '<div><dt>공휴일</dt><dd>24시간</dd></div>' +
        '</div>';
    }
    return '<div class="hours-grid">' +
      '<div><dt>평일</dt><dd>' + esc(fmtRange(sch.weekday)) + '</dd></div>' +
      '<div><dt>토요일</dt><dd>' + esc(fmtRange(sch.sat)) + '</dd></div>' +
      '<div><dt>일요일</dt><dd>' + esc(fmtRange(sch.sun)) + '</dd></div>' +
      '<div><dt>공휴일</dt><dd>' + esc(fmtRange(sch.holiday)) + '</dd></div>' +
      '</div>';
  }

  function hoursBoxHtml(item, now) {
    var st = getOpenStatus(item, now || new Date());
    if (!st) return '';
    return '<div class="hours-box" role="group" aria-label="운영 시간 및 현재 운영 상태">' +
      '<div class="hours-head">' +
        '<span class="open-status ' + esc(st.cls) + '">' + esc(st.label) + '</span>' +
        (st.detail ? '<span class="hours-detail">' + esc(st.detail) + '</span>' : '') +
      '</div>' +
      (item.schedule ? hoursGridHtml(item.schedule) : '') +
      '<p class="hours-note">' + esc(sval(item.statusNote) || '운영시간은 방문 전 공식 안내를 확인하세요.') + '</p>' +
      '</div>';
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

  /* ---------- 지도·사진·리뷰 검색 링크 ---------- */
  var CURRENT_META = null;
  var PLAYGROUND_KINDS = { '공공 놀이터': true, '일반 놀이터': true };
  function isPlaygroundKind(item) {
    return !!(item && PLAYGROUND_KINDS[item.kind]);
  }
  /* 주소에서 [*미고시]·(미고시)·(명지동, 아파트명) 같은 괄호 주석을 안쪽부터
     반복해서 지우고, 남은 쉼표·공백을 정리한다. */
  function cleanAddressForMap(address) {
    var s = String(address == null ? '' : address);
    var inner = /[\[\(\uFF08\u3010][^\[\]\(\)\uFF08\uFF09\u3010\u3011]*[\]\)\uFF09\u3011]/g;
    var prev;
    do { prev = s; s = s.replace(inner, ' '); } while (s !== prev);
    s = s.replace(/[\[\]\(\)\uFF08\uFF09\u3010\u3011]/g, ' ');
    s = s.replace(/\s+/g, ' ');
    s = s.replace(/\s*,\s*,+/g, ', ');
    s = s.replace(/\s+,/g, ',');
    s = s.replace(/^[\s,]+|[\s,]+$/g, '');
    return s.trim();
  }
  function mapQueryText(item, districtHint) {
    var area = CURRENT_META ? CURRENT_META.fullName : '';
    var dist = item.district || districtHint || '';
    /* 공공·일반 놀이터는 네이버/카카오 지도에 장소명이 등록되지 않은 곳이 많아
       시설명 대신 등록된 주소로 검색한다. 주소가 비어 있을 때만 시설명으로 찾는다. */
    if (isPlaygroundKind(item)) {
      var addr = cleanAddressForMap(item.address);
      if (addr) return addr;
    }
    /* 지도에 장소로 등록되는 키즈카페·체험형 놀이공간·병원·약국·맛집·카페·요금표
       항목은 시설명+시·군·구+시·도로 검색해 장소 카드·사진·리뷰가 뜨게 둔다. */
    return [item.name || '', dist, area].filter(Boolean).join(' ');
  }
  function naverMapUrl(item, districtHint) {
    /* 모바일 네이버 지도 검색 (m.map.naver.com/search2/search.naver?query=… → m.map.naver.com/search?query=…) */
    return 'https://m.map.naver.com/search2/search.naver?query=' + encodeURIComponent(mapQueryText(item, districtHint));
  }
  function kakaoMapUrl(item, districtHint) {
    /* 카카오맵 공식 검색 링크 (map.kakao.com/link/search/<검색어>) */
    return 'https://map.kakao.com/link/search/' + encodeURIComponent(mapQueryText(item, districtHint));
  }
  function mapActionsHtml(item) {
    var n = esc(naverMapUrl(item));
    var k = esc(kakaoMapUrl(item));
    /* 피클 미니앱에서는 외부로 나가는 평범한 <a href="https://…"> 링크만 동작하므로
       target(새 창)이나 rel, JS preventDefault 없이 같은 창을 쓰는 링크로 둔다.
       혹시 미니앱 WebView가 스크립트로 만든 링크를 열지 못하는 경우를 대비해
       주소를 복사할 수 있는 버튼도 함께 둔다. */
    return '<div class="card-actions">' +
      '<a class="btn btn-outline btn-map" href="' + n + '">🗺️ 네이버 지도(사진·리뷰)</a>' +
      '<a class="btn btn-outline btn-map-kakao" href="' + k + '">카카오맵</a>' +
      '</div>' +
      '<div class="map-copy-wrap">' +
      '<div class="map-copy-row">' +
      '<button type="button" class="map-copy-btn" data-copy-naver="' + n + '" data-copy-kakao="' + k + '" aria-expanded="false">📋 지도 링크 복사</button>' +
      '</div>' +
      '<div class="map-copy-box" hidden>' +
      '<p class="map-copy-line"><span class="map-copy-label">네이버 지도</span> <span class="map-copy-url" data-copy-show="naver"></span></p>' +
      '<p class="map-copy-line"><span class="map-copy-label">카카오맵</span> <span class="map-copy-url" data-copy-show="kakao"></span></p>' +
      '<small>주소를 길게 눌러 복사한 뒤 브라우저 주소창에 붙여넣어 주세요.</small>' +
      '</div>' +
      '</div>';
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
  var REGION_TABS = [
    { id: 'play-all', kind: 'play' },
    { id: 'free', kind: 'play', tier: 'free' },
    { id: 'paid', kind: 'play', tier: 'paid' },
    { id: 'food', kind: 'food' },
    { id: 'medical', kind: 'medical' },
    { id: 'prices', kind: 'prices' }
  ];
  var TAB_MAP = {};
  var TAB_ORDER = [];
  REGION_TABS.forEach(function (t) { TAB_MAP[t.id] = t; TAB_ORDER.push(t.id); });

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
    s.src = (window.YookaonData && window.YookaonData.dataBase) ? (window.YookaonData.dataBase + regionId + '.js?v=20261221c') : (DATA_BASE + regionId + '.js?v=20261221c');
    s.async = true;
    s.onload = function () { finish(!!(window.YookaonData && window.YookaonData.hasRegion(regionId))); };
    s.onerror = function () { finish(false); };
    (document.head || document.documentElement).appendChild(s);
  }

  function createRegionController(root) {
    root = root || document;

    var tabsEl = $('#tabbar', root);
    var tabBtns = tabsEl ? $$('.tab', tabsEl) : [];
    var panel = $('#panel', root);
    var resultArea = $('#resultArea', root);
    var searchInput = $('#itemSearch', root);
    var chipsEl = $('#filterChips', root);
    var districtEl = $('#districtChips', root);
    var statEl = $('#statChips', root);
    var countEl = $('#resultCount', root);
    var toolbar = $('#toolbar', root);
    var hashEnabled = document.body.getAttribute('data-page') === 'region';

    var data = null;
    var meta = null;
    var state = { tab: 'play-all', tier: 'all', kind: 'all', medical: 'all', price: 'all', foodKind: 'all', foodBlog: 'all', district: 'all', query: '' };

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
      return normalize([
        item.name, item.type, item.district, item.address, item.hours,
        item.price, item.priceNote, item.target, item.category, item.desc,
        (item.tags || []).join(' '), (item.features || []).join(' '), sval(item.note), sval(item.source), item.phone
      ].join(' '));
    }

    function priceHay(item, groupLabel) {
      return normalize([item.name, item.district, item.target, item.feature, item.hours, sval(item.source), groupLabel].join(' '));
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

    function districtMatch(item) {
      return state.district === 'all' || (item.district || '') === state.district;
    }

    /* ----- 헤더 정보 채우기 ----- */
    function fillHeader() {
      if (!meta || !data) return;
      CURRENT_META = meta;
      setText('#regionEyebrow', meta.group + ' · ' + meta.fullName);
      setText('#regionTitle', meta.name + ' 육아 생활정보');
      setText('#regionDesc', meta.name + '에서 아이와 나들이 나서기 전에 확인해 보세요. 놀이터·키즈카페를 무료·유료로 나눴고, 실제 입장료·이용요금은 카드와 입장료·이용요금 비교 탭에서 확인할 수 있어요. 아이랑 가기 좋은 맛집·카페(블로그 리뷰 1,000건 이상, 블로그 리뷰와 방문자 리뷰 분리 표시), 소아청소년과·야간/주말 병원·약국, 입장료·이용요금 비교도 함께 담았어요. 시·군·구를 골라 더 좁혀 볼 수 있고, 모든 항목은 출처·기준일을 표시했어요.');
      setText('#breadcrumbCurrent', meta.name);
      setText('#rewardsTitle', meta.name + ' 나들이 준비물 · 알뜰쇼핑');
      setText('#rewardsDesc', meta.name + ' 나들이 전에 챙기면 좋은 준비물을 알뜰쇼핑 카드로 모았어요. 카드의 href에 제휴 링크를 넣으면 바로 연결돼요.');

      var tabbar = $('#tabbar', root);
      if (tabbar) tabbar.setAttribute('aria-label', meta.name + ' 육아 정보 카테고리');
      var content = $('#regionContent', root);
      if (content) content.setAttribute('aria-label', meta.name + ' 상세 정보');
      var stats = $('#statChips', root);
      if (stats) stats.setAttribute('aria-label', meta.name + ' 페이지 구성 (누르면 해당 탭으로 이동)');

      var c = data.counts || {};
      var statMap = {
        'stat-play': c.play, 'stat-free': c.free, 'stat-paid': c.paid,
        'stat-food': c.food, 'stat-medical': c.medical, 'stat-prices': c.prices
      };
      Object.keys(statMap).forEach(function (id) {
        var el = $('#' + id, root);
        if (el) el.textContent = statMap[id] == null ? '' : statMap[id];
      });

      if (tabsEl) {
        $$('[data-count]', tabsEl).forEach(function (el) {
          var key = el.getAttribute('data-count');
          var n = key === 'play-all' ? c.play : c[key];
          if (n != null) el.textContent = n;
          else el.textContent = '';
        });
      }

      if (hashEnabled) {
        document.title = meta.name + ' 육아 생활정보 — 놀이터·키즈카페·아이랑 맛집·카페·소아과·약국 | 육아온';
      }
    }

    /* ----- 시·군·구 필터 칩 -----
       선택한 시·군·구 칩은 '전체' 바로 옆에 고정해서, 가로 스크롤이 왼쪽으로
       초기화되어도 방금 누른 지역이 항상 보이게 한다. */
    function renderDistrictChips() {
      if (!districtEl) return;
      if (!data) { districtEl.innerHTML = ''; return; }
      var districts = data.districts || [];
      if (!districts.length) { districtEl.innerHTML = ''; return; }
      var activeDistrict = state.district && state.district !== 'all' ? state.district : '';
      var html = '<span class="chip-group-label">지역</span>' +
        '<div class="district-pinned">' +
        '<button type="button" class="chip district-chip' + (!activeDistrict ? ' is-active' : '') +
        '" data-district="all" aria-pressed="' + (!activeDistrict ? 'true' : 'false') + '">전체</button>';
      if (activeDistrict) {
        html += '<button type="button" class="chip district-chip is-active" data-district="' + esc(activeDistrict) +
          '" aria-pressed="true" aria-label="선택한 지역 ' + esc(activeDistrict) + '">' +
          '<span class="chip-check" aria-hidden="true">✓</span>' + esc(activeDistrict) + '</button>';
      }
      html += '</div>' +
        '<div class="district-scroll" aria-label="그 밖의 시·군·구 지역">';
      districts.forEach(function (d) {
        if (activeDistrict && d === activeDistrict) return;
        html += '<button type="button" class="chip district-chip" data-district="' + esc(d) +
          '" aria-pressed="false">' + esc(d) + '</button>';
      });
      html += '</div>';
      districtEl.innerHTML = html;
      var scroller = districtEl.querySelector('.district-scroll');
      if (scroller) scroller.scrollLeft = 0;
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
      if (!TAB_MAP[tabId]) tabId = 'play-all';
      state.tab = tabId;
      state.tier = 'all';
      state.kind = opts.kind || 'all';
      state.medical = 'all';
      state.price = 'all';
      state.foodKind = 'all';
      state.foodBlog = 'all';
      state.query = '';
      if (searchInput) searchInput.value = '';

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
      if (data) {
        if (tabDef.kind === 'play') { ph = data.tabs.play.placeholder; label = '놀이터·키즈카페'; }
        else if (tabDef.kind === 'food') { ph = (data.tabs.food && data.tabs.food.placeholder) || '맛집·카페 검색 (예: 카페, 브런치, 아기의자, 주차)'; label = '아이랑 맛집·카페'; }
        else if (tabDef.kind === 'medical') { ph = data.tabs.medical.placeholder; label = '소아과·병원·약국'; }
        else { ph = data.tabs.prices.placeholder; label = '입장료·이용요금 비교'; }
      }
      if (searchInput) {
        searchInput.placeholder = ph || '시설명·지역·키워드로 검색';
        searchInput.setAttribute('aria-label', (label || '') + ' 검색');
      }

      renderChips();
      renderResults();

      if (!opts.silent && hashEnabled && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#' + tabId);
      }
    }

    /* ----- 필터 칩 ----- */
    function chipGroupHtml(groupLabel, filters, groupKey, current) {
      return '<div class="chip-group">' +
        '<span class="chip-group-label">' + esc(groupLabel) + '</span>' +
        '<div class="chip-row" role="group" aria-label="' + esc(groupLabel) + ' 필터">' +
        filters.map(function (f) {
          var active = f.id === current;
          return '<button type="button" class="chip' + (active ? ' is-active' : '') +
            '" data-filter-group="' + esc(groupKey) + '" data-filter="' + esc(f.id) +
            '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(f.label) + '</button>';
        }).join('') +
        '</div></div>';
    }

    function renderChips() {
      if (!chipsEl || !data) return;
      var tabDef = TAB_MAP[state.tab];
      var html = '';

      if (tabDef.kind === 'play') {
        if (!tabDef.tier) {
          var tierFilters = [{ id: 'all', label: '전체' }].concat(TIER_LIST.map(function (t) {
            return { id: t.id, label: t.label };
          }));
          html += chipGroupHtml('가격', tierFilters, 'tier', state.tier);
        }
        var kindFilters = [{ id: 'all', label: '전체' }].concat(KIND_LIST.map(function (k) {
          return { id: k, label: k };
        }));
        html += chipGroupHtml('종류', kindFilters, 'kind', state.kind);
      } else if (tabDef.kind === 'food') {
        var foodTab = data.tabs.food || {};
        var foodItems = foodTab.items || [];
        var blog3000 = foodItems.filter(function (it) { return districtMatch(it) && (it.blogReviews || 0) >= 3000; }).length;
        var blog1000 = foodItems.filter(function (it) { return districtMatch(it) && (it.blogReviews || 0) >= 1000; }).length;
        var foodKindFilters = (foodTab.filters && foodTab.filters.kind) || [
          { id: 'all', label: '전체' }, { id: 'restaurant', label: '🍽️ 맛집' }, { id: 'cafe', label: '☕ 카페' }
        ];
        var foodBlogFilters = ((foodTab.filters && foodTab.filters.blog) || [
          { id: 'all', label: '전체' }, { id: '3000', label: '블로그 리뷰 3,000+' }, { id: '1000', label: '블로그 리뷰 1,000+' }
        ]).map(function (f) {
          if (f.id === '3000') return { id: f.id, label: f.label + ' ' + blog3000 };
          if (f.id === '1000') return { id: f.id, label: f.label + ' ' + blog1000 };
          return f;
        });
        html += chipGroupHtml('종류', foodKindFilters, 'foodKind', state.foodKind);
        html += chipGroupHtml('블로그', foodBlogFilters, 'foodBlog', state.foodBlog);
      } else if (tabDef.kind === 'medical') {
        var now = new Date();
        var openCount = (data.tabs.medical.items || []).filter(function (it) {
          if (!districtMatch(it)) return false;
          var st = getOpenStatus(it, now);
          return !!(st && st.isOpen);
        }).length;
        var medFilters = (data.tabs.medical.filters || []).map(function (f) {
          if (f.id === 'open') return { id: f.id, label: f.label + ' ' + openCount };
          return f;
        });
        html += chipGroupHtml('조건', medFilters, 'medical', state.medical);
      } else {
        html += chipGroupHtml('구분', data.tabs.prices.filters || [{ id: 'all', label: '전체' }], 'price', state.price);
      }

      chipsEl.innerHTML = '<div class="chip-groups">' + html + '</div>';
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

    function itemCardHtml(item, opts) {
      opts = opts || {};
      var isPlay = !!item.tier;
      var metaText = esc(item.district) + ' · ' + esc(isPlay ? (item.kind || item.type) : item.type);

      var badges = '';
      if (isPlay) badges += tierBadgeHtml(item.tier);
      if (item.real) {
        badges += item.private
          ? '<span class="data-badge is-real">공식 홈페이지 확인</span>'
          : '<span class="data-badge is-real">실제 공공데이터</span>';
      } else {
        badges += '<span class="data-badge">시안 예시 데이터</span>';
      }

      var statusHtml = '';
      if (opts.showStatus && (item.schedule || item.hoursUnknown)) statusHtml = hoursBoxHtml(item, opts.now);

      var facts = [
        item.address ? ['위치', item.address] : null,
        item.hours ? ['운영', item.hours] : null,
        item.target ? ['대상', item.target] : null,
        item.phone ? ['문의', item.phone] : null,
        item.source != null && item.source !== '' ? ['출처', sval(item.source)] : null
      ].filter(Boolean);

      var factsHtml = facts.map(function (pair) {
        return '<div class="info-row"><dt>' + esc(pair[0]) + '</dt><dd>' + esc(pair[1]) + '</dd></div>';
      }).join('');

      var features = (item.features || []).map(function (f) {
        return '<li>' + esc(f) + '</li>';
      }).join('');

      var tags = (item.tags || []).map(function (t) {
        return '<span class="tag">#' + esc(t) + '</span>';
      }).join('');

      var photoHtml = item.image
        ? '<img class="card-photo" src="' + esc(item.image) + '" alt="' + esc(item.name) + ' 사진" loading="lazy">'
        : '';

      return '<article class="info-card' + (isPlay ? ' is-play' : ' is-medical') + '">' +
        photoHtml +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + metaText + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
            (isPlay && item.type ? '<p class="info-sub">' + esc(item.type) + '</p>' : '') +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        '<p class="card-desc">' + esc(spaceDescription(item)) + '</p>' +
        statusHtml +
        '<p class="price-line">' + esc(item.price) +
          (item.priceNote ? '<small>' + esc(item.priceNote) + '</small>' : '') +
        '</p>' +
        '<dl class="info-list">' + factsHtml + '</dl>' +
        (features ? '<ul class="feature-list">' + features + '</ul>' : '') +
        ((item.note != null && item.note !== '') ? '<p class="card-note">' + esc(sval(item.note)) + '</p>' : '') +
        '<div class="tag-row">' + tags + '</div>' +
        mapActionsHtml(item) +
        '</article>';
    }

    /* ----- 놀이터·키즈카페 탭 (무료·유료 2단 분류) ----- */
    function tierGuideHtml() {
      return '<p class="tier-guide">🎯 아이가 놀 수 있는 곳을 <strong>무료 · 유료</strong> 2가지와 종류(공공 놀이터 · 일반 놀이터 · 실내 키즈카페 · 체험형 놀이공간)로 나눴어요. <strong>정확한 입장료·이용요금은 카드와 입장료·이용요금 비교 탭</strong>에서 확인할 수 있어요. 공공데이터와 민간 시설 공식 홈페이지에서 확인한 <strong>출처·기준일(2026-12-20 확인)</strong>을 표시했고, 요금·운영 정보는 방문 전 공식 안내를 한 번 더 확인하세요. 위 <strong>지역</strong> 칩으로 시·군·구를 좁힐 수 있어요.</p>';
    }

    function renderPlay(tabDef, q) {
      var items = (data.tabs.play.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (tabDef.tier && item.tier !== tabDef.tier) return false;
        if (!tabDef.tier && state.tier !== 'all' && item.tier !== state.tier) return false;
        if (state.kind !== 'all' && item.kind !== state.kind) return false;
        return matchHay(playHay(item), q);
      });

      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');

      if (!items.length) {
        resultArea.innerHTML = tierGuideHtml() + emptyStateHtml(data.tabs.play.emptyText);
        return;
      }

      resultArea.innerHTML = tierGuideHtml() +
        '<div class="card-grid">' +
        items.map(function (it) { return itemCardHtml(it, {}); }).join('') +
        '</div>';
    }

    /* ----- 🍽️ 아이랑 맛집·카페 탭 (블로그 리뷰 / 방문자 리뷰 분리) ----- */
    function foodCardHtml(item) {
      var isCafe = item.kind === 'cafe';
      var kindLabel = isCafe ? '☕ 카페' : '🍽️ 맛집';
      var kindClass = isCafe ? 'food-badge is-cafe' : 'food-badge is-restaurant';
      var blog = item.blogReviews;
      var visitor = item.visitorReviews;
      var blogBadge = (blog != null && blog >= 3000)
        ? '<span class="data-badge is-blog3000">블로그 리뷰 3,000+</span>'
        : ((blog != null && blog >= 1000) ? '<span class="data-badge is-blog1000">블로그 리뷰 1,000+</span>' : '');
      var badges = '<span class="' + kindClass + '">' + kindLabel + '</span>' + blogBadge;

      var facts = [
        item.address ? ['위치', item.address] : null,
        item.hours ? ['운영', item.hours] : null,
        item.phone ? ['문의', item.phone] : null,
        (item.source != null && item.source !== '') ? ['출처', sval(item.source)] : null
      ].filter(Boolean);
      var factsHtml = facts.map(function (pair) {
        return '<div class="info-row"><dt>' + esc(pair[0]) + '</dt><dd>' + esc(pair[1]) + '</dd></div>';
      }).join('');

      var amenHtml = (item.amenities || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('');
      var tags = (item.tags || []).map(function (t) { return '<span class="tag">#' + esc(t) + '</span>'; }).join('');

      var placeLink = item.placeUrl
        ? '<a class="btn btn-outline btn-map-place" href="' + esc(item.placeUrl) + '">네이버 플레이스 정보</a>'
        : '';

      return '<article class="info-card is-food">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + esc(item.district) + ' · ' + esc(item.type || '맛집·카페') + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        '<p class="card-desc">' + esc(spaceDescription(item)) + '</p>' +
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
        '<p class="review-sep-note">두 리뷰는 <strong>서로 다른 지표</strong>예요. 방문자 리뷰는 음료·서비스 제공 등으로 늘 수 있어, 이 사이트는 <strong>블로그 리뷰 1,000건 이상</strong>인 곳만 담았어요.</p>' +
        '<dl class="info-list">' + factsHtml + '</dl>' +
        (amenHtml ? '<div class="kids-amenities"><span class="kids-amenities-label">👶 아이 동반 편의</span><ul>' + amenHtml + '</ul></div>' : '') +
        (tags ? '<div class="tag-row">' + tags + '</div>' : '') +
        mapActionsHtml(item) +
        (placeLink ? '<div class="card-actions card-actions-sub">' + placeLink + '</div>' : '') +
        '</article>';
    }

    function foodGuideHtml() {
      return '<p class="tier-guide food-guide">🍽️ 아이와 함께 가기 좋은 <strong>맛집·카페</strong>만 모았어요. <strong>📝 블로그 리뷰 수</strong>와 <strong>🧾 방문자(영수증) 리뷰 수</strong>를 카드마다 따로 표시했어요. 방문자 리뷰는 음료·서비스 제공으로 늘어날 수 있어, 이 사이트는 <strong>네이버 블로그 리뷰 1,000건 이상</strong>인 곳만 담았고 <strong>블로그 리뷰 3,000+</strong> 필터로 더 좁혀 볼 수 있어요. 리뷰 수는 <strong>네이버 플레이스 공개 정보(2026-12-21 확인)</strong> 기준이며 시간이 지나면 달라질 수 있으니 방문 전 최신 정보를 다시 확인하세요.</p>';
    }

    function renderFood(tabDef, q) {
      var food = data.tabs.food || {};
      var items = (food.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        if (state.foodKind !== 'all' && item.kind !== state.foodKind) return false;
        var blog = item.blogReviews || 0;
        if (state.foodBlog === '3000' && blog < 3000) return false;
        if (state.foodBlog === '1000' && blog < 1000) return false;
        return matchHay(foodHay(item), q);
      });
      items.sort(function (a, b) { return (b.blogReviews || 0) - (a.blogReviews || 0); });

      if (countEl) countEl.textContent = '결과 ' + items.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');

      if (!items.length) {
        resultArea.innerHTML = foodGuideHtml() + emptyStateHtml(food.emptyText || '검색어나 필터를 바꿔 다시 찾아보세요. 블로그 리뷰 3,000+ 필터를 전체로 바꾸면 더 많은 곳이 보여요.');
        return;
      }

      resultArea.innerHTML = foodGuideHtml() +
        '<div class="card-grid">' +
        items.map(function (it) { return foodCardHtml(it); }).join('') +
        '</div>';
    }

    /* ----- 소아과·병원·약국 탭 ----- */
    function renderMedical(tabDef, q) {
      var now = new Date();
      var items = (data.tabs.medical.items || []).filter(function (item) {
        if (!districtMatch(item)) return false;
        var filterOk;
        if (state.medical === 'all') {
          filterOk = true;
        } else if (state.medical === 'open') {
          var st = getOpenStatus(item, now);
          filterOk = !!(st && st.isOpen);
        } else {
          filterOk = (item.tags || []).indexOf(state.medical) !== -1;
        }
        return filterOk && matchHay(medHay(item), q);
      });

      var nowText = statusNow(now);
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳 · ' + nowText + ' 기준' + (state.district !== 'all' ? ' · ' + state.district : '');

      var guide = '<p class="status-time">🕒 지금 시각 <strong>' + esc(nowText) +
        '</strong> 기준 운영 상태예요. <strong>건강보험심사평가원 병원·약국 정보</strong>는 진료·영업시간이 API에 없어 <strong>운영시간 확인 필요(낮 진료/영업)</strong>로 표시했어요. 실제 운영·휴진·공휴일 시간은 방문 전 공식 안내를 꼭 확인하세요.</p>';

      if (!items.length) {
        resultArea.innerHTML = guide + emptyStateHtml(
          state.medical === 'open' ? data.tabs.medical.emptyTextOpen : data.tabs.medical.emptyText
        );
        return;
      }

      resultArea.innerHTML = guide +
        '<div class="card-grid">' +
        items.map(function (it) { return itemCardHtml(it, { showStatus: true, now: now }); }).join('') +
        '</div>';
    }

    /* ----- 입장료·이용요금 비교 탭 (실제 공개 요금) ----- */
    function feeText(v) {
      if (v == null) return '-';
      if (v === 0) return '무료';
      return Number(v).toLocaleString('ko-KR') + '원';
    }

    function renderPrices(tab, q) {
      var groups = tab.groups || [];
      var allItems = [];
      groups.forEach(function (group) {
        (group.items || []).forEach(function (item) {
          allItems.push({
            name: item.name,
            district: item.district,
            target: item.target,
            feeChild: item.feeChild,
            feeAdult: item.feeAdult,
            hours: item.hours,
            feature: item.feature,
            source: item.source,
            group: group.id,
            groupLabel: group.label
          });
        });
      });

      var stats = groups.map(function (group) {
        return { id: group.id, label: group.label, count: (group.items || []).length };
      });
      var maxCount = 1;
      stats.forEach(function (s) { maxCount = Math.max(maxCount, s.count); });

      var barsHtml = '' +
        '<section class="price-summary" aria-label="요금 구간 요약">' +
          '<h3>한눈에 보는 이용요금 <small>' + esc(tab.summaryNote || '공공데이터 공개 공식 요금') + '</small></h3>' +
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

      var tipsHtml = (tab.tips || []).length
        ? '<ul class="price-tips">' + tab.tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'
        : '';

      var rows = allItems.filter(function (item) {
        if (state.district !== 'all' && (item.district || '') !== state.district) return false;
        var filterOk = state.price === 'all' || item.group === state.price;
        return filterOk && matchHay(priceHay(item, item.groupLabel), q);
      });

      if (countEl) countEl.textContent = '결과 ' + rows.length + '곳' + (state.district !== 'all' ? ' · ' + state.district : '');

      var tableHtml;
      if (!rows.length) {
        tableHtml = emptyStateHtml(tab.emptyText);
      } else {
        tableHtml = '' +
          '<div class="table-scroll" tabindex="0" role="region" aria-label="입장료·이용요금 비교표 (가로로 스크롤할 수 있어요)">' +
            '<table class="price-table">' +
              '<caption>표가 잘리면 좌우로 스크롤해 주세요 · 공공데이터 공개 요금 및 민간 시설 공식 홈페이지 요금이며 방문 전 공식 홈페이지에서 확인하세요.</caption>' +
              '<thead>' +
                '<tr>' +
                  '<th scope="col">구분</th>' +
                  '<th scope="col">시설명</th>' +
                  '<th scope="col">어린이</th>' +
                  '<th scope="col">성인</th>' +
                  '<th scope="col">운영·휴관</th>' +
                  '<th scope="col">특징</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' +
                rows.map(function (it) {
                  var isPaid = it.group === 'paid';
                  return '' +
                    '<tr>' +
                      '<td><span class="type-badge ' + (isPaid ? 'tone-coral' : 'tone-mint') + '">' + (isPaid ? '유료' : '무료') + '</span></td>' +
                      '<td class="cell-name"><strong>' + esc(it.name) + '</strong><small>' + esc(it.district) + ' · ' + esc(it.target) + '</small><small>' + esc(sval(it.source)) + '</small>' +
                        '<div class="price-map-links">' +
                          '<a class="price-map-link" href="' + esc(naverMapUrl(it)) + '">🗺️ 네이버 지도</a>' +
                          '<a class="price-map-link" href="' + esc(kakaoMapUrl(it)) + '">카카오맵</a>' +
                        '</div></td>' +
                      '<td class="num">' + esc(feeText(it.feeChild)) + '</td>' +
                      '<td class="num">' + esc(feeText(it.feeAdult)) + '</td>' +
                      '<td>' + esc(it.hours) + '</td>' +
                      '<td>' + esc(it.feature) + '</td>' +
                    '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
          (tab.notice ? '<p class="table-note">💡 ' + esc(tab.notice) + '</p>' : '');
      }

      resultArea.innerHTML = barsHtml + tipsHtml + tableHtml;
    }

    function renderResults() {
      if (!data || !resultArea) return;
      var tabDef = TAB_MAP[state.tab];
      var q = normalize(state.query);
      if (tabDef.kind === 'play') renderPlay(tabDef, q);
      else if (tabDef.kind === 'food') renderFood(tabDef, q);
      else if (tabDef.kind === 'medical') renderMedical(tabDef, q);
      else renderPrices(data.tabs.prices, q);
    }

    /* ----- 이벤트 (한 번만 등록) ----- */
    if (chipsEl) {
      chipsEl.addEventListener('click', function (event) {
        var chip = event.target.closest ? event.target.closest('.chip') : null;
        if (!chip) return;
        var group = chip.getAttribute('data-filter-group');
        var val = chip.getAttribute('data-filter');
        if (group === 'tier') state.tier = val;
        else if (group === 'kind') state.kind = val;
        else if (group === 'medical') state.medical = val;
        else if (group === 'price') state.price = val;
        else if (group === 'foodKind') state.foodKind = val;
        else if (group === 'foodBlog') state.foodBlog = val;
        renderChips();
        renderResults();
      });
    }

    if (districtEl) {
      districtEl.addEventListener('click', function (event) {
        var chip = event.target.closest ? event.target.closest('.district-chip') : null;
        if (!chip) return;
        var val = chip.getAttribute('data-district') || 'all';
        state.district = val;
        renderDistrictChips();
        renderChips();
        renderResults();
        syncDistrictUrl();
      });
    }

    if (statEl) {
      statEl.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('[data-stat-tab]') : null;
        if (!btn) return;
        var tab = btn.getAttribute('data-stat-tab');
        activateTab(tab);
        scrollToToolbar();
      });
    }

    var searchTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          state.query = searchInput.value.trim();
          renderResults();
        }, 120);
      });
    }

    if (resultArea) {
      resultArea.addEventListener('click', function (event) {
        var copyMapBtn = event.target.closest ? event.target.closest('[data-copy-naver]') : null;
        if (copyMapBtn) {
          var naverU = copyMapBtn.getAttribute('data-copy-naver') || '';
          var kakaoU = copyMapBtn.getAttribute('data-copy-kakao') || '';
          var copyWrap = copyMapBtn.closest ? copyMapBtn.closest('.map-copy-wrap') : null;
          var copyBox = copyWrap ? copyWrap.querySelector('.map-copy-box') : null;
          if (copyBox) {
            var showN = copyBox.querySelector('[data-copy-show="naver"]');
            var showK = copyBox.querySelector('[data-copy-show="kakao"]');
            if (showN) showN.textContent = naverU;
            if (showK) showK.textContent = kakaoU;
            var opening = copyBox.hidden;
            copyBox.hidden = !opening;
            copyMapBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
          }
          var copied = copyViaTextarea(naverU + '\n' + kakaoU);
          showToast(copied
            ? '📋 지도 링크를 복사했어요. 브라우저 주소창에 붙여넣으면 열려요.'
            : '아래 주소를 길게 눌러 복사한 뒤 브라우저 주소창에 붙여넣어 주세요.');
          return;
        }
        if (!event.target.closest || !event.target.closest('#resetFilter')) return;
        state.tier = 'all';
        state.kind = 'all';
        state.medical = 'all';
        state.price = 'all';
        state.foodKind = 'all';
        state.foodBlog = 'all';
        state.district = 'all';
        state.query = '';
        if (searchInput) searchInput.value = '';
        renderDistrictChips();
        renderChips();
        renderResults();
        syncDistrictUrl();
      });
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
      if (h === 'under10k' || h === 'over10k') return { tab: 'paid' };
      if (h === 'playground') return { tab: 'play-all', kind: '일반 놀이터' };
      if (h === 'play') return { tab: 'play-all' };
      if (h === 'matjip' || h === 'cafe' || h === 'restaurant' || h === 'foods') return { tab: 'food' };
      if (TAB_MAP[h]) return { tab: h };
      return null;
    }

    window.addEventListener('hashchange', function () {
      if (!data) return;
      var resolved = resolveHash(window.location.hash);
      if (!resolved) return;
      if (resolved.tab === state.tab && (resolved.kind || 'all') === state.kind) return;
      activateTab(resolved.tab, { silent: true, kind: resolved.kind });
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
          fillHeader();
          var wanted = opts.district || (hashEnabled ? getQueryParam('district') : '') || 'all';
          wanted = String(wanted).trim();
          if (wanted && wanted !== 'all' && (data.districts || []).indexOf(wanted) !== -1) state.district = wanted;
          else state.district = 'all';
          renderDistrictChips();
          var initial = hashEnabled ? resolveHash(window.location.hash) : null;
          if (initial) activateTab(initial.tab, { silent: true, kind: initial.kind });
          else activateTab('play-all', { silent: true });
          resolve(true);
        });
      });
    }

    return {
      load: load,
      activateTab: activateTab,
      setDistrict: function (d) {
        state.district = d || 'all';
        renderDistrictChips();
        renderChips();
        renderResults();
        syncDistrictUrl();
      },
      getState: function () { return state; },
      getData: function () { return data; }
    };
  }

  /* ======================================================================
     📍 장소 추가 요청 모달
     ====================================================================== */
  function initRequestModal() {
    var modal = document.getElementById('requestModal');
    if (!modal) return;
    var openBtns = $$('[data-open-request]');
    var closeBtns = $$('[data-close-request]', modal);
    var regionSel = document.getElementById('reqRegion');
    var nameEl = document.getElementById('reqName');
    var kindEl = document.getElementById('reqKind');
    var tierEl = document.getElementById('reqTier');
    var addrEl = document.getElementById('reqAddr');
    var memoEl = document.getElementById('reqMemo');
    var issueLink = document.getElementById('requestIssueLink');
    var promptLink = document.getElementById('requestPromptLink');
    var copyBtn = document.getElementById('copyRequestBtn');
    var previewEl = document.getElementById('requestPreview');
    var lastFocused = null;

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
        '[육아온 장소 추가 요청]',
        '• 지역: ' + (region || '(미선택)'),
        '• 장소명: ' + (name || '(미입력)'),
        '• 종류: ' + (kind || '(미선택)'),
        '• 가격대: ' + (tier || '(미선택)'),
        '• 주소: ' + (addr || '(미입력)'),
        '• 참고 링크·메모: ' + (memo || '(없음)')
      ];
      return lines.join('\n');
    }

    function buildPromptText() {
      var region = selectedRegionLabel();
      var name = nameEl ? nameEl.value.trim() : '';
      var kind = kindEl ? kindEl.value : '';
      var tier = tierEl ? tierEl.value : '';
      var addr = addrEl ? addrEl.value.trim() : '';
      var memo = memoEl ? memoEl.value.trim() : '';
      var parts = ['지역 ' + (region || '미선택'), '장소명 ' + (name || '미입력'), '종류 ' + (kind || '미선택')];
      if (tier) parts.push('가격대 ' + tier);
      if (addr) parts.push('주소 ' + addr);
      if (memo) parts.push('메모 ' + memo.replace(/\s+/g, ' '));
      return '육아온에 장소 추가를 요청해요: ' + parts.join(' / ');
    }

    function updateRequestLinks() {
      var text = buildRequestText();
      if (previewEl) previewEl.textContent = text;
      var region = selectedRegionLabel();
      var name = nameEl ? nameEl.value.trim() : '';
      var title = '[장소 추가 요청] ' + [region, name].filter(Boolean).join(' ');
      if (issueLink) {
        issueLink.setAttribute('href',
          'https://github.com/kids-info-kr/kids-info-kr.github.io/issues/new?title=' +
          encodeURIComponent(title) + '&body=' + encodeURIComponent(text + '\n\n---\n육아온 장소 추가 요청 양식으로 보냈어요.'));
      }
      if (promptLink) {
        promptLink.setAttribute('href', 'prompt:' + buildPromptText());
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
        var done = function () { showToast('제보 내용을 복사했어요. GitHub 이슈나 Pickle 채팅에 붙여넣어 주세요.'); };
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

  /* ---------- 시작 ---------- */
  function init() {
    initPlaceholderLinks();
    initRequestModal();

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
