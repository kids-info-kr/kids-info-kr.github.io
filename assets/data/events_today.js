/* ==========================================================================
   오늘 뭐하고 놀지? — 🎁 오늘의 할인·행사 데이터 (2026-12-29 KST 확인)
   --------------------------------------------------------------------------
   · events/index.html 이 읽어서 endDate < 오늘(KST) 인 항목은 자동으로 숨긴다.
   · 각 항목: id · brand · cat(bakery|food|mart|fuel|membership|benefit) · title
              condition(핵심 조건 1~2줄) · startDate · endDate(YYYY-MM-DD)
              where(참여 채널 강조: 앱·매장·홈페이지 등) · url(공식 또는 보도 출처) · source(출처 이름)
   · 기간·조건은 행사 진행처 사정으로 바뀔 수 있다. 새로 확인한 날짜는
     updatedAt 을 바꾸고, 끝난 행사는 지우지 말고 새 행사를 더한다(자동 숨김).
   ========================================================================== */
window.EVENTS_TODAY = {
  updatedAt: '2026-12-29',
  items: [
    /* ── ☕ 카페·디저트 ───────────────────────────────────────────── */
    {
      id: 'starbucks-npay',
      brand: '스타벅스',
      cat: 'bakery',
      title: '네이버페이 연말 혜택 — 음료 20% 할인 + 20% 적립',
      condition: '제조음료 20% 쿠폰 + Npay 머니·포인트 QR 8천원↑ 20% 적립(최대 2천) · 매장 POS만 · 1인 1회',
      startDate: '2026-12-11',
      endDate: '2026-12-31',
      where: "🏪 매장 POS · 네이버페이 QR",
      url: 'https://mkt.naver.com/event/mo/starbucksevent',
      source: '네이버페이·스타벅스'
    },
    {
      id: 'starbucks-kakaopay-1plus1',
      brand: '스타벅스',
      cat: 'bakery',
      title: '블랙 글레이즈드 라떼 1+1 (카카오페이 쿠폰)',
      condition: '동일 사이즈 2잔 주문 시 1잔 무료(톨 6,700원→1잔당 3,350원) · 카카오페이 앱 쿠폰 선착순 · 매장 POS 직접 주문만 · 사이렌 오더 제외 · 1인 1회',
      startDate: '2026-12-21',
      endDate: '2026-12-30',
      where: "🏪 매장 POS · 📱 카카오페이 앱 쿠폰",
      url: 'https://gauntlet.kakaopay.com/promotion/starbucks_2612offline',
      source: '카카오페이·스타벅스'
    },
    {
      id: 'mega-winter-300',
      brand: '메가MGC커피',
      cat: 'bakery',
      title: '겨울 신메뉴 7종 단품 300원 할인',
      condition: '딸기라떼 3,400원 · 꿀홍삼차 3,600원 · 컵어묵탕 3,000원 · 호떡모찌 베이글 2,200원 등 7종 · 키오스크·메가오더만',
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      where: "🏪 매장 키오스크 · 📱 메가오더",
      url: 'https://www.fnnews.com/news/202612100851393852',
      source: '메가MGC커피 발표'
    },
    {
      id: 'mega-yogiyo-1900',
      brand: '메가MGC커피',
      cat: 'bakery',
      title: '요기요 포장 1,900원 할인 — 아이스 아메리카노 100원',
      condition: '2,000원 이상 주문 시 1,900원 할인 · 토스 앱 미니앱 "요기요 포장" 쿠폰 · 토스페이 결제 · 매일 오전 8시 선착순',
      startDate: '2026-12-21',
      endDate: '2026-12-31',
      where: "📱 토스 앱 미니앱 '요기요 포장' · 토스페이",
      url: 'https://franchideal.com/events/mega-coffee-date-tbd-%EB%A9%94%EA%B0%80mgc%EC%BB%A4%ED%94%BC-x-%EC%9A%94%EA%B8%B0%EC%9A%94-ice-%EC%95%84%EB%A9%94%EB%A6%AC%EC%B9%B4%EB%85%B8-1-900%EC%9B%90-%ED%95%A0%EC%9D%B8-event',
      source: '메가MGC커피·요기요'
    },
    {
      id: 'mega-kakaopay-first-100',
      brand: '메가MGC커피',
      cat: 'bakery',
      title: '카카오페이 12월 첫 결제 100원 딜 (타겟)',
      condition: '카카오페이로 12월 첫 결제 대상자 한정 · 100원 쿠폰 1장(메가·컴포즈·빽다방 중 1곳) · 카카오페이 앱 하단 결제 탭에서 대상 여부 확인 · 매장 결제 · 조기 종료 가능',
      startDate: '2026-12-28',
      endDate: '2026-12-31',
      where: "📱 카카오페이 앱 결제 · 매장",
      url: 'https://link.kakaopay.com/__/auWAjbm',
      source: '카카오페이'
    },
    {
      id: 'compose-kakaopay-first-100',
      brand: '컴포즈커피',
      cat: 'bakery',
      title: '카카오페이 12월 첫 결제 100원 딜 (타겟)',
      condition: '카카오페이로 12월 첫 결제 대상자 한정 · 100원 쿠폰 1장(메가·컴포즈·빽다방 중 1곳) · 카카오페이 앱 하단 결제 탭에서 대상 여부 확인 · 매장 결제 · 조기 종료 가능',
      startDate: '2026-12-28',
      endDate: '2026-12-31',
      where: "📱 카카오페이 앱 결제 · 매장",
      url: 'https://link.kakaopay.com/__/nqtoX2N',
      source: '카카오페이'
    },
    {
      id: 'compose-yellow-holiday',
      brand: '컴포즈커피',
      cat: 'bakery',
      title: 'Yellow Holiday 세트 4종 500원 할인',
      condition: '뱅쇼·카페라떼·토피넛 라떼·토피넛 카페라떼 세트 · 앱오더·키오스크·매장 POS만 · 배달앱 제외',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "📱 컴포즈 앱오더·키오스크·매장",
      url: 'https://composecoffee.co.kr/event',
      source: '컴포즈커피 공식'
    },
    {
      id: 'br-31day-preorder',
      brand: '배스킨라빈스',
      cat: 'bakery',
      title: '31데이 사전예약 — 패밀리→하프갤론 사이즈업·버라이어티 6팩 31%',
      condition: '사전예약 픽업 주문 · 패밀리 33,900→27,900원(하프갤론) · 버라이어티 6팩 25,800→17,800원 · 픽업 12/31 · 결제금액 5% 해피포인트 적립 · 타 할인 중복 불가 · 일부 점포 제외',
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      where: "📱 해피오더·배스킨라빈스 앱 사전예약 → 매장 픽업",
      url: 'https://www.baskinrobbins.co.kr/play/event/view.php?category=ALL&seq=684',
      source: '배스킨라빈스 공식'
    },
    {
      id: 'br-diy-mochi',
      brand: '배스킨라빈스',
      cat: 'bakery',
      title: 'DIY 모찌 플레이 파티 사전예약 5천원 OFF',
      condition: '정가 28,000원→사전예약 23,000원 · 싱글레귤러 2+주니어 2스쿱·모찌피 4장·카다이프·팝핑캔디·데코펜 구성 · 픽업 12/31~1/3 · 결제금액 1% 해피포인트 · 타 할인 중복 불가 · 일부 점포 제외',
      startDate: '2026-12-23',
      endDate: '2026-12-30',
      where: "📱 해피오더·배스킨라빈스 앱 사전예약 → 매장 픽업",
      url: 'https://www.baskinrobbins.co.kr/play/event/view.php?category=ALL&seq=681',
      source: '배스킨라빈스 공식'
    },
    {
      id: 'br-adieu-2026-50',
      brand: '배스킨라빈스',
      cat: 'bakery',
      title: '아듀 2026! 전제품 50% OFF',
      condition: '해피포인트 앱 매일 오전 10시 선착순 쿠폰 발급 · ID당 기간 내 1회 · 매장 구매 시 전제품 50% OFF(1만원 이상 구매 시 최대 1만원 할인) · 쿠폰 사용 기한 12/30(수) · 해당 일 쿠폰 소진 시 발급 종료',
      startDate: '2026-12-28',
      endDate: '2026-12-29',
      where: "📱 해피포인트 앱 쿠폰 → 🏪 매장 구매",
      url: 'https://www.baskinrobbins.co.kr/play/event/view.php?seq=685',
      source: '배스킨라빈스 공식'
    },
    {
      id: 'br-npay-flavmvp',
      brand: '배스킨라빈스',
      cat: 'bakery',
      title: 'N.Pay FlavMVP — 패밀리 6,000원 할인',
      condition: '2026 베스트 플레이버 3종(길리안 헤이즐넛 프랄린·두바이에서 온 엄마는 외계인·민트초코봉봉) 중 1개 이상 담은 패밀리(27,900원) · 네이버페이 QR(머니·포인트·카드) 전액 결제 시 6,000원 할인 / 그 외 결제 2,000원 할인 · 계정당 기간 내 3회 · 복합결제·타 쿠폰·제휴할인 중복 불가 · 해당 맛 품절 시 적용 불가 · 일부 매장 제외 · 예산 소진 시 조기 마감',
      startDate: '2026-12-28',
      endDate: '2026-12-30',
      where: "🏪 매장 현장결제 · 📱 네이버페이 QR(머니·포인트·카드)",
      url: 'https://www.baskinrobbins.co.kr/play/event/view.php?category=ALL&seq=682',
      source: '배스킨라빈스 공식'
    },
    {
      id: 'starbucks-sweet-delights',
      brand: '스타벅스',
      cat: 'bakery',
      title: '스위트 딜라이츠 — 앱 온라인 스토어 푸드 10~15% 할인',
      condition: '베이컨 치즈 프렌치 토스트·바비큐 치킨 치즈 치아바타 10% · 파베 초콜릿 세트 15% · 티라미수 롤케이크 10% · 2만원↑ 6% 장바구니 쿠폰(최대 3천원) · 앱 온라인 스토어만(매장 카운터 제외)',
      startDate: '2026-12-17',
      endDate: '2026-12-31',
      where: "📱 스타벅스 앱 온라인 스토어",
      url: 'https://www.shinsegaegroupnewsroom.com/sweet-delights-special-exhibition/',
      source: '스타벅스 공식'
    },

    /* ── 🍔 외식 ──────────────────────────────────────────────────── */
    {
      id: 'mcd-lucky-burger',
      brand: '맥도날드',
      cat: 'food',
      title: '행운버거 골드·골드 스페셜 출시 (+컬리 후라이·골드 맥피즈)',
      condition: '행운버거 골드(갈릭 소스)·골드 스페셜(해시브라운 추가) · 1개당 100원 기부 · 골드 스페셜팩(카리나 포토카드 3종) 12/28 10:30~소진 시 · 버거 10:30~새벽 4시 · 골드 맥피즈 24시간 · 양주휴게소 제외 · 종료일 미정(매장별 소진 시)',
      startDate: '2026-12-28',
      endDate: '2027-01-31',
      where: "🏪 매장 카운터·키오스크·맥드라이브 · 📱 M오더·딜리버리(스페셜팩 제외)",
      url: 'https://www.mcdonalds.co.kr/kor/promotion/detail/5BC9C7',
      source: '맥도날드 공식'
    },
    {
      id: 'bk-2for-6000',
      brand: '버거킹',
      cat: 'food',
      title: '햄버거 2개 6,000원 · 7,000원 (2FOR)',
      condition: '와퍼주니어·불고기와퍼주니어 2개 6,000원 / 콰트로치즈와퍼주니어·롱치킨버거 2개 7,000원 · 세트 +3,000원 · 1인 5개 · 배달·예약·45개 매장 제외',
      startDate: '2026-12-21',
      endDate: '2027-01-05',
      where: "🏪 매장 방문 주문 전용",
      url: 'https://www.burgerking.co.kr/event/ongoing/',
      source: '버거킹 공식'
    },
    {
      id: 'bk-kakao-3pack',
      brand: '버거킹',
      cat: 'food',
      title: '카카오톡 선물하기 3인팩 4종 약 24~25% 할인',
      condition: '3인용 버거팩 4종 25,000·26,300·26,500·27,000원(사이드 2종+콜라 3잔) · 사용기한 구매일부터 366일 · 모바일 금액권 5% 할인(2만→1.9만·3만→2.85만·5만→4.75만원)은 12/27까지',
      startDate: '2026-12-21',
      endDate: '2027-01-03',
      where: "💬 카카오톡 선물하기",
      url: 'https://www.segye.com/newsView/20261226501452',
      source: '버거킹·세계일보'
    },
    {
      id: 'lotteria-dec-coupon',
      brand: '롯데리아',
      cat: 'food',
      title: '12월 이달의 쿠폰 10종 최대 40%',
      condition: '롯데잇츠 앱 다운로드 — 핫크리스피치킨버거 5,500원 · 2인팩 12,800원 · 배달 제외 · 1인 1회',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "📱 롯데잇츠 앱 쿠폰",
      url: 'https://www.lotteeatz.com',
      source: '롯데잇츠'
    },
    {
      id: 'kfc-hotwing-990',
      brand: 'KFC',
      cat: 'food',
      title: '핫윙버켓 6조각 5,900원 (1조각 990원꼴)',
      condition: '매장·징거벨오더 5,900원 · 앱 딜리버리·홈페이지 6,900원 · 낱개 판매 불가 · 타 쿠폰 중복 불가 · 에버랜드 등 일부 매장 제외',
      startDate: '2026-12-08',
      endDate: '2027-01-04',
      where: "🏪 매장 · 📱 징거벨오더(앱) · 딜리버리",
      url: 'https://www.kfckorea.com/promotion/promotionList/detail/1139',
      source: 'KFC 공식'
    },
    {
      id: 'kfc-members-chickenweek-dec',
      brand: 'KFC',
      cat: 'food',
      title: '12월 멤버스 올데이 치킨위크 — 통다리 1+1',
      condition: 'KFC 멤버십 회원 · 핫크리스피·갓양념·갓쏘이 통다리 1+1 · BEST 세트(1+1+에그타르트·버터비스켓·프렌치프라이M) · 소스 4종 할인 · 1회 메뉴당 20개 · 타 프로모션·쿠폰 중복 불가 · 배달비 4,000원 별도 · 일부 매장 제외',
      startDate: '2026-12-28',
      endDate: '2027-01-03',
      where: "🏪 매장 키오스크(멤버십 인증) · 📱 징거벨 앱 · 🛵 딜리버리 · 홈페이지",
      url: 'https://www.kfckorea.com/promotion/promotionList/detail/1145',
      source: 'KFC 공식'
    },
    {
      id: 'pizzahut-santa-gift',
      brand: '피자헛',
      cat: 'food',
      title: '산타의 선물 세트 2종 — 포장 3만8,800원·3만9,800원',
      condition: '메리 안.스.슈·메리 콰.치.슈 세트 · 포장 3만8,800·3만9,800원 / 배달 4만800·4만1,800원 · 한정판 접시+콜라 1.25L 증정 · 접시 소진 시 종료',
      startDate: '2026-12-18',
      endDate: '2026-12-31',
      where: "📱 피자헛 앱·홈페이지 · 🛵 배민·쿠팡이츠·요기요",
      url: 'https://www.newswire.co.kr/newsRead.php?no=1049827',
      source: '피자헛 발표'
    },
    {
      id: 'dominos-adieu-2026',
      brand: '도미노피자',
      cat: 'food',
      title: "'아듀 2026' 모든 피자 50% 할인",
      condition: '자사 앱 매니아 포장 주문 · ID당 1회 주문 시 최대 2판까지 · 12/26~28',
      startDate: '2026-12-26',
      endDate: '2026-12-28',
      where: "📱 도미노 앱 매니아 포장",
      url: 'https://www.news1.kr/industry/distribution/6396259',
      source: '도미노피자 발표'
    },
    {
      id: 'baemin-bbajjang',
      brand: '배달의민족',
      cat: 'food',
      title: '12월 배짱할인 — 반값딜·2,026원 딜',
      condition: '맥도날드 더블불고기버거·처갓집 반반치킨·노랑통닭 후라이드·노모어피자 50%(~12/31) · 12/28~30 노브랜드버거 그릴드 불고기 버거 세트 2,026원(선착순) · 매일 오늘의 핫딜 최대 30% · 배민 앱 선착순',
      startDate: '2026-12-14',
      endDate: '2026-12-31',
      where: "📱 배민 앱 선착순",
      url: 'https://www.dolmeori.com/deal/6c64aaaf-1604-41e1-9b00-bf06a00d2574',
      source: '배달의민족'
    },
    {
      id: 'coupang-eats-super-eats',
      brand: '쿠팡이츠',
      cat: 'food',
      title: '슈퍼이츠 페스티벌 — 최대 1만원 선착순 + 3,000~8,000원 쿠폰',
      condition: '와우회원 · 매일 오전·오후 1개 브랜드 선착순 최대 1만원 · 100% 당첨 3,000~8,000원 쿠폰(당일 사용) · 100여 브랜드 참여',
      startDate: '2026-12-14',
      endDate: '2027-01-03',
      where: "🛵 쿠팡이츠 앱 (와우회원)",
      url: 'https://news.coupang.com/archives/69732/',
      source: '쿠팡이츠 공식'
    },
    {
      id: 'momstouch-peachset-5000',
      brand: '맘스터치',
      cat: 'food',
      title: '맘스피자 피치세트 5,000원 할인',
      condition: '순살·뼈 M·L 4종 · 예) 뼈 M 25,000→20,000원 · 쿠폰 1매 중복 불가',
      startDate: '2026-11-20',
      endDate: '2026-12-31',
      where: "📱 맘스터치 앱 · 매장",
      url: 'https://yeseo13.tistory.com/62',
      source: 'YEPPI인사이트노트'
    },
    {
      id: 'momstouch-relay3-bigsaisunsal-9900',
      brand: '맘스터치',
      cat: 'food',
      title: '연말 릴레이 3차 — 빅싸이순살(R) 9,900원',
      condition: '12/28~31 예정 · 후라이드 레귤러 정가 12,900→9,900원 · 배달·앱·전화 제외',
      startDate: '2026-12-28',
      endDate: '2026-12-31',
      where: "🏪 매장 방문·포장 전용",
      url: 'https://www.wikitree.co.kr/articles/1185698',
      source: '위키트리'
    },

    {
      id: 'baemin-pay-plus-coupon',
      brand: '배달의민족',
      cat: 'food',
      title: '네이버페이·카카오페이·토스페이 더하기 할인 쿠폰',
      condition: '결제수단별 타겟 랜덤 할인(예: Npay 1,000~7,000원) · 조기 종료 가능 · 네이버페이 pay.naver.com 혜택 페이지, 카카오페이·토스페이는 각 페이 앱에서 확인',
      startDate: '2026-12-28',
      endDate: '2026-12-31',
      where: "📱 배민 앱 · 네이버페이/카카오페이/토스페이",
      url: 'https://pay.naver.com/benefit/payment/list?firstCategory=SEASONAL',
      source: '네이버페이·배달의민족'
    },

    /* ── 🛒 편의점·마트 ──────────────────────────────────────────── */
    {
      id: 'cu-plus-event',
      brand: 'CU',
      cat: 'mart',
      title: '12월 1+1·2+1 행사 1,500여 종',
      condition: '1+1 621종·2+1 924종 — 코카콜라 제로 1+1, 삼립 호빵 2+1 등 · 일부 점포 재고 상이',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "🏪 CU 매장",
      url: 'https://pyeondogam.com/promo/cu/',
      source: 'CU 공식 기준'
    },
    {
      id: 'cu-wine-festival',
      brand: 'CU',
      cat: 'mart',
      title: '12월 홈파티 와인 축제 — 270여 종 최대 72% 할인',
      condition: '중·고가 와인 70여 종 네이버페이 머니·포인트 30% 추가 · 음mmm! 22종 BC카드 40% 추가 · 디아블로 8종 2병↑ 병당 9,500원 · 포켓CU CU BAR 픽업',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "🏪 CU 매장 · 📱 포켓CU CU BAR · 네이버페이 · BC카드",
      url: 'https://www.yna.co.kr/view/AKR20261201033900030',
      source: 'CU·BGF리테일'
    },
    {
      id: 'cu-platter-40',
      brand: 'CU',
      cat: 'mart',
      title: '연말 안주 플래터·카나페 7종 40% 할인',
      condition: '포켓CU 멤버십 QR 스캔 후 BC·하나카드 결제 시 40% · 치즈 플래터 3종(싱글 10,900·더블 19,900·모둠 29,900원)은 자체 최대 3,000원 할인 · 법인·선불·기프트카드·간편결제 제외 · 예산 소진 시 조기 종료',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "🏪 CU 매장 · 📱 포켓CU QR · BC카드 · 하나카드",
      url: 'https://m.hanacard.co.kr/MKEVT1010M.web?EVN_SEQ=60682',
      source: 'CU·하나카드'
    },
    {
      id: 'gs25-wine-50',
      brand: 'GS25',
      cat: 'mart',
      title: '12월 와인 390여 종 최대 50% 할인',
      condition: "이달의 와인 23종 Npay 20% · '와인 장터' 100종 GS페이(삼성카드) 20% · 지정 상품·결제수단 적용",
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "🏪 GS25 매장 · GS페이·Npay",
      url: 'https://www.etoday.co.kr/news/view/2656856',
      source: 'GS25 발표'
    },
    {
      id: 'gs25-minicake-1plus1',
      brand: 'GS25',
      cat: 'mart',
      title: '크리스마스 미니케이크 4종 1+1 (BC·NH농협카드)',
      condition: '호빵맨 달콤고구마(4,900원)·짤랑이 단짠황치즈(4,900원)·본죽 초코케이크(3,900원) 등 4종 · BC·NH농협 개인카드 결제 시 1+1 · BC·선불·기프트카드·복합결제·간편결제 제외 · 일부 점포 제외',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "🏪 GS25 매장 · BC카드 · NH농협카드",
      url: 'https://card.nonghyup.com/servlet/IpCb2002R.act?EVT_CRT_SQNO=6634',
      source: 'NH농협카드·GS25'
    },
    {
      id: 'seven-global-dessert',
      brand: '세븐일레븐',
      cat: 'mart',
      title: '글로벌 디저트 7종 2개 이상 20% 할인',
      condition: '오하요브륄레밀크·생초코파이·토라쿠푸딩·오하요저지우유푸딩 등 7종 · 2개 이상 구매 시',
      startDate: '2026-12-14',
      endDate: '2026-12-31',
      where: "🏪 세븐일레븐 매장",
      url: 'https://www.newsis.com/view/NISX20261213_0003906574',
      source: '세븐일레븐 발표'
    },
    {
      id: 'seven-chicken-party',
      brand: '세븐일레븐',
      cat: 'mart',
      title: '크리스마스 치킨 홈파티 — 옛날통닭 8,900원',
      condition: '옛날통닭한마리 12,900→10,900원 · 세븐앱 당일픽업 8,900원 또는 매장 Npay 포인트·머니 20% 8,720원(중복 불가) · 즉석피자 전 품목 2,000원 할인',
      startDate: '2026-12-24',
      endDate: '2026-12-31',
      where: "🏪 세븐일레븐 매장 · 📱 세븐앱 당일픽업 · 네이버페이",
      url: 'https://www.yna.co.kr/view/AKR20261221017600030',
      source: '세븐일레븐 발표'
    },
    {
      id: 'seven-wine-festival',
      brand: '세븐일레븐',
      cat: 'mart',
      title: '스몰 럭셔리 와인대전 — 와인·위스키 173종 최대 40%',
      condition: '산타리타 트리플C 리미티드·글렌모렌지 12년(350ml) 2종 40%(45,500·49,900원) · 나머지 171종 20~30% · 지정 결제수단 · 하나카드 와인·샴페인 100종 최대 30% 즉시할인 별도',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "🏪 세븐일레븐 매장 · 토스페이 · 네이버페이 · 삼성·하나·우리·농협카드",
      url: 'https://www.etnews.com/20261216000080',
      source: '세븐일레븐·전자신문'
    },
    {
      id: 'seven-strawberry-smoothie',
      brand: '세븐일레븐',
      cat: 'mart',
      title: '딸기듬뿍스무디 출시 — 토스페이 40% 할인 1,800원',
      condition: '세븐셀렉트 딸기듬뿍스무디 150g(딸기 과육 110g·73.3%, 77㎉) 3,000원 → 토스페이 머니·계좌 결제 시 40% 할인 1,800원 · 월간 스무디 구독권 30% 할인·통신사 제휴 할인 별도 · 일부 매장 제외',
      startDate: '2026-12-28',
      endDate: '2027-01-31',
      where: "🏪 세븐일레븐 매장 · 📱 토스페이 머니·계좌 결제",
      url: 'https://view.asiae.co.kr/article/distribution/2026122807445423005',
      source: '세븐일레븐·아시아경제'
    },
    {
      id: 'emart-33rd-2',
      brand: '이마트',
      cat: 'mart',
      title: '창립 33주년 2차 할인행사',
      condition: '탄탄포크 삼겹살·목심 30% · 특선 홈파티 모둠회 89,800원 · 딸무크 25,980원+e머니 1,000원(~27일) · 28~30일 18~23시 타임특가 · 신세계포인트 적립 · 27일 휴무 점포 확인',
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      where: "🏪 이마트 매장 · 신세계포인트",
      url: 'https://www.yna.co.kr/view/AKR20261222171200030',
      source: '이마트 발표'
    },
    {
      id: 'lottemart-homeparty',
      brand: '롯데마트',
      cat: 'mart',
      title: '2026 연말 홈파티 최대 40% 할인',
      condition: 'L.POINT 회원 한우·미국산 스테이크 40% · 제주 GAP 감귤 9,990원 · 생연어 행사카드 40%',
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      where: "🏪 롯데마트 매장 · L.POINT 회원",
      url: 'https://www.newspim.com/news/view/20261224000083',
      source: '롯데마트 발표'
    },
    {
      id: 'homeplus-express-merry-berry',
      brand: '홈플러스 익스프레스',
      cat: 'mart',
      title: '메리 베리 홈파티 — 보리 먹인 돼지 삼겹살 1kg 반값 12,450원',
      condition: '캐나다산 보리 먹인 삼겹살·목심 1kg 24,900→12,450원(마이홈플러스 멤버특가) · 12Brix 맛난이사과 5~9입 8,900원 · 12/28 하루특가 사과 2kg 7,950원 · 대형마트 67곳은 임시휴업 중',
      startDate: '2026-12-23',
      endDate: '2026-12-29',
      where: "🏪 홈플러스 익스프레스 매장 · 📱 마이홈플러스 멤버",
      url: 'https://my.homeplus.co.kr/leaflet',
      source: '홈플러스 익스프레스 전단'
    },

    /* ── ⛽ 주유 ──────────────────────────────────────────────────── */
    {
      id: 'soil-50th-quiz',
      brand: 'S-OIL',
      cat: 'fuel',
      title: '창립 50주년 퀴즈 — 매일 선착순 5,000원 주유쿠폰',
      condition: 'MY S-OIL 보너스카드 회원 · 매일 낮 12시 퀴즈 선착순 4,000명 · 1인 1회 · 누적 10만원 주유 시 경품 응모',
      startDate: '2026-11-12',
      endDate: '2026-12-31',
      where: "📱 MY S-OIL 앱 · s-oilbonus.com",
      url: 'https://www.s-oil.com/relation/NewsView.aspx?BoardDataIndex=15630',
      source: 'S-OIL 공식'
    },
    {
      id: 'soil-taptap-30',
      brand: 'S-OIL',
      cat: 'fuel',
      title: '삼성 taptap DRIVE 리터당 30원 추가 할인',
      condition: 'S-OIL 주유소에서 대상 카드 결제 시 리터당 30원 결제일 할인(경유·등유는 휘발유 환산, LPG 제외) · 전월 30만원↑ · 월 주유금액 15만원까지',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "⛽ S-OIL 주유소 · 💳 삼성 taptap DRIVE 카드",
      url: 'https://cardtyranno.com/issuer-events-45e4ee95-7341-5b34-847a-37e94362b518',
      source: '삼성카드'
    },
    {
      id: 'gs-caltex-card-5',
      brand: 'GS칼텍스',
      cat: 'fuel',
      title: '에너지플러스 현대카드 추가 5% 청구할인',
      condition: '에너지플러스 앱 바로주유 결제 · 전월 40만원↑ · 월 최대 1.5만~3만원(통합 한도) · 등유·전기차 제외',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "📱 에너지플러스 앱 바로주유",
      url: 'https://modupay.app/e2/KGQRXrr4cZtv',
      source: '현대카드 안내'
    },
    {
      id: 'skenergy-npay-3000',
      brand: 'SK에너지',
      cat: 'fuel',
      title: 'Npay×삼성페이 5만원↑ 결제 시 3,000원 적립',
      condition: '전국 SK에너지 주유소 · 네이버페이 참여 신청 필수 · Npay 포인트 3,000원(월 1회) · 매월 300명 5만원 추첨',
      startDate: '2026-09-01',
      endDate: '2026-12-31',
      where: "📱 네이버페이 참여 신청 · ⛽ SK에너지 주유소",
      url: 'https://mkt.naver.com/event/mo/skenergy',
      source: '네이버페이·SK에너지'
    },

    /* ── 📱 멤버십 ────────────────────────────────────────────────── */
    {
      id: 'kt-daldal-dec',
      brand: 'KT 멤버십',
      cat: 'membership',
      title: '12월 달.달.혜택 — 베이커리 4,000원·도미노 50%·스타벅스 1+1',
      condition: '베이커리 택1 1만원↑ 4,000원 할인 · 도미노 포장 50%(20만) · 스타벅스 Tall 1+1(10만)',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "📱 KT 멤버십 앱",
      url: 'https://membership.kt.com/discount/benefit/DaldalBenefit.do',
      source: 'KT 멤버십 공식'
    },
    {
      id: 'skt-tday-dec',
      brand: 'SKT T멤버십',
      cat: 'membership',
      title: '12월 T day — 12/30 파스쿠찌 40%·헉슬리·역전우동',
      condition: '12/30 09~23:59 매직 바코드 · 파스쿠찌 1만원↑ 40%(최대 7천원) · 헉슬리 최대 3만원 · 역전우동 3,500원',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "📱 T멤버십 앱 매직 바코드",
      url: 'https://sktmembership.tworld.co.kr/mps/pc-bff/program/tday.do?hl=ko-KR',
      source: 'SKT T멤버십 공식'
    },
    {
      id: 'skt-vip-happyhour',
      brand: 'SKT T멤버십',
      cat: 'membership',
      title: 'VIP 해피아워 — 투썸 40%·쉐이크쉑 4,000원·백미당 50%·파스쿠찌 40%',
      condition: 'VIP 고객 · 09~11시 투썸 인기 음료 40% · 11~14시 쉐이크쉑 버거 3종 4,000원 · 14~17시 백미당 50% · 17시~영업종료 파스쿠찌 홀케이크 40%(최대 1.5만)',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "📱 T멤버십 앱 (VIP)",
      url: 'https://news.sktelecom.com/234089',
      source: 'SKT T멤버십'
    },
    {
      id: 'skt-vip-pick-baskin-quota',
      brand: 'SKT T멤버십',
      cat: 'membership',
      title: 'VIP PICK — 배스킨라빈스 쿼터 7,000원 할인',
      condition: 'VIP 고객 선착순 3만 명 쿠폰 · T 멤버십 앱 > VIP PICK > 배스킨라빈스 쿠폰 다운로드 · 매장 현장 쿼터 구매 시 7,000원 할인 · 다른 VIP PICK 혜택 선택 시 불가 · 타 할인 중복 불가 · 일부 점포 제외',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "📱 T멤버십 앱 VIP PICK · 🏪 배스킨라빈스 매장",
      url: 'https://www.baskinrobbins.co.kr/play/event/view.php?category=ALL&seq=661',
      source: '배스킨라빈스·SKT T멤버십'
    },
    {
      id: 'lguplus-gongcha',
      brand: 'LG U+ 유플투쁠',
      cat: 'membership',
      title: '12월 유플투쁠 — 공차 최대 50% 할인쿠폰',
      condition: 'U+one 앱 쿠폰 · 1만원↑ 결제 시 VIP 30%·VVIP 50%(최대 5천원) · 선착순 · 배달앱 제외',
      startDate: '2026-12-22',
      endDate: '2026-12-31',
      where: "📱 U+one 앱 쿠폰 (유플투쁠)",
      url: 'https://www.gong-cha.co.kr/brand/content/eventdetail?keyword=&scroll=y&seq=693&status=',
      source: '공차·LG U+'
    },
    {
      id: 'lguplus-baskin-cake-9000',
      brand: 'LG U+ 유플투쁠',
      cat: 'membership',
      title: '유플투쁠 × 배스킨라빈스 케이크 최대 9,000원 OFF',
      condition: 'VIP/VVIP 쿠폰 다운로드 · 23,000원 이상 케이크 구매 시 최대 9,000원 할인 · 매장 현장 결제 · 타 쿠폰·행사·제휴할인 중복 불가 · 일부 매장·재고 소진 제외',
      startDate: '2026-12-14',
      endDate: '2026-12-31',
      where: "📱 U+one 앱 쿠폰 (유플투쁠) · 🏪 배스킨라빈스 매장",
      url: 'https://baskinrobbins.co.kr/play/event/view.php?seq=678',
      source: '배스킨라빈스·LG U+'
    },
    {
      id: 'kakao-membership-free-1m',
      brand: '카카오 멤버십',
      cat: 'membership',
      title: '카카오 멤버십 1개월 무료 — 이모티콘 플러스·톡클라우드 택1',
      condition: '⚠️ 가입 후 바로 해지하면 1개월 무료(해지 안 하면 1개월 뒤 유료) · 카카오톡 채널 쿠폰 받아 등록 · 이모티콘 플러스 1개월 또는 톡클라우드 130GB 택1 · 선착순·조기 종료 가능',
      startDate: '2026-12-28',
      endDate: '2026-12-31',
      where: "💬 카카오톡 채널 쿠폰",
      url: 'https://pf.kakao.com/_dsxmxad/coupons/1058959',
      source: '카카오톡 채널'
    },

    /* ── 💰 금융·혜택 ────────────────────────────────────────────── */
    {
      id: 'dec-card-issuance-cashback',
      brand: '신용카드 신규발급',
      cat: 'benefit',
      title: '12월 신용카드 신규발급 캐시백 최대 25만 원 (12/31 응모 마감)',
      condition: '우리 사이트에서 한눈에 비교 · 실수령(기본 혜택−연회비) 높은 순 128종·경로별 · 직전 6개월 무실적·사전 응모 필수·12개월 내 해지 시 환수 · 삼성 BIZ iD SELECT 25만 · 모니모페이 24.5만 · iD SELECT UP 24.2만 · 신한 KaPick 23.1만',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      where: "💳 우리 사이트에서 한눈에 비교",
      url: '../money/#card',
      linkText: '한눈에 비교 →',
      source: '각 카드사 공개 자료'
    },
    {
      id: 'wegive-hometown-year-end',
      brand: '위기브',
      cat: 'benefit',
      title: '고향사랑기부제 10만 원 → 최대 15만 원 혜택 (위기브·신한 SOL페이·웰로 3플랫폼 비교)',
      condition: '12/31 23:30 결제 마감(자정 아님) · 10만→15만 원(N페이 2만 전원: 광산·동구·남구·영주·은평) · 위기브 이벤트 페이지 적용하기 후 결제 · 논산 1만·영월 +5천 · 세액공제 10만+답례품 3만 · 주민등록 주소지 제외 · 조기 종료 가능',
      startDate: '2026-12-22',
      endDate: '2026-12-31',
      where: "💳 우리 사이트에서 한눈에 비교",
      url: '../money/#tax',
      linkText: '전 플랫폼 비교 →',
      source: '위기브·신한 SOL페이·웰로'
    },
    {
      id: 'car-insurance-points',
      brand: '자동차보험료 조회',
      cat: 'benefit',
      title: '🚗 자동차보험료 조회 포인트 — 최대 36,000원',
      condition: '가입 없이 보험료 조회(견적)만 · 핀크·하나머니·네이버페이·페이코·토스·카카오페이 비교 · 핀크 삼성·KB·DB·현대 각 9,000원 = 최대 36,000원 · 현재 가입 보험사 제외·만기 30일 이내',
      startDate: '2026-12-01',
      endDate: '2027-01-31',
      where: "💳 우리 사이트에서 한눈에 비교",
      url: '../money/#car',
      linkText: '비교표 보기 →',
      source: '각 조회처 공개 자료'
    },
    {
      id: 'auto-cashback-compare',
      brand: '신차 오토캐시백',
      cat: 'benefit',
      title: '🚘 신차 오토캐시백 비교 — 최대 2.1%',
      condition: '5,000만 원 기준 최대 105만 원 · 롯데·KB·하나·우리·신한·NH·삼성카드 7곳 일시불 · 차값(3,000만·4,000만·5,000만·7,000만) 자동 계산 · 카드 발급 캐시백과 중복 불가',
      startDate: '2026-12-28',
      endDate: '2027-01-31',
      where: "💳 우리 사이트에서 한눈에 비교",
      url: '../money/#auto',
      linkText: '차값 계산하기 →',
      source: '각 카드사 공개 비교'
    },
    {
      id: 'parking-account-top10',
      brand: '파킹통장 금리',
      cat: 'benefit',
      title: '🏦 파킹통장 금리 TOP 10 — 최고 8.00%',
      condition: 'KB팡팡mini 8.00%(30만 원 한도)·교보SBI 생활파킹통장 7.70%·HB하루플러스 4.20% 등 10종 · 예치금액별 실효금리 추천(30만·100만·500만·1,000만 원) · 한도 초과분은 기본금리 · 세전 연이율',
      startDate: '2026-12-28',
      endDate: '2027-01-31',
      where: "💳 우리 사이트에서 한눈에 비교",
      url: '../money/#rate',
      linkText: '금리 비교표 →',
      source: '각 은행 공시 기준'
    }
  ]
};
