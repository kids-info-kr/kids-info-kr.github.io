/* ==========================================================================
   육아온 — '내 지역' 기억 + 허브 카테고리 카드 '○○에서 보기 →' 전환 (독립 모듈)
   --------------------------------------------------------------------------
   · 저장 키: yookaon_home_region_v1 (지역 id, 예: 'chungnam')
   · 지역 페이지(/region/?id=xxx)를 열면 그 지역 id 를 자동 저장한다.
     (주소에 ?id= 가 명시된 경우에만 저장 — 기본 '서울'로 열린 경우는 덮어쓰지 않음)
   · 허브(/)의 #categories 머리 아래에 '📍 내 지역 [드롭다운]'을 그려,
     카테고리 카드 01~08 의 링크(href·문구)와 푸터 '○○ 페이지' 링크를
     고른 지역의 '○○에서 보기 →' 로 바꾼다. 고르면 바로 저장돼 다음 방문에도 유지.
   · style.css · app.js 를 건드리지 않도록 CSS 는 이 파일이 <style>로 주입한다.
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'yookaon_home_region_v1';
  var DEFAULT_ID = 'seoul';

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
    try { window.localStorage.setItem(KEY, id); } catch (e) { /* 저장 못 해도 화면 전환은 계속 */ }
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

  /* ---------- 허브: 카테고리 카드·푸터 링크를 선택 지역으로 ---------- */
  function applyRegion(regions, id) {
    var region = findRegion(regions, id) || findRegion(regions, DEFAULT_ID) || regions[0];
    if (!region) return;

    var base = 'region/?id=' + encodeURIComponent(region.id);

    var links = document.querySelectorAll('#categories a.category-link');
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      var href = link.getAttribute('href') || '';
      var hashAt = href.indexOf('#');
      var hash = hashAt >= 0 ? href.slice(hashAt) : '';
      link.setAttribute('href', base + hash);
      link.textContent = region.name + '에서 보기 →';
    }

    /* 푸터의 '서울 페이지' 바로가기도 같은 지역으로 맞춘다 */
    var footerLink = document.querySelector('.footer-links a[href*="region/"]');
    if (footerLink) {
      footerLink.setAttribute('href', base);
      footerLink.textContent = region.name + ' 페이지';
    }

    /* 페이지에 `${region.name}...` 안내가 따로 있다면 건너뛴다(허브에는 없음) */
  }

  /* ---------- 허브: '📍 내 지역' 드롭다운 ---------- */
  function initHub() {
    var regions = getRegions();
    var head = document.querySelector('#categories .section-head');
    var grid = document.querySelector('#categories .category-grid');
    if (!head || !grid) return;

    ensureStyles();

    var saved = readSaved();
    var current = findRegion(regions, saved) ? saved : DEFAULT_ID;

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
    select.setAttribute('aria-label', '내 지역 선택 — 카테고리 카드의 보기 링크에 적용');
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
      var id = findRegion(regions, select.value) ? select.value : DEFAULT_ID;
      save(id);
      applyRegion(regions, id);
    });

    /* 다른 탭에서 지역을 바꾸거나 지역 페이지를 열었을 때 맞춰 갱신 */
    window.addEventListener('storage', function (e) {
      if (e.key !== KEY || !e.newValue) return;
      if (!findRegion(regions, e.newValue)) return;
      select.value = e.newValue;
      applyRegion(regions, e.newValue);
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
