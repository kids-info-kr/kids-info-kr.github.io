/* ==========================================================================
   💉🗺️ 비급여 병원 가격 지도 (／nonpay/ · 지역 병원·약국 탭 공용 · 2026-12-30 npm1)
   --------------------------------------------------------------------------
   · /map/ 과 같은 스택 — Leaflet 1.9.4(unpkg) + OpenStreetMap 타일.
     지도 보기(🗺️ 지도)를 처음 누를 때만 CSS·JS 를 지연 로드한다(초기 로딩 영향 0).
   · 병원 하나 = 가격 말풍선 핀(예: 22만 · 24.5만). 0원 신고는 최저가에서 제외.
   · 핀을 누르면 하단 카드: 병원명 · 종별 · 최저가 · 세부 코드 가격 · 거리 · 전화 · 네이버 지도.
   · 📍 내 위치: 허용하면 내 위치 핀 + 지도 중심 이동 + 거리 표시, 거부 시 안내 토스트.
   · 대량 결과는 현재 정렬 기준 상위 N곳(CAP=150)만 그리고, 안내 배지로 알린다.
   ========================================================================== */
(function () {
  'use strict';

  var LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  var LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  var CLUSTER_JS = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js';
  var TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  var TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  var CAP = 150;

  var leafState = 0; /* 0 없음 · 1 로드 중 · 2 완료 */
  var leafCbs = [];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtNum(n) { return (Number(n) || 0).toLocaleString('ko-KR'); }
  function fmtWon(n) { return fmtNum(n) + '원'; }

  /* 핀 말풍선용 짧은 금액: 220000 → 22만 · 245000 → 24.5만 · 8314 → 8,314원 */
  function shortWon(n) {
    n = Number(n) || 0;
    if (n <= 0) return '';
    if (n >= 10000) {
      var man = n / 10000;
      var s = man >= 100 ? String(Math.round(man)) : String(Math.round(man * 10) / 10);
      return s + '만';
    }
    return fmtNum(n) + '원';
  }

  function fmtDist(m) {
    if (m == null || !isFinite(m)) return '';
    if (m < 1000) { var r10 = Math.max(10, Math.round(m / 10) * 10); if (r10 >= 1000) return '1.0km'; return r10 + 'm'; }
    return (m / 1000).toFixed(1) + 'km';
  }
  function distM(lat1, lng1, lat2, lng2) {
    var R = 6371000, toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad, dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /* ---------- Leaflet 지연 로드 ---------- */
  function load(cb) {
    if (window.L) { cb(true); return; }
    if (leafState === 2) { cb(true); return; }
    if (leafState === 1) { leafCbs.push(cb); return; }
    leafState = 1;
    leafCbs.push(cb);
    if (!document.querySelector('link[data-npm-leaflet]')) {
      var ln = document.createElement('link');
      ln.rel = 'stylesheet';
      ln.href = LEAFLET_CSS;
      ln.setAttribute('data-npm-leaflet', '1');
      document.head.appendChild(ln);
    }
    var s = document.createElement('script');
    s.src = LEAFLET_JS;
    s.async = true;
    s.setAttribute('data-npm-leaflet', '1');
    function done(ok) {
      var good = !!(ok && window.L);
      leafState = good ? 2 : 0; /* 실패하면 다음에 다시 시도 */
      var list = leafCbs;
      leafCbs = [];
      list.forEach(function (fn) { try { fn(good); } catch (e) { /* noop */ } });
    }
    s.onload = function () {
      if (window.L && !L.markerClusterGroup && !document.querySelector('script[data-npm-cluster]')) {
        /* /map/ 과 같은 마커 클러스터 플러그인 — 실패해도 지도·핀은 그대로 동작 */
        var c = document.createElement('script');
        c.src = CLUSTER_JS;
        c.async = true;
        c.setAttribute('data-npm-cluster', '1');
        c.onload = function () { done(true); };
        c.onerror = function () { done(true); };
        document.head.appendChild(c);
      } else {
        done(true);
      }
    };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }

  /* ---------- 지도 컨트롤러 ---------- */
  function create(root, opts) {
    opts = opts || {};
    root.className = 'npm-root';
    root.innerHTML =
      '<div class="npm-canvas" role="application" aria-label="비급여 병원 가격 지도"></div>' +
      '<div class="npm-badge" hidden></div>' +
      '<button type="button" class="npm-locate" aria-label="내 위치로 이동">📍 내 위치</button>' +
      '<div class="npm-card" role="dialog" aria-label="병원 정보" hidden></div>';

    var canvas = root.querySelector('.npm-canvas');
    var badgeEl = root.querySelector('.npm-badge');
    var locateBtn = root.querySelector('.npm-locate');
    var cardEl = root.querySelector('.npm-card');

    var map = null, layer = null, meLayer = null, meMarker = null;
    var pins = [], pinByKey = {}, markerByKey = {};
    var selKey = null, lastSig = '', geo = null, lowPrice = 0, locating = false, attempts = 0;

    function clusterIcon(c) {
      var n = c.getChildCount();
      var kids = c.getAllChildMarkers ? c.getAllChildMarkers() : [];
      var low = false;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].options && kids[i].options.isLow) { low = true; break; }
      }
      var size = n < 10 ? 28 : n < 100 ? 34 : n < 1000 ? 40 : 46;
      var label = n < 1000 ? String(n) : (Math.round(n / 100) / 10) + '천';
      return L.divIcon({
        className: 'npm-clwrap',
        html: '<div class="npm-cl' + (low ? ' is-low' : '') + '" data-n="' + n + '" style="width:' + size + 'px;height:' + size + 'px;font-size:' + (n < 100 ? 11 : 12) + 'px">' + label + '</div>',
        iconSize: L.point(size, size)
      });
    }

    function initMap() {
      if (map || !window.L) return;
      map = L.map(canvas, { zoomControl: true, attributionControl: true, minZoom: 6, maxZoom: 19, zoomSnap: 0.5 });
      map.setView([36.3, 127.8], 7);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTR }).addTo(map);
      /* 겹치는 핀은 /map/ 처럼 묶어서 숫자로 — 확대하면 가격 말풍선 핀이 펼쳐진다 */
      if (L.markerClusterGroup) {
        layer = L.markerClusterGroup({
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: true,
          maxClusterRadius: 46,
          zoomToBoundsOnClick: true,
          iconCreateFunction: clusterIcon
        });
      } else {
        layer = L.layerGroup();
      }
      map.addLayer(layer);
      meLayer = L.layerGroup().addTo(map);
      setTimeout(function () { try { map.invalidateSize(); } catch (e) {} }, 80);
    }

    function pinIcon(label, low, sel) {
      return L.divIcon({
        className: 'npm-pin-wrap',
        html: '<div class="npm-pin' + (low ? ' is-low' : '') + (sel ? ' is-sel' : '') + '"><span>' + esc(label) + '</span></div>',
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
    }

    function cardHtml(p) {
      var dist = (geo && isFinite(p.lat)) ? distM(geo.lat, geo.lng, p.lat, p.lng) : null;
      var prs = '';
      if (p.pr && p.pr.length && !(p.pr.length === 1 && !p.pr[0].c)) {
        prs = p.pr.map(function (x) {
          return '<span class="npm-pr">' + (x.c ? '<em>' + esc(x.c) + '</em>' : '') + '<b>' + esc(x.amt) + '</b>' + (x.x ? '<i class="np-2x">' + esc(x.x) + '</i>' : '') + '</span>';
        }).join('');
      }
      var tel = p.tel ? '<a class="npm-act npm-tel" href="tel:' + esc(String(p.tel).replace(/[^0-9+]/g, '')) + '">📞 전화 걸기</a>' : '';
      var naver = 'https://m.map.naver.com/search2/search.naver?query=' + encodeURIComponent((p.r + ' ' + p.n).trim());
      var meta = (dist != null ? '📍 ' + esc(fmtDist(dist)) + ' · ' : '') + (p.d ? esc(p.d) + ' 신고' : '');
      return '<div class="npm-card-top">' +
          '<span class="npm-cl np-cl-' + ((p.cl || 0) % 10) + '">' + esc(p.cn || '') + '</span>' +
          '<span class="npm-card-reg">' + esc(p.r || '') + '</span>' +
          '<button type="button" class="npm-card-x" aria-label="병원 정보 닫기">✕</button>' +
        '</div>' +
        '<h3 class="npm-card-name">' + esc(p.n) + '</h3>' +
        '<div class="npm-card-prices"><span class="npm-card-low">최저 <b>' + esc(fmtWon(p.p)) + '</b></span>' + prs + '</div>' +
        '<div class="npm-card-acts">' + tel +
          '<a class="npm-act npm-naver" href="' + esc(naver) + '" target="_blank" rel="noopener">🗺️ 네이버 지도 길찾기</a>' +
          (meta ? '<span class="npm-card-meta">' + meta + '</span>' : '') +
        '</div>';
    }

    function updateCard() {
      var p = selKey ? pinByKey[selKey] : null;
      if (!p) { cardEl.hidden = true; cardEl.innerHTML = ''; return; }
      cardEl.innerHTML = cardHtml(p);
      cardEl.hidden = false;
    }

    function setPinSel(m, on) {
      if (!m) return;
      var el = m.getElement ? m.getElement() : null;
      var pin = el ? el.querySelector('.npm-pin') : null;
      if (pin) pin.classList.toggle('is-sel', !!on);
      if (m.setZIndexOffset) m.setZIndexOffset(on ? 1000 : (pin && pin.classList.contains('is-low') ? 200 : 0));
    }

    function closeCard() {
      if (selKey && markerByKey[selKey]) setPinSel(markerByKey[selKey], false);
      selKey = null;
      cardEl.hidden = true;
      cardEl.innerHTML = '';
    }

    function select(key) {
      if (selKey === key) { updateCard(); return; }
      if (selKey && markerByKey[selKey]) setPinSel(markerByKey[selKey], false);
      selKey = key;
      var m = markerByKey[key];
      if (m) setPinSel(m, true);
      updateCard();
      var p = pinByKey[key];
      if (p && map) {
        var cardH = Math.min(cardEl.offsetHeight || 0, 220);
        try {
          map.panInside([p.lat, p.lng], { paddingTopLeft: [16, 52], paddingBottomRight: [16, cardH + 20], animate: true });
        } catch (e) {}
      }
    }

    function fitPins() {
      if (!map || !pins.length) return;
      if (pins.length === 1) { map.setView([pins[0].lat, pins[0].lng], 15, { animate: false }); return; }
      var b = L.latLngBounds([pins[0].lat, pins[0].lng], [pins[0].lat, pins[0].lng]);
      for (var i = 1; i < pins.length; i++) b.extend([pins[i].lat, pins[i].lng]);
      map.fitBounds(b, { padding: [26, 26], maxZoom: 15, animate: false });
    }

    function setGeo(lat, lng, recenter) {
      if (!isFinite(lat) || !isFinite(lng)) return;
      if (lat === 0 && lng === 0) return;
      geo = { lat: lat, lng: lng };
      if (map) {
        if (meMarker) {
          meMarker.setLatLng([lat, lng]);
        } else {
          meMarker = L.marker([lat, lng], {
            icon: L.divIcon({ className: 'npm-me-wrap', html: '<span class="npm-me"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
            interactive: false,
            keyboard: false,
            zIndexOffset: 1200
          });
          meLayer.addLayer(meMarker);
        }
        if (recenter) map.setView([lat, lng], Math.max(map.getZoom() || 13, 13), { animate: true });
      }
      updateCard();
    }

    function onLocate() {
      if (locating) return;
      if (geo) {
        setGeo(geo.lat, geo.lng, true);
        if (opts.toast) opts.toast('📍 내 위치로 이동했어요.');
        return;
      }
      if (!opts.requestGeo) {
        if (opts.toast) opts.toast('이 기기에서는 위치 정보를 사용할 수 없어요.');
        return;
      }
      locating = true;
      locateBtn.classList.add('is-busy');
      opts.requestGeo(function (g) {
        locating = false;
        locateBtn.classList.remove('is-busy');
        if (!g || !isFinite(g.lat) || !isFinite(g.lng)) {
          if (opts.toast) opts.toast('위치를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.');
          return;
        }
        if (opts.onGeo) { try { opts.onGeo(g.lat, g.lng); } catch (e) {} }
        setGeo(g.lat, g.lng, true);
        if (opts.toast) opts.toast('📍 내 위치 기준 거리를 표시했어요.');
      }, function (why) {
        locating = false;
        locateBtn.classList.remove('is-busy');
        if (opts.toast) opts.toast(why === 'unsupported'
          ? '이 기기에서는 위치 정보를 사용할 수 없어요.'
          : '위치 권한을 허용하면 내 위치와 거리를 볼 수 있어요.');
      });
    }

    locateBtn.addEventListener('click', onLocate);
    cardEl.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('.npm-card-x') : null;
      if (t) closeCard();
    });

    /* page → controller: 슬롯에 붙이고 핀을 (다시) 그린다.
       data: { pins:[{k,n,cl,cn,r,a,tel,lat,lng,p,pr:[{c,amt}],d}] }
       o: { sig, badge, geo, hidden } */
    function attach(slotEl, data, o) {
      o = o || {};
      if (!window.L) return false;
      if (slotEl && root.parentNode !== slotEl) {
        while (slotEl.firstChild) slotEl.removeChild(slotEl.firstChild);
        slotEl.appendChild(root);
        if (map) {
          try { map.invalidateSize(); } catch (e) {}
          setTimeout(function () { try { map.invalidateSize(); } catch (e2) {} }, 60);
        }
      }
      initMap();
      if (!map) return false;
      if (o.geo && isFinite(o.geo.lat) && isFinite(o.geo.lng)) setGeo(o.geo.lat, o.geo.lng, false);

      if (o.badge) { badgeEl.textContent = o.badge; badgeEl.hidden = false; }
      else { badgeEl.textContent = ''; badgeEl.hidden = true; }

      if (o.sig && o.sig === lastSig) { updateCard(); return true; }
      lastSig = o.sig || '';

      layer.clearLayers();
      pins = [];
      pinByKey = {};
      markerByKey = {};
      selKey = null;
      cardEl.hidden = true;
      cardEl.innerHTML = '';

      var list = (data && data.pins) || [];
      var prices = [];
      list.forEach(function (p) { if (p.p > 0) prices.push(p.p); });
      prices.sort(function (a, b) { return a - b; });
      lowPrice = prices.length ? prices[Math.floor((prices.length - 1) * 0.25)] : 0;

      var i, p, m;
      for (i = 0; i < list.length; i++) {
        p = list[i];
        if (!isFinite(p.lat) || !isFinite(p.lng) || (p.lat === 0 && p.lng === 0)) continue;
        var low = lowPrice > 0 && p.p > 0 && p.p <= lowPrice;
        m = L.marker([p.lat, p.lng], {
          icon: pinIcon(shortWon(p.p), low, false),
          keyboard: true,
          title: p.n + (p.p ? ' ' + fmtWon(p.p) : ''),
          zIndexOffset: low ? 200 : 0,
          isLow: low
        });
        (function (key) { m.on('click', function () { select(key); }); })(p.k);
        pins.push(p);
        pinByKey[p.k] = p;
        markerByKey[p.k] = m;
        layer.addLayer(m);
      }
      if (pins.length) fitPins();
      root.setAttribute('data-pins', String(pins.length));
      return true;
    }

    function refresh() { /* 레이아웃이 바뀌었을 때(탭 전환 등) 크기 재계산 */ try { if (map) map.invalidateSize(); } catch (e) {} }

    return { attach: attach, refresh: refresh, closeCard: closeCard };
  }

  /* ---------- 💉 대상포진(싱그릭스) 꿀팁 · 지원내역 (2026-12-30 · /nonpay/ · 지역 인라인 공용) ---------- */
  /* 싱그릭스(사백신)는 2회 접종 → 1회 신고가 × 2 = 2회 예상 금액 */
  function dose2Text(lo, hi) {
    if (!(lo > 0)) return '';
    var a = shortWon(lo * 2);
    var b = hi > 0 ? shortWon(hi * 2) : a;
    return '2회 예상 ' + (a === b ? a : a + '~' + b);
  }
  function shinglesTipHtml() {
    return '<p class="np-2tip">💡 <b>싱그릭스는 2회 필수!</b> 전화 시 ‘2회 일괄결제 할인 · 진찰료 포함 · 보건소 지원’ 확인 추천</p>';
  }
  /* ctx.seosan: 지금 보고 있는 지역이 서산시인가 · ctx.chungnam: 충남인가
     → 서산시가 아니면 서산시 기준을 절대 보여 주지 않고 일반 안내만 보여 준다. */
  function shinglesSupportHtml(ctx) {
    ctx = ctx || {};
    if (!ctx.seosan) {
      return '<p class="np-2sup-gen">🎁 지자체별 대상포진 지원 연령·금액이 다릅니다 — 거주지 보건소·예방접종도우미 확인 추천' +
        (ctx.chungnam ? ' · <b>서산시</b>를 고르면 서산시 지원내역을 보여 드려요' : '') + '</p>';
    }
    return '<details class="np-2sup">' +
      '<summary><span class="np-2sup-ic" aria-hidden="true">🎁</span> <b>서산시 대상포진 지원</b> 2026~2029 · 최대 14만 원 <span class="np-2sup-ar" aria-hidden="true">▾</span></summary>' +
      '<div class="np-2sup-body">' +
        '<div class="np-2sup-row"><div class="np-2sup-yr">2026 상시<span>무료</span></div>' +
          '<p><b>충남·서산 만 60세 이상</b> 기초생활수급자·차상위·장애인·국가유공자(10년 내 접종 제외) → <b>무료</b> · 보건소 <a href="tel:0416616526">041-661-6526</a></p></div>' +
        '<div class="np-2sup-row"><div class="np-2sup-yr">2027.3~<span>총 14만 원</span></div>' +
          '<p><b>서산시 1년 이상 거주 만 70세 이상</b> → 사백신 1회 7만 × 2회 = 총 14만 원 지원 · 서산의료원 22만 기준 본인부담 30만</p></div>' +
        '<div class="np-2sup-row"><div class="np-2sup-yr">2028~<span>확대</span></div>' +
          '<p><b>만 65세 이상</b>으로 확대</p></div>' +
        '<div class="np-2sup-row"><div class="np-2sup-yr">2029~<span>확대</span></div>' +
          '<p><b>만 60세 이상</b>으로 확대</p></div>' +
        '<p class="np-2sup-plus">참고 · 2027.3 서산 13~17세 남성 HPV 무료 · 2027.10 서산 전 시민 14세↑ 독감 무료</p>' +
        '<p class="np-2sup-src">출처: 서산시 예방접종 지원 조례 제2128호(2026.11.16 개정) · 서산시보건소 2026.12.15 브리핑</p>' +
      '</div></details>';
  }

  window.NPMAP = { load: load, create: create, shortWon: shortWon, CAP: CAP, ready: function () { return !!window.L; } };
  window.NPSHINGLES = { dose2Text: dose2Text, tipHtml: shinglesTipHtml, supportHtml: shinglesSupportHtml };
})();
