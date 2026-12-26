/* ==========================================================================
   ⬆️ 맨 위로 가기 플로팅 버튼 (2026-12-27 · scroll-top.js)
   --------------------------------------------------------------------------
   · 허브(index.html) · 지역(region/index.html) 어디에 넣어도 되는 독립 모듈.
     (자체 <style> 주입 + 버튼 1개 + scroll 리스너 — app.js · style.css 무관)
   · 스크롤이 350px 를 넘으면 우측 하단에 원형 ↑ 버튼이 서서히 나타난다.
   · 화면 우측 아래에 떠 있는 기존 버튼(.fab-request '💬 기능·장소 요청',
     .fab-saved '⭐ 내 저장' 등 position:fixed)의 위치를 직접 재서
     그 '바로 위'에 겹치지 않게 붙는다.
   · 누르면 window.scrollTo({ top: 0, behavior: 'smooth' }) 로 맨 위로.
   ========================================================================== */
(function () {
  'use strict';

  var BTN_ID = 'scrollTopBtn';
  var STYLE_ID = 'scrollTopStyle';
  var THRESHOLD = 350; /* 이만큼 스크롤하면 나타남 */
  var GAP = 8;         /* 기존 플로팅 버튼 윗면과의 간격(px) */
  var EDGE = 16;       /* 화면 오른쪽 여백(px) — fab-request·fab-saved 와 같음 */
  var SIZE = 42;       /* 버튼 지름(px) — 터치 영역 40px 이상 */

  if (document.getElementById(BTN_ID)) return; /* 중복 주입 방지 */

  var btn = null;
  var candidates = [];
  var ticking = false;

  /* ---------- 1. 스타일 주입 ---------- */
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var css = ''
      + '.scroll-top-btn{'
      + 'position:fixed;right:' + EDGE + 'px;bottom:calc(' + EDGE + 'px + env(safe-area-inset-bottom,0px));'
      + 'z-index:65;display:flex;align-items:center;justify-content:center;'
      + 'width:' + SIZE + 'px;height:' + SIZE + 'px;min-width:' + SIZE + 'px;min-height:' + SIZE + 'px;padding:0;'
      + 'box-sizing:border-box;border:1.5px solid #E8D8C3;border-radius:50%;'
      + 'background:rgba(255,252,246,.92);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);'
      + 'color:#6A4B2E;font-family:inherit;font-size:19px;font-weight:900;line-height:1;text-align:center;'
      + 'box-shadow:0 6px 16px rgba(90,60,30,.18);cursor:pointer;'
      + 'opacity:0;visibility:hidden;pointer-events:none;transform:translateY(8px);'
      + 'transition:opacity .2s,transform .2s,visibility .2s,background .15s,border-color .15s,box-shadow .15s;'
      + '-webkit-tap-highlight-color:transparent;touch-action:manipulation;'
      + '}'
      + '.scroll-top-btn.is-visible{opacity:1;visibility:visible;pointer-events:auto;transform:none;}'
      + '.scroll-top-btn:hover,.scroll-top-btn:focus-visible{background:#FFF3B8;border-color:#EBCB00;color:#5C4300;box-shadow:0 8px 20px rgba(120,88,0,.24);}'
      + '.scroll-top-btn:active{transform:translateY(1px);}'
      + '.scroll-top-btn:focus-visible{outline:2px solid #B8432A;outline-offset:2px;}'
      + '@media (prefers-reduced-motion:reduce){'
      + '.scroll-top-btn{transition:opacity .01s,visibility .01s;transform:none;}'
      + '.scroll-top-btn.is-visible{transform:none;}'
      + '}';

    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  /* ---------- 2. 버튼 DOM ---------- */
  function createButton() {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = BTN_ID;
    btn.className = 'scroll-top-btn';
    btn.setAttribute('aria-label', '맨 위로 이동');
    btn.title = '맨 위로 이동';
    btn.innerHTML = '<span aria-hidden="true">\u2191</span>';
    btn.addEventListener('click', function () {
      var reduce = false;
      try {
        reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (e) { /* noop */ }
      try {
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      } catch (e2) {
        window.scrollTo(0, 0);
      }
    });
    document.body.appendChild(btn);
  }

  /* ---------- 3. 겹치면 안 되는 기존 우측 하단 플로팅 버튼 찾기 ---------- */
  function collectCandidates() {
    candidates = [];
    var nodes = document.querySelectorAll('body > *, .fab-request, .fab-saved, [class*="fab-"], [data-fab]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || el === btn || el.id === STYLE_ID) continue;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') continue;
      var cs;
      try { cs = window.getComputedStyle(el); } catch (e) { continue; }
      if (cs && cs.position === 'fixed') candidates.push(el);
    }
  }

  /* 보이는 우측 하단 플로팅 버튼 중 가장 위에 있는 것의 윗면(top)을 잰다. */
  function topMostObstacleTop() {
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    var vw = document.documentElement.clientWidth || window.innerWidth || 0;
    if (!vh || !vw) return null;
    var topMost = null;
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (!el || !el.isConnected) continue;
      var cs;
      try { cs = window.getComputedStyle(el); } catch (e) { continue; }
      if (!cs) continue;
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      var r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) continue;
      if (r.width > vw * 0.5) continue;          /* 전체 너비 바·모달 배경 제외 */
      if (r.right < vw * 0.6) continue;          /* 오른쪽에 붙은 것만 */
      if (r.top < vh * 0.45 || r.top >= vh) continue; /* 화면 아래쪽에 뜬 것만 */
      if (r.bottom <= 0) continue;
      if (topMost === null || r.top < topMost) topMost = r.top;
    }
    return topMost;
  }

  function positionButton() {
    if (!btn) return;
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    var top = topMostObstacleTop();
    if (top === null) {
      /* 기존 플로팅 버튼이 없으면 기본(오른쪽 아래 16px) 위치 */
      btn.style.bottom = '';
      return;
    }
    var bottom = Math.round((vh - top + GAP) * 10) / 10;
    btn.style.bottom = Math.max(EDGE, bottom) + 'px';
  }

  /* ---------- 4. 스크롤에 따라 표시·숨김 + 위치 갱신 ---------- */
  function update() {
    ticking = false;
    if (!btn) return;
    var y = window.pageYOffset || document.documentElement.scrollTop || window.scrollY || 0;
    var show = y > THRESHOLD;
    positionButton();
    btn.classList.toggle('is-visible', show);
  }

  function schedule() {
    if (ticking) return;
    ticking = true;
    if (window.requestAnimationFrame) window.requestAnimationFrame(update);
    else setTimeout(update, 60);
  }

  /* ---------- 5. 시작 ---------- */
  function init() {
    if (!document.body || document.getElementById(BTN_ID)) return;
    injectStyle();
    createButton();
    collectCandidates();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', function () { collectCandidates(); schedule(); });
    window.addEventListener('orientationchange', function () { collectCandidates(); schedule(); });
    window.addEventListener('load', function () { collectCandidates(); schedule(); });
    /* fab-saved 처럼 클래스로 서서히 나타나는 버튼의 전환이 끝나면 다시 잰다. */
    document.addEventListener('transitionend', schedule, true);
    /* 늦게 붙는 플로팅 버튼이 생기면 후보를 다시 모은다. */
    if (window.MutationObserver) {
      try {
        new MutationObserver(function () { collectCandidates(); schedule(); })
          .observe(document.body, { childList: true });
      } catch (e) { /* noop */ }
    }
    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
