/* ==========================================================================
   🏦 파킹통장 금리 비교 데이터 (2026-12-28 공개 공시 기준 검증 완료)
   --------------------------------------------------------------------------
   · maxRate = 세전 연이율(최고금리) · effective = 1,000만 원 예치 시 실효금리(%)
     (한도까지는 최고금리, 한도 초과분은 기본금리 기준)
   · recommendations = 예치금액별 추천 (대표 10종 기준 · 세전 연이자)
   · 제휴·제공 링크 없음. 금리·우대조건은 변동될 수 있음.
   · 새 공시 데이터로 갱신할 때는 이 파일만 교체하면 /money/#rate 가 다시 그린다.
   ========================================================================== */
window.PARKING_RATES = {
  updatedAt: '2026-12-28',
  trap: '8%라도 한도 30만 원이면 1,000만 원 실효금리는 2.55%!',
  trapDetail: '한도까지는 최고금리, 한도 초과분은 기본금리 — 내가 넣을 금액 기준 실효금리로 비교하세요.',
  recommendations: [
    { deposit: '30만 원', productId: 'kb-pangpang-mini', name: 'KB팡팡mini', bank: 'KB저축은행', rate: 8.00, annual: 24000 },
    { deposit: '100만 원', productId: 'kyobo-sbi-living', name: '생활파킹통장', bank: '교보SBI저축은행', rate: 7.70, annual: 77000 },
    { deposit: '500만 원', productId: 'hb-haruplus', name: 'HB하루플러스통장', bank: 'HB저축은행', rate: 4.20, annual: 210000 },
    { deposit: '1,000만 원', productId: 'hb-haruplus', name: 'HB하루플러스통장', bank: 'HB저축은행', rate: 4.10, annual: 410000 }
  ],
  recoNote: '목돈(1억~2억 원)은 대신저축은행 더드리고 입출금통장 3.40% · 우대조건 없음',
  products: [
    { id: 'kb-pangpang-mini', bank: 'KB저축은행', name: 'KB팡팡mini', maxRate: 8.00, limit: '30만 원', effective: 2.55, condition: '30만 원 한도', tags: [] },
    { id: 'kyobo-sbi-living', bank: '교보SBI저축은행', name: '생활파킹통장', maxRate: 7.70, limit: '200만 원', effective: 2.90, condition: '200만 원 한도', tags: [] },
    { id: 'kjbank-daily-wa', bank: '광주은행', name: '매일이자Wa파킹통장', maxRate: 7.00, limit: '30만 원', effective: 2.63, condition: '30만 원 한도', tags: ['1금융'] },
    { id: 'ok-okjjantek-2', bank: 'OK저축은행', name: 'OK짠테크통장Ⅱ', maxRate: 7.00, limit: '50만 원', effective: 2.66, condition: '50만 원 한도', tags: [] },
    { id: 'hb-haruplus', bank: 'HB저축은행', name: 'HB하루플러스통장', maxRate: 5.00, limit: '100만 원', effective: 4.10, condition: '100만 원까지 5.00% · 100~1,000만 원 4.00%', tags: ['실효 1위'], best: true },
    { id: 'daol-fi-ssamjidon-3', bank: '다올저축은행', name: 'Fi 쌈짓돈Ⅲ', maxRate: 5.00, limit: '100만 원', effective: 3.65, condition: '100만 원 한도', tags: ['우대조건 없음'] },
    { id: 'moa-e-moa', bank: '모아저축은행', name: 'e-모아 파킹통장', maxRate: 4.00, limit: '100만 원', effective: 3.55, condition: '100만 원 한도', tags: [] },
    { id: 'woori-monimo', bank: '우리은행', name: '모니모 우리 매일이자통장', maxRate: 4.00, limit: '300만 원', effective: null, condition: '300만 원 한도 · 초과분은 기본금리', tags: ['1금융'] },
    { id: 'woori-npay', bank: '우리은행', name: 'Npay 머니 우리통장', maxRate: 4.00, limit: '200만 원', effective: null, condition: '200만 원 한도 · 초과분은 기본금리', tags: ['1금융'] },
    { id: 'daishin-deodeurigo', bank: '대신저축은행', name: '더드리고 입출금통장', maxRate: 3.40, limit: '2억 원', effective: 3.40, condition: '2억 원 한도 · 목돈용', tags: ['우대조건 없음'] }
  ],
  disclaimer: '※ 2026년 12월 공개 공시 참고용이며 금리·우대조건은 변동될 수 있습니다. 예금자보호 1인당 1억 원 한도 확인.'
};
