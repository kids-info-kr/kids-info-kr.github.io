/* ==========================================================================
   육아온 — '내 지역' 기억 + 허브 12칸 카테고리 칩 직행 (독립 모듈)
   --------------------------------------------------------------------------
   · 저장 키: yookaon_home_region_v1 (지역 id, 예: 'chungnam')
   · 지역 페이지(/region/?id=xxx)를 열면 그 지역 id 를 자동 저장한다.
     (주소에 ?id= 가 명시된 경우에만 저장 — 기본 '서울'로 열린 경우는 덮어쓰지 않음)
   · 허브(/)의 #categories 머리 아래에 '📍 내 지역 [드롭다운]'을 그린다.
     - 내 지역이 정해져 있으면(저장된 값 있음):
         · 히어로 12칸 카테고리 칩(.hero-cats a[data-hub-tab]) → region/index.html?id=<지역>#<탭> 직행
         · 카테고리 카드 01~12 '○○에서 보기 →' 와 푸터 '○○ 페이지' 링크도 같은 지역으로
     - 내 지역이 아직 없으면(첫 방문):
         · 드롭다운은 '지역 선택' 상태
         · 히어로 칩은 아래 해당 카테고리 카드(#cat-<탭>)로 부드럽게 이동
   · style.css · app.js 를 건드리지 않도록 CSS 는 이 파일이 <style>로 주입한다.
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'yookaon_home_region_v1';
  var GEO_KEY = 'yookaon_weather_geo_v1';   /* weather.js 24시간 GPS 캐시 — '내 지역'을 고르면 해제 */
  var EV_HOME = 'yookaon:home-region-change';
  var EV_GEO = 'yookaon:geo-region-change';
  var BASE = 'region/index.html?id=';

  /* common.js(YOOKAON_REGIONS)가 없을 때를 위한 17개 시·도 대체 목록 */
  var FALLBACK_REGIONS = [
    { id: 'seoul', name: '서울' }, { id: 'gyeonggi', name: '경기' }, { id: 'incheon', name: '인천' },
    { id: 'gangwon', name: '강원' },
    { id: 'chungnam', name: '충남' }, { id: 'chungbuk', name: '충북' }, { id: 'daejeon', name: '대전' }, { id: 'sejong', name: '세종' },
    { id: 'jeonbuk', name: '전북' }, { id: 'jeonnam', name: '전남' }, { id: 'gwangju', name: '광주' },
    { id: 'gyeongbuk', name: '경북' }, { id: 'gyeongnam', name: '경남' }, { id: 'busan', name: '부산' }, { id: 'daegu', name: '대구' }, { id: 'ulsan', name: '울산' },
    { id: 'jeju', name: '제주' }
  ];

  function readSaved() {
    try { return window.localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
  }

  function save(id) {
    try {
      if (id) window.localStorage.setItem(KEY, id);
      else window.localStorage.removeItem(KEY);
    } catch (e) { /* 저장 못 해도 화면 전환은 계속 */ }
  }

  function clearGeoCache() {
    try { window.localStorage.removeItem(GEO_KEY); } catch (e) { /* noop */ }
  }

  function emit(name, detail) {
    try { window.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch (e) { /* noop */ }
  }

  function getRegions() {
    var list = window.YOOKAON_REGIONS;
    if (list && list.length) {
      var out = [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id && list[i].name) out.push({ id: list[i].id, name: list[i].name });
      }
      if (out.length) return out;
    }
    return FALLBACK_REGIONS;
  }

  function findRegion(regions, id) {
    for (var i = 0; i < regions.length; i++) {
      if (regions[i].id === id) return regions[i];
    }
    return null;
  }

  /* ---------- 지역 페이지: 주소의 ?id= 지역을 '내 지역'으로 기억 ---------- */
  function rememberFromUrl() {
    var m = /[?&]id=([^&#]*)/.exec(window.location.search || '');
    if (!m) return;
    var id = '';
    try { id = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { id = m[1]; }
    id = String(id || '').toLowerCase();
    if (findRegion(getRegions(), id)) save(id);
  }

  /* ---------- 허브: 스타일 주입 ---------- */
  function ensureStyles() {
    if (document.getElementById('homeRegionStyles')) return;
    var style = document.createElement('style');
    style.id = 'homeRegionStyles';
    style.textContent = [
      '.home-region-picker{display:flex;align-items:center;gap:8px;margin-top:14px;flex-wrap:nowrap}',
      '.home-region-label{display:inline-flex;align-items:center;gap:4px;font-size:.9rem;font-weight:800;color:var(--ink-soft,#594C43);white-space:nowrap}',
      '.home-region-select{-webkit-appearance:none;appearance:none;font:inherit;font-size:.92rem;font-weight:800;line-height:1.3;color:var(--brand-dark,#D9553A);background:var(--brand-soft,#FFE8E0) url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 10 6\'%3E%3Cpath d=\'M1 1l4 4 4-4\' fill=\'none\' stroke=\'%23D9553A\' stroke-width=\'1.8\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E") no-repeat right 12px center / 10px 6px;border:1.5px solid var(--brand,#F26B4E);border-radius:999px;padding:6px 32px 6px 14px;min-height:36px;cursor:pointer;max-width:100%}',
      '.home-region-select:focus-visible{outline:3px solid rgba(242,107,78,.35);outline-offset:2px}',
      '@media (max-width:400px){.home-region-label{font-size:.86rem}.home-region-select{font-size:.88rem;padding:5px 30px 5px 12px;min-height:34px}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  /* ---------- 허브: 카드·푸터·히어로 칩 링크를 선택 지역으로 ---------- */
  function applyRegion(regions, id) {
    var region = id ? findRegion(regions, id) : null;
    var base = region ? BASE + encodeURIComponent(region.id) : '';
    var i;

    /* 카테고리 카드 01~12 '○○에서 보기 →' — 선택 지역이 없으면 원래(서울) 링크 그대로 */
    var links = document.querySelectorAll('#categories a.category-link');
    for (i = 0; i < links.length; i++) {
      var link = links[i];
      var origHref = link.getAttribute('data-orig-href') || '';
      var origText = link.getAttribute('data-orig-text') || '';
      if (region) {
        var hashAt = origHref.indexOf('#');
        var hash = hashAt >= 0 ? origHref.slice(hashAt) : '';
        link.setAttribute('href', base + hash);
        link.textContent = region.name + '에서 보기 →';
      } else {
        link.setAttribute('href', origHref);
        link.textContent = origText;
      }
    }

    /* 푸터의 '서울 페이지' 바로가기도 같은 지역으로 맞춘다 */
    var footerLink = document.querySelector('.footer-links a[href*="region/"]');
    if (footerLink) {
      var footerOrigHref = footerLink.getAttribute('data-orig-href') || '';
      var footerOrigText = footerLink.getAttribute('data-orig-text') || '';
      if (region) {
        footerLink.setAttribute('href', base);
        footerLink.textContent = region.name + ' 페이지';
      } else {
        footerLink.setAttribute('href', footerOrigHref);
        footerLink.textContent = footerOrigText;
      }
    }

    /* 히어로 12칸 카테고리 칩 — 내 지역이 있으면 해당 탭 직행, 없으면 아래 카드로 이동 */
    var chips = document.querySelectorAll('.hero-cats a[data-hub-tab]');
    for (i = 0; i < chips.length; i++) {
      var chip = chips[i];
      var tab = chip.getAttribute('data-hub-tab');
      if (!tab) continue;
      chip.setAttribute('href', region ? (base + '#' + tab) : ('#cat-' + tab));
    }

    /* 메인홈 상단 '📍 내 지역' 칩(#hubRegionChip, index.html 인라인)도 같은 선택값으로 맞춘다 */
    var hubChip = document.getElementById('hubRegionChip');
    if (hubChip) {
      var want = region ? region.id : '';
      var hasOpt = false;
      for (i = 0; i < hubChip.options.length; i++) {
        if (hubChip.options[i].value === want) { hasOpt = true; break; }
      }
      if (hasOpt && hubChip.value !== want) hubChip.value = want;
    }
  }

  /* ---------- 허브: '📍 내 지역' 드롭다운 ---------- */
  function initHub() {
    var regions = getRegions();
    var head = document.querySelector('#categories .section-head');
    var grid = document.querySelector('#categories .category-grid');
    if (!head || !grid) return;

    ensureStyles();

    /* 지금 화면에 박혀 있는 원래 링크·문구를 기억해 두었다가 '지역 선택' 상태에서 되돌린다 */
    var links = document.querySelectorAll('#categories a.category-link');
    for (var l = 0; l < links.length; l++) {
      if (!links[l].getAttribute('data-orig-href')) links[l].setAttribute('data-orig-href', links[l].getAttribute('href') || '');
      if (!links[l].getAttribute('data-orig-text')) links[l].setAttribute('data-orig-text', links[l].textContent);
    }
    var footerLink = document.querySelector('.footer-links a[href*="region/"]');
    if (footerLink) {
      if (!footerLink.getAttribute('data-orig-href')) footerLink.setAttribute('data-orig-href', footerLink.getAttribute('href') || '');
      if (!footerLink.getAttribute('data-orig-text')) footerLink.setAttribute('data-orig-text', footerLink.textContent);
    }

    var saved = readSaved();
    var current = findRegion(regions, saved) ? saved : '';

    var picker = document.createElement('div');
    picker.className = 'home-region-picker';
    picker.id = 'homeRegionPicker';

    var label = document.createElement('label');
    label.className = 'home-region-label';
    label.setAttribute('for', 'homeRegionSelect');
    var pin = document.createElement('span');
    pin.setAttribute('aria-hidden', 'true');
    pin.textContent = '📍';
    label.appendChild(pin);
    label.appendChild(document.createTextNode(' 내 지역'));

    var select = document.createElement('select');
    select.id = 'homeRegionSelect';
    select.className = 'home-region-select';
    select.setAttribute('aria-label', '내 지역 선택 — 고르면 12개 카테고리 버튼이 그 지역의 해당 탭으로 바로 갑니다');

    /* 아직 고른 적이 없으면 '지역 선택'으로 표시 — 칩은 아래 카테고리 카드로 이동한다 */
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '지역 선택';
    select.appendChild(placeholder);

    for (var i = 0; i < regions.length; i++) {
      var opt = document.createElement('option');
      opt.value = regions[i].id;
      opt.textContent = regions[i].name;
      select.appendChild(opt);
    }
    select.value = current;

    picker.appendChild(label);
    picker.appendChild(select);
    head.appendChild(picker);

    select.addEventListener('change', function () {
      var id = findRegion(regions, select.value) ? select.value : '';
      save(id);
      clearGeoCache();
      applyRegion(regions, id);
      emit(EV_HOME, { regionId: id });
    });

    /* 상단 '📍 내 지역' 칩(#hubRegionChip)을 바꿨을 때 — 선택값·12칸 링크를 이어서 맞춘다 */
    window.addEventListener(EV_HOME, function (e) {
      var id = e && e.detail ? e.detail.regionId : readSaved();
      var valid = findRegion(regions, id) ? id : '';
      if (select.value !== valid) select.value = valid;
      applyRegion(regions, valid);
    });

    /* 날씨 '📍 내 위치로 보기' — 날씨가 고른 가장 가까운 시·도로 칩·12칸 링크를 즉시 맞춘다 */
    window.addEventListener(EV_GEO, function (e) {
      var id = e && e.detail ? e.detail.regionId : '';
      var valid = findRegion(regions, id) ? id : '';
      if (select.value !== valid) select.value = valid;
      applyRegion(regions, valid);
    });

    /* 다른 탭에서 지역을 바꾸거나 지역 페이지를 열었을 때 맞춰 갱신 */
    window.addEventListener('storage', function (e) {
      if (e.key !== KEY) return;
      var id = findRegion(regions, e.newValue || '') ? e.newValue : '';
      select.value = id;
      applyRegion(regions, id);
    });

    applyRegion(regions, current);
  }

  function init() {
    var page = document.body ? document.body.getAttribute('data-page') : '';
    if (page === 'region') rememberFromUrl();
    if (page === 'hub') initHub();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
