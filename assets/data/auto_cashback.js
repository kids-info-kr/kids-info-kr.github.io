/* ==========================================================================
   🚘 신차 오토캐시백 비교 데이터 (2026-12-28 공개 비교 기준)
   --------------------------------------------------------------------------
   · rate = 카드사·결제 경로별 신차 구매 캐시백률(%). 5,000만 원 일시불 기준.
   · 금액은 차값 선택(3,000만·4,000만·5,000만·7,000만 원)에 따라 화면에서 자동 계산.
   · 제휴·제공 링크 없음. 카드 발급 캐시백과 중복 불가·월별 캐시백률 변동.
   · 새 데이터로 갱신할 때는 이 파일만 교체하면 /money/#car 가 다시 그린다.
   ========================================================================== */
window.AUTO_CASHBACK = {
  updatedAt: '2026-12-28',
  prices: [3000, 4000, 5000, 7000],
  defaultPrice: 5000,
  companies: [
    {
      id: 'lotte', name: '롯데카드',
      channels: [
        { id: 'chawang', name: '차왕', rate: 2.1 },
        { id: 'naver', name: '네이버페이', rate: 2.0 },
        { id: 'kakao', name: '카카오페이', rate: 2.0 },
        { id: 'chasam', name: '차삼', rate: 2.0 },
        { id: 'chadap', name: '차답', rate: 1.9 },
        { id: 'kadong', name: '카동', rate: 1.8 },
        { id: 'getcha', name: '겟차', rate: 2.0 },
        { id: 'direct', name: '다이렉트', rate: 1.4 }
      ]
    },
    {
      id: 'kb', name: 'KB국민카드',
      channels: [
        { id: 'chadap', name: '차답', rate: 1.8 },
        { id: 'chawang', name: '차왕', rate: 1.6 },
        { id: 'chais', name: '차이스', rate: 1.6 },
        { id: 'naver', name: '네이버페이', rate: 1.4 },
        { id: 'kakao', name: '카카오페이', rate: 1.4 },
        { id: 'direct', name: '다이렉트', rate: 1.3 }
      ]
    },
    {
      id: 'hana', name: '하나카드',
      channels: [
        { id: 'naver', name: '네이버페이', rate: 1.8 },
        { id: 'kakao', name: '카카오페이', rate: 1.8 },
        { id: 'chasam', name: '차삼', rate: 1.8 },
        { id: 'getcha', name: '겟차', rate: 1.8 },
        { id: 'chawang', name: '차왕', rate: 1.7 },
        { id: 'direct', name: '다이렉트', rate: 1.7 },
        { id: 'kadong', name: '카동', rate: 1.6 },
        { id: 'chadap', name: '차답', rate: 1.5 }
      ]
    },
    {
      id: 'woori', name: '우리카드',
      channels: [
        { id: 'naver', name: '네이버페이', rate: 1.7 },
        { id: 'kakao', name: '카카오페이', rate: 1.7 },
        { id: 'chawang', name: '차왕', rate: 1.6 },
        { id: 'chasam', name: '차삼', rate: 1.6 },
        { id: 'chadap', name: '차답', rate: 1.6 },
        { id: 'chais', name: '차이스', rate: 1.6 },
        { id: 'kadong', name: '카동', rate: 1.5 },
        { id: 'direct', name: '다이렉트', rate: 1.3 }
      ]
    },
    {
      id: 'shinhan', name: '신한카드',
      channels: [
        { id: 'chais', name: '차이스', rate: 1.6 },
        { id: 'chadap', name: '차답', rate: 1.1 },
        { id: 'chawang', name: '차왕', rate: 1.0 },
        { id: 'chasam', name: '차삼', rate: 1.0 },
        { id: 'kadong', name: '카동', rate: 0.9 },
        { id: 'direct', name: '다이렉트', rate: 0.6 }
      ]
    },
    {
      id: 'nh', name: 'NH농협카드',
      note: '상품별 1.5% 안내 별도 표기',
      channels: [
        { id: 'direct', name: '다이렉트', rate: 1.2 }
      ]
    },
    {
      id: 'samsung', name: '삼성카드',
      channels: [
        { id: 'naver', name: '네이버페이', rate: 1.1 },
        { id: 'kakao', name: '카카오페이', rate: 1.1 },
        { id: 'chawang', name: '차왕', rate: 1.0 },
        { id: 'chasam', name: '차삼', rate: 1.0 },
        { id: 'direct', name: '다이렉트', rate: 1.0 },
        { id: 'getcha', name: '겟차', rate: 1.0 }
      ]
    }
  ],
  cautions: [
    '벤츠·테슬라·폴스타·BYD 등 일부 브랜드 제외',
    '카드 발급 캐시백과 중복 불가 · 별도 결제 조건 확인',
    '사전 신청 필수 · 월별 캐시백률 변동'
  ],
  disclaimer: '※ 2026-12-28 공개 비교 자료 기준 정보 제공용이며 제휴·가입 권유 목적이 아닙니다. 실제 캐시백률·적용 차종·결제 조건은 각 카드사 공식 이벤트 페이지에서 확인하세요.'
};
