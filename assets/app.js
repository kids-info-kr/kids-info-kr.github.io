/* ==========================================================================
   육아온 — 전국 육아 생활정보 (시안 v0.1)
   공통 스크립트: 토스트, 자리표시 링크, 지역 허브 검색,
   지역 상세 페이지 탭·검색·필터·가격 비교표 렌더링
   ========================================================================== */
(function () {
  'use strict';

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

  /* ---------- 토스트 ---------- */
  var toastTimer = null;
  function showToast(message) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-show');
    }, 3000);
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

  /* ---------- 메인 허브 페이지 ---------- */
  function initHub() {
    var grid = $('#regionGrid');
    if (!grid) return;

    var input = $('#regionFilter');
    var heroForm = $('#heroSearchForm');
    var heroInput = $('#heroSearch');
    var countEl = $('#regionCount');
    var emptyEl = $('#regionEmpty');
    var cards = $$('.region-card', grid);
    var total = cards.length;

    function applyFilter(query) {
      var q = String(query || '').trim().toLowerCase();
      var visible = 0;

      cards.forEach(function (card) {
        var haystack = (card.getAttribute('data-region') || card.textContent || '').toLowerCase();
        var match = !q || haystack.indexOf(q) !== -1;
        card.hidden = !match;
        if (match) visible += 1;
      });

      if (countEl) {
        countEl.textContent = q ? visible + ' / ' + total + '개 시·도' : total + '개 시·도';
      }
      if (emptyEl) emptyEl.hidden = visible !== 0;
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
        var target = $('#regions');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    grid.addEventListener('click', function (event) {
      var upcoming = event.target.closest ? event.target.closest('.region-card.is-upcoming') : null;
      if (!upcoming) return;
      var name = upcoming.getAttribute('data-name') || '이';
      showToast(name + ' 지역 페이지는 아직 준비 중이에요. 서울 샘플 페이지에서 화면 구성을 먼저 확인해 보세요.');
    });
  }

  /* ---------- 지역 상세 페이지 ---------- */
  function initRegion() {
    var data = window.SEOUL_DATA;
    var resultArea = $('#resultArea');
    if (!data || !resultArea) return;

    var tabs = $$('.tab', $('#tabbar'));
    var panel = $('#panel');
    var searchInput = $('#itemSearch');
    var chipsEl = $('#filterChips');
    var countEl = $('#resultCount');
    var toolbar = $('#toolbar');

    var TAB_ORDER = ['public', 'playground', 'medical', 'prices'];
    var state = { tab: 'public', filter: 'all', query: '' };

    function currentTab() {
      return data.tabs[state.tab];
    }

    function normalize(str) {
      return String(str == null ? '' : str).toLowerCase();
    }

    function matchHay(hay, q) {
      if (!q) return true;
      return q.split(/\s+/).every(function (word) {
        return hay.indexOf(word) !== -1;
      });
    }

    function itemHay(item) {
      return normalize([
        item.name, item.type, item.district, item.address, item.hours,
        item.price, item.target, item.category, item.note,
        (item.tags || []).join(' '), (item.features || []).join(' ')
      ].join(' '));
    }

    function priceHay(item, groupLabel) {
      return normalize([
        item.name, item.district, item.target, item.feature, groupLabel
      ].join(' '));
    }

    /* ----- 탭 전환 ----- */
    function activateTab(tabId, opts) {
      if (!data.tabs[tabId]) tabId = 'public';
      state.tab = tabId;
      state.filter = 'all';
      state.query = '';
      if (searchInput) searchInput.value = '';

      tabs.forEach(function (tab) {
        var active = tab.getAttribute('data-tab') === tabId;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.tabIndex = active ? 0 : -1;
      });

      if (panel) panel.setAttribute('aria-labelledby', 'tab-' + tabId);

      var tab = currentTab();
      if (searchInput) {
        searchInput.placeholder = tab.placeholder || '시설명·구·키워드로 검색';
        searchInput.setAttribute('aria-label', (tab.tabLabel || '') + ' 검색');
      }

      renderChips();
      renderResults();

      if (!opts || !opts.silent) {
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', '#' + tabId);
        }
      }
    }

    /* ----- 필터 칩 ----- */
    function renderChips() {
      var tab = currentTab();
      var filters = tab.filters || [{ id: 'all', label: '전체' }];
      chipsEl.innerHTML = filters.map(function (f) {
        var active = f.id === state.filter;
        return '<button type="button" class="chip' + (active ? ' is-active' : '') +
          '" data-filter="' + esc(f.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
          esc(f.label) + '</button>';
      }).join('');
    }

    chipsEl.addEventListener('click', function (event) {
      var chip = event.target.closest ? event.target.closest('.chip') : null;
      if (!chip) return;
      state.filter = chip.getAttribute('data-filter');
      renderChips();
      renderResults();
    });

    /* ----- 검색 입력 (디바운스) ----- */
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

    /* ----- 결과 렌더링 ----- */
    function emptyStateHtml(text) {
      return '' +
        '<div class="empty-state">' +
          '<span aria-hidden="true">🔎</span>' +
          '<strong>조건에 맞는 결과가 없어요</strong>' +
          '<p>' + esc(text || '검색어나 필터를 바꿔 다시 찾아보세요.') + '</p>' +
          '<button type="button" class="btn btn-outline" id="resetFilter">검색·필터 초기화</button>' +
        '</div>';
    }

    function itemCardHtml(item) {
      var badge = item.real
        ? '<span class="data-badge is-real">실제 공공시설 참고</span>'
        : '<span class="data-badge">시안 예시 데이터</span>';

      var facts = [
        item.address ? ['위치', item.address] : null,
        item.hours ? ['운영', item.hours] : null,
        item.target ? ['대상', item.target] : null,
        item.phone ? ['문의', item.phone] : null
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

      return '' +
        '<article class="info-card">' +
          '<div class="info-card-head">' +
            '<div>' +
              '<p class="info-meta">' + esc(item.district) + ' · ' + esc(item.type) + '</p>' +
              '<h3>' + esc(item.name) + '</h3>' +
            '</div>' +
            badge +
          '</div>' +
          '<p class="price-line">' + esc(item.price) +
            (item.priceNote ? '<small>' + esc(item.priceNote) + '</small>' : '') +
          '</p>' +
          '<dl class="info-list">' + factsHtml + '</dl>' +
          (features ? '<ul class="feature-list">' + features + '</ul>' : '') +
          (item.note ? '<p class="card-note">' + esc(item.note) + '</p>' : '') +
          '<div class="tag-row">' + tags + '</div>' +
        '</article>';
    }

    function renderResults() {
      var tab = currentTab();
      var q = normalize(state.query);

      if (state.tab === 'prices') {
        renderPrices(tab, q);
        return;
      }

      var items = (tab.items || []).filter(function (item) {
        var filterOk = state.filter === 'all' || (item.tags || []).indexOf(state.filter) !== -1;
        return filterOk && matchHay(itemHay(item), q);
      });

      if (countEl) countEl.textContent = '결과 ' + items.length + '곳';

      if (!items.length) {
        resultArea.innerHTML = emptyStateHtml(tab.emptyText);
        return;
      }

      resultArea.innerHTML = '<div class="card-grid">' + items.map(itemCardHtml).join('') + '</div>';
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
            weekday: item.weekday,
            weekend: item.weekend,
            daypass: item.daypass,
            feature: item.feature,
            group: group.id,
            groupLabel: group.label
          });
        });
      });

      /* 평균 가격 차트 (전체 예시 데이터 기준) */
      var stats = groups.map(function (group) {
        var list = group.items || [];
        var sumW = 0, sumE = 0;
        list.forEach(function (it) { sumW += it.weekday; sumE += it.weekend; });
        return {
          id: group.id,
          label: group.label,
          weekday: list.length ? Math.round(sumW / list.length) : 0,
          weekend: list.length ? Math.round(sumE / list.length) : 0
        };
      });

      var maxVal = 1;
      stats.forEach(function (s) {
        maxVal = Math.max(maxVal, s.weekday, s.weekend);
      });

      var barsHtml = '' +
        '<section class="price-summary" aria-label="평균 가격 요약">' +
          '<h3>한눈에 보는 평균 가격 <small>2시간권 기준 · 시안 예시 데이터</small></h3>' +
          '<div class="bar-chart">' +
            stats.map(function (s) {
              var tone = s.id === 'large' ? 'tone-coral' : 'tone-mint';
              var wPct = Math.max(8, Math.round((s.weekday / maxVal) * 100));
              var ePct = Math.max(8, Math.round((s.weekend / maxVal) * 100));
              return '' +
                '<div class="bar-group">' +
                  '<p class="bar-label">' + esc(s.label) + '</p>' +
                  '<div class="bar-row">' +
                    '<span class="bar-key">평일</span>' +
                    '<div class="bar-track"><span class="bar-fill ' + tone + '" style="width:' + wPct + '%"></span></div>' +
                    '<strong>' + s.weekday.toLocaleString('ko-KR') + '원</strong>' +
                  '</div>' +
                  '<div class="bar-row">' +
                    '<span class="bar-key">주말</span>' +
                    '<div class="bar-track"><span class="bar-fill ' + tone + ' is-weekend" style="width:' + ePct + '%"></span></div>' +
                    '<strong>' + s.weekend.toLocaleString('ko-KR') + '원</strong>' +
                  '</div>' +
                '</div>';
            }).join('') +
          '</div>' +
        '</section>';

      var tipsHtml = (tab.tips || []).length
        ? '<ul class="price-tips">' + tab.tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'
        : '';

      var rows = allItems.filter(function (item) {
        var filterOk = state.filter === 'all' || item.group === state.filter;
        return filterOk && matchHay(priceHay(item, item.groupLabel), q);
      });

      if (countEl) countEl.textContent = '결과 ' + rows.length + '곳';

      var tableHtml;
      if (!rows.length) {
        tableHtml = emptyStateHtml(tab.emptyText);
      } else {
        tableHtml = '' +
          '<div class="table-scroll" tabindex="0" role="region" aria-label="키즈카페 가격 비교표 (가로로 스크롤할 수 있어요)">' +
            '<table class="price-table">' +
              '<caption>표가 잘리면 좌우로 스크롤해 주세요 · 시설명은 모두 예시이며 실제 업체명·요금으로 교체해 주세요.</caption>' +
              '<thead>' +
                '<tr>' +
                  '<th scope="col">구분</th>' +
                  '<th scope="col">시설명 (예시)</th>' +
                  '<th scope="col">평일 2시간</th>' +
                  '<th scope="col">주말 2시간</th>' +
                  '<th scope="col">종일권</th>' +
                  '<th scope="col">특징</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' +
                rows.map(function (it) {
                  var isLarge = it.group === 'large';
                  return '' +
                    '<tr>' +
                      '<td><span class="type-badge ' + (isLarge ? 'tone-coral' : 'tone-mint') + '">' + (isLarge ? '대형' : '소형') + '</span></td>' +
                      '<td class="cell-name"><strong>' + esc(it.name) + '</strong><small>' + esc(it.district) + ' · ' + esc(it.target) + '</small></td>' +
                      '<td class="num">' + it.weekday.toLocaleString('ko-KR') + '원</td>' +
                      '<td class="num">' + it.weekend.toLocaleString('ko-KR') + '원</td>' +
                      '<td class="num">' + it.daypass.toLocaleString('ko-KR') + '원</td>' +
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

    /* ----- 결과 영역: 초기화 버튼 ----- */
    resultArea.addEventListener('click', function (event) {
      if (!event.target.closest || !event.target.closest('#resetFilter')) return;
      state.filter = 'all';
      state.query = '';
      if (searchInput) searchInput.value = '';
      renderChips();
      renderResults();
    });

    /* ----- 탭 이벤트 (클릭 + 키보드) ----- */
    function scrollToToolbar() {
      if (!toolbar) return;
      var top = toolbar.getBoundingClientRect().top + window.pageYOffset - 150;
      if (window.pageYOffset > top) {
        window.scrollTo({ top: top, behavior: 'smooth' });
      }
    }

    tabs.forEach(function (tab) {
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
        var nextTab = tabs.filter(function (t) { return t.getAttribute('data-tab') === next; })[0];
        if (nextTab) nextTab.focus();
      });
    });

    window.addEventListener('hashchange', function () {
      var hash = window.location.hash.replace('#', '');
      if (TAB_ORDER.indexOf(hash) !== -1 && hash !== state.tab) {
        activateTab(hash, { silent: true });
      }
    });

    /* ----- 상단 통계 숫자 채우기 ----- */
    var statsCount = {
      public: (data.tabs.public.items || []).length,
      playground: (data.tabs.playground.items || []).length,
      medical: (data.tabs.medical.items || []).length,
      prices: (data.tabs.prices.groups || []).reduce(function (n, g) { return n + (g.items || []).length; }, 0)
    };
    Object.keys(statsCount).forEach(function (key) {
      var el = $('#stat-' + key);
      if (el) el.textContent = statsCount[key];
    });

    /* ----- 첫 진입: 해시로 탭 열기 ----- */
    var initialHash = window.location.hash.replace('#', '');
    activateTab(TAB_ORDER.indexOf(initialHash) !== -1 ? initialHash : 'public', { silent: true });
  }

  /* ---------- 시작 ---------- */
  function init() {
    initPlaceholderLinks();
    var page = document.body.getAttribute('data-page');
    if (page === 'hub') initHub();
    if (page === 'region') initRegion();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
