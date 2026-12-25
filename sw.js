/* ==========================================================================
   육아온 — PWA 서비스 워커 (network-first · 가벼운 캐시)
   --------------------------------------------------------------------------
   · HTML · CSS · JS · manifest · 아이콘만 다룬다. 항상 네트워크를 먼저 가져오고,
     성공한 응답만 캐시에 복사해 둔다 (온라인일 때 오래된 캐시가 보이는 일 없음).
   · HTML 진입(navigate: index.html · events/index.html · region/index.html)은
     HTTP 캐시를 건너뛰고(cache: 'no-cache') 항상 최신 HTML을 받는다.
   · 오프라인일 때만 캐시로 대신 응답한다.
   · 지역 데이터(/assets/data/*, *_clinics.js 포함) · 외부 API(data.go.kr, coupang,
     naver, kakao 등) · APK 다운로드는 가로채지 않고 그대로 통과시킨다.
   · 캐시 이름을 바꾸면 activate 에서 옛 캐시를 지운다.
   ========================================================================== */
'use strict';

var CACHE_NAME = 'yookaon-pwa-v6';
var CACHE_PREFIX = 'yookaon-';

/* install 때 미리 받아 둘 핵심 파일 (실패해도 설치는 계속) */
var CORE_ASSETS = [
  '/',
  '/index.html',
  '/events/index.html',
  '/region/index.html',
  '/manifest.json',
  '/assets/style.css',
  '/assets/app.js',
  '/assets/data/common.js',
  '/assets/icons/icon-180.png',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/icon-512-maskable.png',
  '/assets/icons/favicon-32.png'
];

/* 가로채지 않고 바로 네트워크로 보낼 경로 */
function isPassthrough(pathname) {
  if (pathname === '/sw.js') return true;
  if (pathname.indexOf('/assets/data/') === 0 && pathname !== '/assets/data/common.js') return true;
  if (pathname.indexOf('/downloads/') === 0) return true;
  if (pathname.indexOf('/android-app/') === 0) return true;
  return false;
}

/* network-first 대상인지 (같은 출처의 HTML · CSS · JS · JSON · 이미지) */
function isCacheableRequest(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (request.headers.get('range')) return false;
  if (isPassthrough(url.pathname)) return false;
  if (request.mode === 'navigate') return true;
  var path = url.pathname;
  if (path === '/' || path.charAt(path.length - 1) === '/') return true;
  return /\.(?:html|css|js|json|webmanifest|png|svg|ico)$/i.test(path);
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(CORE_ASSETS.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME && key.indexOf(CACHE_PREFIX) === 0) {
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  var url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }
  if (!isCacheableRequest(request, url)) return; /* 그대로 통과 */

  var isNavigate = request.mode === 'navigate';

  /* HTML 진입(navigate)은 네트워크 우선 + HTTP 캐시 재검증 — 허브·지역·할인행사
     페이지를 고친 뒤 사용자가 옛 캐시 화면을 보지 않게 한다. */
  var fetchInit = isNavigate ? { cache: 'no-cache' } : undefined;

  event.respondWith(
    fetch(request, fetchInit).then(function (response) {
      if (response && response.ok && response.status === 200 && response.type === 'basic') {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(request, copy).catch(function () {});
        }).catch(function () {});
      }
      return response;
    }).catch(function () {
      /* 오프라인: 캐시로 대신 응답 */
      return caches.match(request, { ignoreSearch: isNavigate }).then(function (hit) {
        if (hit) return hit;
        if (isNavigate) {
          return caches.match('/index.html').then(function (shell) {
            if (shell) return shell;
            return caches.match('/');
          }).then(function (fallback) {
            return fallback || Response.error();
          });
        }
        return Response.error();
      });
    })
  );
});
