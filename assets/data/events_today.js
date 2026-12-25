/* ==========================================================================
   오늘 뭐하고 놀지? — 🎁 오늘의 할인·행사 데이터 (2026-12-25 KST 확인)
   --------------------------------------------------------------------------
   · events/index.html 이 읽어서 endDate < 오늘(KST) 인 항목은 자동으로 숨긴다.
   · 각 항목: id · brand · cat(bakery|food|mart|fuel|membership) · title
              condition(핵심 조건 1~2줄) · startDate · endDate(YYYY-MM-DD)
              where(참여 채널 강조: 앱·매장·홈페이지 등) · url(공식 또는 보도 출처) · source(출처 이름)
   · 기간·조건은 행사 진행처 사정으로 바뀔 수 있다. 새로 확인한 날짜는
     updatedAt 을 바꾸고, 끝난 행사는 지우지 말고 새 행사를 더한다(자동 숨김).
   ========================================================================== */
window.EVENTS_TODAY = {
  updatedAt: '2026-12-25',
  items: [
    /* ── ☕ 카페·디저트 ───────────────────────────────────────────── */
    {
      id: 'br-xmas-cake-40',
      brand: '배스킨라빈스',
      cat: 'bakery',
      title: '크리스마스 케이크 최대 40% 혜택',
      condition: '현장 23,000원↑ + 해피앱 15% + 카카오·네이버페이 30% 중복 · 일부 매장 제외 · 소진 시 종료',
      startDate: '2026-12-18',
      endDate: '2026-12-27',
      where: "🏪 매장 현장 · 해피앱+·카카오·네이버페이",
      url: 'https://www.baskinrobbins.co.kr/play/event/view.php?category=ALL&seq=680',
      source: '배스킨라빈스 공식'
    },
    {
      id: 'br-xmas-cake-1000',
      brand: '배스킨라빈스',
      cat: 'bakery',
      title: 'X-MAS 케이크 1,000원 딜 (X-DAY)',
      condition: '해피포인트 앱 쿠폰 선착순 발급 · 해피포인트플러스 결제 · ID당 1회 · 수량 소진 시 종료',
      startDate: '2026-12-22',
      endDate: '2026-12-25',
      where: "📱 해피포인트 앱 쿠폰",
      url: 'https://baskinrobbins.co.kr/play/event/view.php?category=A&seq=679',
      source: '배스킨라빈스 공식'
    },
    {
      id: 'paris-holiday-cake',
      brand: '파리바게뜨',
      cat: 'bakery',
      title: '홀리데이 케이크 최대 1만5,000원 즉시할인',
      condition: '해피포인트플러스 결제 선착순(최대 50%) · Npay QR 1만원 할인 · 매장 방문만 · 중복 불가',
      startDate: '2026-12-20',
      endDate: '2026-12-25',
      where: "🏪 매장 · 해피포인트+ / Npay QR",
      url: 'https://www.fnnews.com/news/202612210859426452',
      source: '파리바게뜨 발표'
    },
    {
      id: 'tourles-npay-15000',
      brand: '뚜레쥬르',
      cat: 'bakery',
      title: 'Npay 3만원↑ 결제 시 1만5,000원 포인트 적립',
      condition: 'Npay 머니·포인트 QR·Npay 삼성페이 현장 결제 · 1인 1회 · 일반 신용카드 제외 · 휴게소·공항 제외',
      startDate: '2026-12-24',
      endDate: '2026-12-25',
      where: "🏪 매장 · Npay QR · 삼성페이",
      url: 'https://www.diarypoint.com/news/articleView.html?idxno=8331',
      source: '다이어리포인트'
    },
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

    /* ── 🍔 외식 ──────────────────────────────────────────────────── */
    {
      id: 'mcd-truffle-burger',
      brand: '맥도날드',
      cat: 'food',
      title: '크리스마스 트러플 치즈 버거 2종 출시',
      condition: '트러플 치즈 버거 2종 + 트러플 후라이(+700원) · 맥런치 10:30~14:00 · 양주휴게소 제외',
      startDate: '2026-11-26',
      endDate: '2026-12-27',
      where: "🏪 매장 방문 (맥런치 10:30~14:00)",
      url: 'https://mcdonalds.co.kr/kor/promotion/list',
      source: '맥도날드 공식'
    },
    {
      id: 'bk-awards-2026',
      brand: '버거킹',
      cat: 'food',
      title: '2026 버거킹 어워즈 수상 메뉴 최대 40%',
      condition: '공식 앱 쿠폰 6종 — 와퍼 세트 9,700원 · 롱치킨버거 세트 7,000원 · 일부 매장 제외',
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      where: "📱 버거킹 공식 앱 쿠폰",
      url: 'https://www.burgerking.co.kr/event/ongoing/',
      source: '버거킹 공식'
    },
    {
      id: 'bk-2for-6000',
      brand: '버거킹',
      cat: 'food',
      title: '햄버거 2개 6,000원 · 7,000원 (2FOR)',
      condition: '와퍼주니어·불고기 2개 6,000원 / 콰트로치즈·롱치킨 2개 7,000원 · 1인 5개 · 배달·45개 매장 제외',
      startDate: '2026-12-21',
      endDate: '2027-01-05',
      where: "🏪 매장 방문 주문 전용",
      url: 'https://www.burgerking.co.kr/event/ongoing/',
      source: '버거킹 공식'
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
      condition: '매장·징거벨오더 5,900원(딜리버리 6,900원) · 낱개 판매 불가 · 타 쿠폰 중복 불가 · 에버랜드 등 일부 매장 제외',
      startDate: '2026-12-08',
      endDate: '2027-01-04',
      where: "🏪 매장 · 징거벨오더",
      url: 'https://www.kfckorea.com/promotion/promotionList/detail/1139',
      source: 'KFC 공식'
    },
    {
      id: 'pizzahut-yogiyo-15000',
      brand: '피자헛',
      cat: 'food',
      title: '요기요 포장 주문 1만5,000원 할인',
      condition: '요기요에서 2만8,900원↑ 포장 주문 시 자동 적용 · 1만3,900원부터 · 쿠폰 수량 제한 없음',
      startDate: '2026-12-23',
      endDate: '2026-12-25',
      where: "🛵 요기요 앱 포장 주문",
      url: 'https://www.newswire.co.kr/newsRead.php?no=1050188',
      source: '피자헛·요기요'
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
      title: '12월 배짱할인 반값딜',
      condition: '맥도날드 더블불고기버거·처갓집 반반치킨·노랑통닭 후라이드·노모어피자 50% · 배민 앱 선착순',
      startDate: '2026-12-14',
      endDate: '2026-12-31',
      where: "📱 배민 앱 선착순",
      url: 'https://www.dolmeori.com/deal/6c64aaaf-1604-41e1-9b00-bf06a00d2574',
      source: '배달의민족'
    },
    {
      id: 'momstouch-tteonggyeo-3000',
      brand: '맘스터치',
      cat: 'food',
      title: '땡겨요 3,000원 할인 (첫 주문 최대 8,000원)',
      condition: '18,400원 이상 주문 시 기본 3,000원 · 첫 주문 최대 8,000원',
      startDate: '2026-12-14',
      endDate: '2026-12-27',
      where: "🛵 땡겨요 앱",
      url: 'https://deal.modunow.com/e/b3dc18c36b/',
      source: '모두의혜택'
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
      id: 'emart-33rd-2',
      brand: '이마트',
      cat: 'mart',
      title: '창립 33주년 2차 할인행사',
      condition: '한우 등심·채끝 30%(24~25일) · 탄탄포크 30% · 딸무크 케이크 2,000원 할인 · 신세계포인트 적립',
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
      where: "📱 네이버페이 참여 신청",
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
    }
  ]
};
