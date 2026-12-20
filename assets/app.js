/* ==========================================================================
   육아온 — 전국 육아 생활정보 (실제 공공데이터 반영 v0.3, 2026-12-20)
   공통 스크립트: 토스트, 자리표시 링크, 지역 허브 검색,
   지역 상세 페이지(17개 시·도 공통) 탭·검색·필터·입장료·이용요금 비교표 렌더링,
   놀이터·키즈카페 가격 3단 분류, 병원·약국 현재 운영 상태 계산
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

  /* ---------- 링크 자리 클릭 안내 ---------- */
  function initPlaceholderLinks() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('[data-placeholder-link]') : null;
      if (!link) return;
      event.preventDefault();
      showToast(link.getAttribute('data-placeholder-link') || '링크 연결 자리입니다.');
    });
  }

  /* ---------- 가격 3단 분류 · 운영 상태 도우미 ---------- */
  var TIER_LIST = window.YOOKAON_TIERS || [];
  var TIER_MAP = {};
  TIER_LIST.forEach(function (t) { TIER_MAP[t.id] = t; });
  var KIND_LIST = window.YOOKAON_KINDS || [];
  var STRING_TABLE = window.YOOKAON_STRINGS || [];
  function sval(v) {
    if (typeof v === 'number') return STRING_TABLE[v] || '';
    return v == null ? '' : v;
  }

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
    반환: { state: 'open'|'closing'|'open24'|'closed', isOpen, label, cls, detail }
    · schedule: { is24h: true } 또는
      { is24h: false, weekday:[openMin, closeMin], sat, sun, holiday } (null = 휴진)
  */
  function getOpenStatus(item, now) {
    var sch = item && item.schedule;
    if (!sch) return null;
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
      hoursGridHtml(item.schedule || {}) +
      '<p class="hours-note">' + esc(sval(item.statusNote) || '운영시간은 방문 전 공식 안내를 확인하세요.') + '</p>' +
      '</div>';
  }

  function tierBadgeHtml(tierId) {
    var t = TIER_MAP[tierId];
    if (!t) return '';
    return '<span class="tier-badge ' + esc(t.tone) + '">' + esc(t.emoji + ' ' + t.label) + '</span>';
  }

  /* ---------- 메인 허브 페이지 ---------- */
  function initHub(root) {
    root = root || document;
    var grid = $('#regionGrid', root);
    if (!grid) return;

    var input = $('#regionFilter', root);
    var heroForm = $('#heroSearchForm', root);
    var heroInput = $('#heroSearch', root);
    var countEl = $('#regionCount', root);
    var emptyEl = $('#regionEmpty', root);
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
        var target = document.getElementById('regions');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  /* ---------- 지역 상세 페이지 (17개 시·도 공통) ---------- */
  var REGION_TABS = [
    { id: 'play-all', kind: 'play' },
    { id: 'free', kind: 'play', tier: 'free' },
    { id: 'under10k', kind: 'play', tier: 'under10k' },
    { id: 'over10k', kind: 'play', tier: 'over10k' },
    { id: 'medical', kind: 'medical' },
    { id: 'prices', kind: 'prices' }
  ];
  var TAB_MAP = {};
  var TAB_ORDER = [];
  REGION_TABS.forEach(function (t) { TAB_MAP[t.id] = t; TAB_ORDER.push(t.id); });

  function createRegionController(root) {
    root = root || document;

    var tabsEl = $('#tabbar', root);
    var tabBtns = tabsEl ? $$('.tab', tabsEl) : [];
    var panel = $('#panel', root);
    var resultArea = $('#resultArea', root);
    var searchInput = $('#itemSearch', root);
    var chipsEl = $('#filterChips', root);
    var countEl = $('#resultCount', root);
    var toolbar = $('#toolbar', root);
    var hashEnabled = document.body.getAttribute('data-page') === 'region';

    var data = null;
    var meta = null;
    var state = { tab: 'play-all', tier: 'all', kind: 'all', medical: 'all', price: 'all', query: '' };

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
        item.price, item.priceNote, item.target, item.kind, item.tier,
        tier ? tier.label : '', (item.tags || []).join(' '),
        (item.features || []).join(' '), sval(item.note), sval(item.source), item.phone
      ].join(' '));
    }

    function medHay(item) {
      return normalize([
        item.name, item.type, item.district, item.address, item.hours,
        item.price, item.priceNote, item.target, item.category,
        (item.tags || []).join(' '), (item.features || []).join(' '), sval(item.note), sval(item.source), item.phone
      ].join(' '));
    }

    function priceHay(item, groupLabel) {
      return normalize([item.name, item.district, item.target, item.feature, item.hours, sval(item.source), groupLabel].join(' '));
    }

    /* ----- 헤더 정보 채우기 ----- */
    function fillHeader() {
      if (!meta || !data) return;
      setText('#regionEyebrow', meta.group + ' · ' + meta.fullName);
      setText('#regionTitle', meta.name + ' 육아 생활정보');
      setText('#regionDesc', meta.name + '에서 아이와 나들이 나서기 전에 확인해 보세요. 놀이터·키즈카페를 무료·1만원 이하·1만원 초과 3단계로 나눴고, 소아과·야간/주말 병원·약국과 입장료·이용요금 비교도 함께 담았어요. 모든 항목은 공공데이터 출처·기준일을 표시했어요.');
      setText('#breadcrumbCurrent', meta.name);
      setText('#rewardsTitle', meta.name + ' 나들이 준비물 · 알뜰쇼핑');
      setText('#rewardsDesc', meta.name + ' 나들이 전에 챙기면 좋은 준비물을 알뜰쇼핑 카드로 모았어요. 카드의 href에 제휴 링크를 넣으면 바로 연결돼요.');

      var tabbar = $('#tabbar', root);
      if (tabbar) tabbar.setAttribute('aria-label', meta.name + ' 육아 정보 카테고리');
      var content = $('#regionContent', root);
      if (content) content.setAttribute('aria-label', meta.name + ' 상세 정보');
      var stats = $('#statChips', root);
      if (stats) stats.setAttribute('aria-label', meta.name + ' 페이지 구성');

      var c = data.counts || {};
      var statMap = {
        'stat-play': c.play, 'stat-free': c.free, 'stat-under10k': c.under10k,
        'stat-over10k': c.over10k, 'stat-medical': c.medical, 'stat-prices': c.prices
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
        document.title = meta.name + ' 육아 생활정보 — 무료·1만원 이하·1만원 초과 놀이터·키즈카페·소아과·약국 | 육아온';
      }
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
      } else if (tabDef.kind === 'medical') {
        var now = new Date();
        var openCount = (data.tabs.medical.items || []).filter(function (it) {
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
      badges += item.real
        ? '<span class="data-badge is-real">실제 공공데이터</span>'
        : '<span class="data-badge">시안 예시 데이터</span>';

      var statusHtml = '';
      if (opts.showStatus && item.schedule) statusHtml = hoursBoxHtml(item, opts.now);

      var facts = [
        item.address ? ['위치', item.address] : null,
        item.hours ? ['운영', item.hours] : null,
        item.target ? ['대상', item.target] : null,
        item.phone ? ['문의', item.phone] : null,
        item.source ? ['출처', sval(item.source)] : null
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

      return '<article class="info-card' + (isPlay ? ' is-play' : ' is-medical') + '">' +
        '<div class="info-card-head">' +
          '<div class="info-card-title">' +
            '<p class="info-meta">' + metaText + '</p>' +
            '<h3>' + esc(item.name) + '</h3>' +
            (isPlay && item.type ? '<p class="info-sub">' + esc(item.type) + '</p>' : '') +
          '</div>' +
          '<div class="badge-stack">' + badges + '</div>' +
        '</div>' +
        statusHtml +
        '<p class="price-line">' + esc(item.price) +
          (item.priceNote ? '<small>' + esc(item.priceNote) + '</small>' : '') +
        '</p>' +
        '<dl class="info-list">' + factsHtml + '</dl>' +
        (features ? '<ul class="feature-list">' + features + '</ul>' : '') +
        (item.note ? '<p class="card-note">' + esc(sval(item.note)) + '</p>' : '') +
        '<div class="tag-row">' + tags + '</div>' +
        '</article>';
    }

    /* ----- 놀이터·키즈카페 탭 (가격 3단 분류) ----- */
    function tierGuideHtml() {
      return '<p class="tier-guide">🎯 아이가 놀 수 있는 곳을 <strong>무료 · 1만원 이하 · 1만원 초과</strong> 3단계와 종류(공공 놀이터 · 일반 놀이터 · 실내 키즈카페 · 체험형 놀이공간)로 나눴어요. 모든 카드에 공공데이터 <strong>출처와 기준일</strong>을 표시했고(2026-12-20 확인), 요금·운영 정보는 방문 전 공식 안내를 한 번 더 확인하세요.</p>';
    }

    function renderPlay(tabDef, q) {
      var items = (data.tabs.play.items || []).filter(function (item) {
        if (tabDef.tier && item.tier !== tabDef.tier) return false;
        if (!tabDef.tier && state.tier !== 'all' && item.tier !== state.tier) return false;
        if (state.kind !== 'all' && item.kind !== state.kind) return false;
        return matchHay(playHay(item), q);
      });

      if (countEl) countEl.textContent = '결과 ' + items.length + '곳';

      if (!items.length) {
        resultArea.innerHTML = tierGuideHtml() + emptyStateHtml(data.tabs.play.emptyText);
        return;
      }

      resultArea.innerHTML = tierGuideHtml() +
        '<div class="card-grid">' +
        items.map(function (it) { return itemCardHtml(it, {}); }).join('') +
        '</div>';
    }

    /* ----- 소아과·병원·약국 탭 ----- */
    function renderMedical(tabDef, q) {
      var now = new Date();
      var items = (data.tabs.medical.items || []).filter(function (item) {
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
      if (countEl) countEl.textContent = '결과 ' + items.length + '곳 · ' + nowText + ' 기준';

      var guide = '<p class="status-time">🕒 지금 시각 <strong>' + esc(nowText) +
        '</strong> 기준 운영 상태예요. 실제 운영·휴진·공휴일 시간은 방문 전 공식 안내를 꼭 확인하세요.</p>';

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
              var tone = s.id === 'large' ? 'tone-coral' : 'tone-mint';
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
        var filterOk = state.price === 'all' || item.group === state.price;
        return filterOk && matchHay(priceHay(item, item.groupLabel), q);
      });

      if (countEl) countEl.textContent = '결과 ' + rows.length + '곳';

      var tableHtml;
      if (!rows.length) {
        tableHtml = emptyStateHtml(tab.emptyText);
      } else {
        tableHtml = '' +
          '<div class="table-scroll" tabindex="0" role="region" aria-label="입장료·이용요금 비교표 (가로로 스크롤할 수 있어요)">' +
            '<table class="price-table">' +
              '<caption>표가 잘리면 좌우로 스크롤해 주세요 · 공공데이터에 공개된 공식 요금이며 방문 전 공식 홈페이지에서 확인하세요.</caption>' +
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
                  var isLarge = it.group === 'large';
                  return '' +
                    '<tr>' +
                      '<td><span class="type-badge ' + (isLarge ? 'tone-coral' : 'tone-mint') + '">' + (isLarge ? '1만원 초과' : '1만원 이하') + '</span></td>' +
                      '<td class="cell-name"><strong>' + esc(it.name) + '</strong><small>' + esc(it.district) + ' · ' + esc(it.target) + '</small><small>' + esc(sval(it.source)) + '</small></td>' +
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
        renderChips();
        renderResults();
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
        if (!event.target.closest || !event.target.closest('#resetFilter')) return;
        state.tier = 'all';
        state.kind = 'all';
        state.medical = 'all';
        state.price = 'all';
        state.query = '';
        if (searchInput) searchInput.value = '';
        renderChips();
        renderResults();
      });
    }

    function scrollToToolbar() {
      if (!toolbar) return;
      var top = toolbar.getBoundingClientRect().top + window.pageYOffset - 150;
      if (window.pageYOffset > top) window.scrollTo({ top: top, behavior: 'smooth' });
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
      if (!h) return null;
      if (h === 'public') return { tab: 'play-all', kind: '공공 놀이터' };
      if (h === 'playground') return { tab: 'play-all', kind: '일반 놀이터' };
      if (h === 'play') return { tab: 'play-all' };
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

    /* ----- 지역 데이터 불러오기 ----- */
    function load(regionId) {
      var store = window.YookaonData;
      var nextMeta = store && store.getMeta(regionId);
      var nextData = store && store.getRegion(regionId);

      if (!nextMeta || !nextData) {
        meta = null;
        data = null;
        if (resultArea) {
          var backHref = hashEnabled ? '../index.html' : '#hub';
          resultArea.innerHTML = '<div class="empty-state">' +
            '<span aria-hidden="true">🧭</span>' +
            '<strong>지역 페이지를 찾을 수 없어요</strong>' +
            '<p>요청한 지역(' + esc(regionId || '') + ')을 찾지 못했어요. 전국 허브에서 다시 골라 주세요.</p>' +
            '<a class="btn btn-outline" href="' + backHref + '" data-nav-back>전국 허브로 가기</a>' +
            '</div>';
          if (countEl) countEl.textContent = '';
        }
        return false;
      }

      meta = nextMeta;
      data = nextData;
      fillHeader();

      var initial = hashEnabled ? resolveHash(window.location.hash) : null;
      if (initial) activateTab(initial.tab, { silent: true, kind: initial.kind });
      else activateTab('play-all', { silent: true });
      return true;
    }

    return {
      load: load,
      activateTab: activateTab,
      getState: function () { return state; },
      getData: function () { return data; }
    };
  }

  /* ---------- 시작 ---------- */
  function init() {
    initPlaceholderLinks();

    var page = document.body.getAttribute('data-page');
    var regionRoot = document.getElementById('view-region');
    var controller = null;

    if (page === 'region' || regionRoot) {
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
      loadRegion: function (id) { return controller ? controller.load(id) : null; },
      getOpenStatus: getOpenStatus,
      getController: function () { return controller; }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
