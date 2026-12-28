/* ==========================================================================
   📊 GA4 제휴 링크 클릭 이벤트 (2026-12-28 · ga-events.js)
   --------------------------------------------------------------------------
   · 페이지 어디에 있든(동적으로 그려지는 카드·배너·버튼 포함) 아고다·쿠팡·
     트립닷컴 제휴 링크를 누르면 GA4 커스텀 이벤트 `affiliate_click`을 보낸다.
   · document 에 click 캡처 리스너 하나만 위임으로 건다 — 기존 스크립트와 무관한
     독립 모듈.
   · 전송 페이로드: partner('coupang'|'trip'|'agoda'), link_url, link_text(80자),
     page_path, transport_type: 'beacon'(새 탭·페이지 이탈 중에도 전송)
   · 2026-12-29: target=_blank로 새 탭에서 열려도 GA4 요청이 끊기지 않게
     transport_type: 'beacon' 추가 (v=20261229ga2)
   · ?noga=1 · navigator.webdriver 등으로 GA4가 꺼져 있으면(window.gtag 없음)
     아무것도 하지 않고 조용히 끝난다.
   ========================================================================== */
(function () {
  'use strict';

  if (window.__gaAffiliateEventsBound) return;
  window.__gaAffiliateEventsBound = true;

  /* 도메인 → 제휴사. 하위 도메인(www·kr·link·m 등)까지 hostname 끝으로 판별한다. */
  var PARTNER_DOMAINS = [
    { partner: 'coupang', domains: ['coupang.com', 'coupa.ng', 'link.coupang.com'] },
    { partner: 'trip',    domains: ['trip.com', 'kr.trip.com'] },
    { partner: 'agoda',   domains: ['agoda.com'] }
  ];

  function hostMatches(host, domain) {
    return host === domain || host.slice(-(domain.length + 1)) === '.' + domain;
  }

  function partnerFor(host) {
    host = String(host || '').toLowerCase();
    if (!host) return '';
    for (var i = 0; i < PARTNER_DOMAINS.length; i++) {
      var list = PARTNER_DOMAINS[i].domains;
      for (var j = 0; j < list.length; j++) {
        if (hostMatches(host, list[j])) return PARTNER_DOMAINS[i].partner;
      }
    }
    return '';
  }

  function findAnchor(target) {
    var el = target;
    while (el && el !== document) {
      if (el.nodeType === 1 && el.tagName === 'A' && el.getAttribute('href')) return el;
      el = el.parentNode;
    }
    return null;
  }

  function onClick(e) {
    if (typeof window.gtag !== 'function') return; /* GA 비활성(?noga=1·자동 검증) */
    var a = findAnchor(e.target);
    if (!a) return;

    var href = a.href || a.getAttribute('href') || '';
    var host = '';
    try {
      host = new URL(href, location.href).hostname;
    } catch (err) {
      host = a.hostname || '';
    }

    var partner = partnerFor(host);
    if (!partner) return;

    var text = (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 80);
    window.gtag('event', 'affiliate_click', {
      partner: partner,
      link_url: href,
      link_text: text,
      page_path: location.pathname,
      transport_type: 'beacon'
    });
  }

  document.addEventListener('click', onClick, true);
})();
