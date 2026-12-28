/* ==========================================================================
   🎁 고향사랑기부제 — 위기브 · 신한 SOL페이 · 웰로 비교 데이터 (2026-12-29 기준)
   --------------------------------------------------------------------------
   · 외부로 바로 튕기지 않고 /money/#tax 에서 비교 표를 먼저 보여 준다.
   · 공식 링크는 각 플랫폼 카드 맨 끝 "공식 페이지로 이동 →" 버튼만.
   · 제휴·제공 링크 없음. 기간·조건은 "~12/31" · 조기 종료 가능.
   · 새 시즌 데이터로 갱신할 때는 이 파일만 교체하면 /money/#tax 가 다시 그린다.
   ========================================================================== */
window.DONATION_TAX = {
  updatedAt: '2026-12-29',
  deadline: '12/31 23:30',
  deadlineNote: '자정(24:00)이 아닌 23:30 결제 마감! 예산 소진 시 조기 종료될 수 있어요.',
  taxCredit: [
    { amount: '10만 원 기부', result: '13만 원', detail: '세액공제 100% + 답례품 3만' },
    { amount: '20만 원 기부', result: '20.4만 원', detail: '10만 초과~20만 44% 구간' },
    { amount: '맞벌이 각 10만', result: '26만 원', detail: '각자 10만 원씩 기부가 유리' }
  ],
  platforms: [
    {
      id: 'wegive',
      name: '위기브',
      sub: '지자체별 추가 혜택',
      period: '~12/31 · 조기 종료 가능',
      col1: '지자체 · 경로',
      col2: '추가 혜택',
      rows: [
        { where: '전남광주 광산구 · 동구 · 남구\n경북 영주시 · 서울 은평구', tag: '전원', benefit: 'N페이 2만 원', total: '총 15만 원' },
        { where: '충남 논산시', tag: '전원', benefit: 'N페이 1만 원', total: '총 14만 원' },
        { where: '강원 영월군', tag: '전원', benefit: '영월지역화폐 3만 원 선택 시 +5,000원', total: '' },
        { where: '대전 중구', tag: '선착순', benefit: '성심당 모바일 상품권 + N페이 2만 원', total: '' },
        { where: '엘포인트 경유 → 전남광주 동구', tag: '전원', benefit: '롯데리아 한우불고기 1+1', total: '' },
        { where: '충남 서천군', tag: '증량', benefit: '서천김 1박스 증량 등 답례품 증량', total: '' }
      ],
      note: '이벤트 페이지에서 <b>적용하기</b> 후 결제해야 적용돼요.',
      url: 'https://jg-dong.wegive.co.kr/wezine/detail/2511',
      source: '위기브'
    },
    {
      id: 'shinhan',
      name: '신한 SOL페이 × 위기브',
      sub: '마이신한포인트 추가',
      period: '~12/31',
      col1: '지역 · 기부금',
      col2: '추가 혜택',
      rows: [
        { where: '전남광주 남구 · 10만 원', tag: '전원', benefit: '마이신한포인트 2만P', total: '총 15만 원' },
        { where: '타 지역 · 10만~20만 원', tag: '룰렛', benefit: '기부금 10% (최대 2만P) + 100% 당첨 룰렛', total: '' }
      ],
      note: '<b>신한 SOL페이 → 쇼핑혜택 → 고향사랑기부</b> 경유 필수!',
      url: 'https://www.shinhancard.com/pconts/html/benefit/event/2014671_2239.html',
      source: '신한카드'
    },
    {
      id: 'wello',
      name: '웰로 (Wello)',
      sub: '신규 카드 · 지자체 혜택',
      period: '~12/31',
      col1: '조건 · 지역',
      col2: '추가 혜택',
      rows: [
        { where: 'KB국민 체크카드(노리2)\n신규발급 후 10만 원 기부', tag: '신규 한정', benefit: '3만 원 캐시백', total: '총 16만 원' },
        { where: '제주도', tag: '선착순', benefit: '매일 선착순 700명 웰포인트 1만 원 (N페이 전환 가능) + 탐나는 제주패스', total: '' },
        { where: '완도군', tag: '선착순', benefit: '춘식이 캐릭터 굿즈(2만 원 상당) 또는 웰포인트 선택', total: '' }
      ],
      note: '노리2 캐시백은 <b>신규발급 한정</b>이에요.',
      url: 'https://www.welfarehello.com/donation/finance-benefits/01a1d2ba-022b-76ff-8947-b5044aa8cabc',
      source: '웰로'
    }
  ],
  cautions: [
    '<b>주민등록상 주소지(광역·기초) 제외 지역</b>만 기부할 수 있어요.',
    '<b>반드시 각 앱/이벤트 페이지 경유 후 결제!</b> 바로 결제하면 추가 혜택이 빠져요.'
  ]
};
