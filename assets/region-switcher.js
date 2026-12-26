/* ==========================================================================
   오늘 뭐하고 놀지? — 지역 페이지 '전국 허브 › 충남 ▾' 17개 시·도 바로 전환 (독립 모듈)
   --------------------------------------------------------------------------
   · region/index.html 브레드크럼의 현재 지역(#breadcrumbCurrent)을
     '충남 ▾' 선택 버튼(.region-switch-btn)으로 바꾼다.
   · 누르면 17개 시·도 선택 시트(#regionSwitchSheet, 4열 그리드 · 현재 지역 강조 ·
     ✕ 버튼 · 바깥 클릭 · ESC 닫기)가 열린다.
   · 다른 시·도를 고르면 지금 보던 탭 해시(window.location.hash)를 그대로 달아
     region/index.html?id=<새 지역><해시> 로 바로 이동한다.
     (예: 충남 #festival → 부산 클릭 → region/index.html?id=busan#festival)
   · app.js 의 fillHeader() 가 #breadcrumbCurrent.textContent 를 바꿔도 버튼과 ▾ 가
     그대로 유지되도록, 원래 span(#breadcrumbCurrent)을 버튼 안에 그대로 둔다.
     (이 스크립트는 defer — app.js 뒤 · DOMContentLoaded init 전에 실행된다)
   · 스타일은 assets/style.css 끝(r1)의 .region-switch-btn / .rs-* 블록에 있다.
   · app.js · assets/data/* 는 건드리지 않는다.
   ========================================================================== */
(function () {
  'use strict';

  /* common.js(YOOKAON_REGIONS)가 없을 때를 위한 17개 시·도 대체 목록 */
  var FALLBACK_REGIONS = [
    { id: 'seoul', name: '서울' }, { id: 'gyeonggi', name: '경기' }, { id: 'incheon', name: '인천' },
    { id: 'gangwon', name: '강원' },
    { id: 'chungnam', name: '충남' }, { id: 'chungbuk', name: '충북' }, { id: 'daejeon', name: '대전' }, { id: 'sejong', name: '세종' },
    { id: 'jeonbuk', name: '전북' }, { id: 'jeonnam', name: '전남' }, { id: 'gwangju', name: '광주' },
    { id: 'gyeongbuk', name: '경북' }, { id: 'gyeongnam', name: '경남' }, { id: 'busan', name: '부산' }, { id: 'daegu', name: '대구' }, { id: 'ulsan', name: '울산' },
    { id: 'jeju', name: '제주' }
  ];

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
    id = String(id || '').toLowerCase();
    for (var i = 0; i < regions.length; i++) {
      if (regions[i].id === id) return regions[i];
    }
    return null;
  }

  function currentIdFromUrl(regions) {
    var m = /[?&]id=([^&#]*)/.exec(window.location.search || '');
    var id = '';
    if (m) {
      try { id = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { id = m[1]; }
    }
    if (findRegion(regions, id)) return String(id).toLowerCase();
    var d = (document.body && document.body.getAttribute('data-region')) || '';
    if (findRegion(regions, d)) return String(d).toLowerCase();
    return '';
  }

  function regionUrl(id) {
    /* 지금 보던 탭 해시(#festival 등)는 그대로 달고, 시·군·구 파라미터는 넘기지 않는다. */
    var hash = window.location.hash || '';
    return 'index.html?id=' + encodeURIComponent(id) + hash;
  }

  function init() {
    if (!document.body || document.body.getAttribute('data-page') !== 'region') return;
    var span = document.getElementById('breadcrumbCurrent');
    if (!span || document.getElementById('regionSwitchBtn')) return;
    var regions = getRegions();
    if (!regions.length) return;

    /* ---------- 1) 브레드크럼 현재 지역 → '충남 ▾' 선택 버튼 ---------- */
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'regionSwitchBtn';
    btn.className = 'region-switch-btn';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'regionSwitchSheet');

    var caret = document.createElement('span');
    caret.className = 'rsb-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';

    /* 원래 span(#breadcrumbCurrent)을 버튼 안으로 그대로 옮긴다.
       app.js fillHeader() 의 setText('#breadcrumbCurrent', meta.name) 가 계속 동작하고 ▾ 는 남는다. */
    span.parentNode.insertBefore(btn, span);
    btn.appendChild(span);
    btn.appendChild(caret);

    function syncButtonLabel() {
      var cur = currentIdFromUrl(regions);
      var reg = cur ? findRegion(regions, cur) : null;
      var name = reg ? reg.name : String(span.textContent || '').trim();
      btn.setAttribute('aria-label', '지역 변경 — 현재 ' + (name || '지역'));
    }
    syncButtonLabel();
    if (window.MutationObserver) {
      new MutationObserver(syncButtonLabel).observe(span, { childList: true, characterData: true, subtree: true });
    }

    /* ---------- 2) 17개 시·도 선택 시트 ---------- */
    var backdrop = document.createElement('div');
    backdrop.className = 'rs-backdrop';
    backdrop.id = 'regionSwitchSheet';
    backdrop.hidden = true;

    var sheet = document.createElement('div');
    sheet.className = 'rs-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'rsTitle');

    var head = document.createElement('div');
    head.className = 'rs-head';
    var title = document.createElement('h2');
    title.className = 'rs-title';
    title.id = 'rsTitle';
    title.textContent = '시·도 선택';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'rs-close';
    closeBtn.setAttribute('aria-label', '닫기');
    closeBtn.textContent = '✕';
    head.appendChild(title);
    head.appendChild(closeBtn);

    var grid = document.createElement('div');
    grid.className = 'rs-grid';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', '17개 시·도');

    for (var i = 0; i < regions.length; i++) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'rs-item';
      item.setAttribute('data-region-id', regions[i].id);
      item.textContent = regions[i].name;
      grid.appendChild(item);
    }

    sheet.appendChild(head);
    sheet.appendChild(grid);
    backdrop.appendChild(sheet);
    document.body.appendChild(backdrop);

    function syncCurrent() {
      var cur = currentIdFromUrl(regions);
      var items = grid.querySelectorAll('.rs-item');
      for (var j = 0; j < items.length; j++) {
        var on = items[j].getAttribute('data-region-id') === cur;
        items[j].classList.toggle('is-current', on);
        if (on) items[j].setAttribute('aria-current', 'true');
        else items[j].removeAttribute('aria-current');
      }
      return cur;
    }

    function focusables() {
      return sheet.querySelectorAll('button:not([disabled])');
    }

    function onKeydown(e) {
      var key = e.key || '';
      if (key === 'Escape' || key === 'Esc') {
        e.preventDefault();
        close(true);
        return;
      }
      if (key === 'Tab') {
        var els = focusables();
        if (!els.length) return;
        var first = els[0];
        var last = els[els.length - 1];
        var active = document.activeElement;
        if (e.shiftKey && (active === first || !sheet.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !sheet.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    function open() {
      if (!backdrop.hidden) return;
      syncCurrent();
      backdrop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      document.body.classList.add('rs-open');
      document.addEventListener('keydown', onKeydown);
      var curEl = grid.querySelector('.rs-item.is-current') || grid.querySelector('.rs-item');
      if (curEl) curEl.focus();
    }

    function close(restoreFocus) {
      if (backdrop.hidden) return;
      backdrop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('rs-open');
      document.removeEventListener('keydown', onKeydown);
      if (restoreFocus !== false) btn.focus();
    }

    btn.addEventListener('click', function () {
      if (backdrop.hidden) open();
      else close();
    });

    closeBtn.addEventListener('click', function () { close(); });

    /* 바깥(배경) 클릭 → 닫기 */
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close();
    });

    grid.addEventListener('click', function (e) {
      var item = e.target && e.target.closest ? e.target.closest('.rs-item') : null;
      if (!item) return;
      var id = item.getAttribute('data-region-id');
      if (!id) return;
      if (id === currentIdFromUrl(regions)) { close(); return; }
      window.location.href = regionUrl(id);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
