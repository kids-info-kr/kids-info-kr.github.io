/* ==========================================================================
   육아온 — 전국 17개 시·도 공통 데이터 (시안 v0.2)
   --------------------------------------------------------------------------
   · 전국 17개 시·도(서울·경기·인천·강원·충남·충북·대전·세종·전북·전남·광주·
     경북·경남·부산·대구·울산·제주)의 상세 페이지 데이터를 한 곳에서 만듭니다.
   · real: true  → 실제로 널리 알려진 공공시설·의료기관 참고 (기본 정보만 담았고
                   운영 시간·요금·진료과는 방문 전 공식 안내 확인 필요)
   · 그 외 항목   → 레이아웃·기능 확인용 "시안 예시 데이터" (가상의 시설명·요금)
   · 놀이터·키즈카페(play) 항목은 가격 3단 분류(tier)와 종류(kind)를 가집니다.
       tier: 'free' (무료) | 'under10k' (1만원 이하) | 'over10k' (1만원 초과)
       kind: '공공 놀이터' | '일반 놀이터' | '실내 키즈카페' | '체험형 놀이공간'
   · 병원·약국(medical) 항목은 구조화된 운영시간(schedule)을 가집니다.
       schedule: { is24h, weekday:[openMin, closeMin], sat, sun, holiday }
       (분 단위, 00:00 기준. null 이면 휴진)
   · 실제 서비스 시에는 시설 정보(공공데이터/지자체/심평원 등)로 교체하고
     prices 그룹의 가격은 시설 공지 기준으로 업데이트해 주세요.
   ========================================================================== */
(function () {
  'use strict';

  var TIERS = [
    { id: 'free', label: '무료', emoji: '🆓', tone: 'tier-free', desc: '입장료 없이 무료로 노는 곳' },
    { id: 'under10k', label: '1만원 이하', emoji: '💰', tone: 'tier-under', desc: '입장료 1만원 이하 (유료)' },
    { id: 'over10k', label: '1만원 초과', emoji: '💎', tone: 'tier-over', desc: '입장료 1만원 초과 대형·체험형' }
  ];

  var KINDS = ['공공 놀이터', '일반 놀이터', '실내 키즈카페', '체험형 놀이공간'];

  var REGIONS = [
    { id: 'seoul', name: '서울', fullName: '서울특별시', group: '수도권', badge: '서', tone: 'tone-coral' },
    { id: 'gyeonggi', name: '경기', fullName: '경기도', group: '수도권', badge: '경', tone: 'tone-coral' },
    { id: 'incheon', name: '인천', fullName: '인천광역시', group: '수도권', badge: '인', tone: 'tone-coral' },
    { id: 'gangwon', name: '강원', fullName: '강원특별자치도', group: '강원권', badge: '강', tone: 'tone-mint' },
    { id: 'chungnam', name: '충남', fullName: '충청남도', group: '충청권', badge: '충', tone: 'tone-honey' },
    { id: 'chungbuk', name: '충북', fullName: '충청북도', group: '충청권', badge: '충', tone: 'tone-honey' },
    { id: 'daejeon', name: '대전', fullName: '대전광역시', group: '충청권', badge: '대', tone: 'tone-honey' },
    { id: 'sejong', name: '세종', fullName: '세종특별자치시', group: '충청권', badge: '세', tone: 'tone-honey' },
    { id: 'jeonbuk', name: '전북', fullName: '전북특별자치도', group: '전라권', badge: '전', tone: 'tone-rose' },
    { id: 'jeonnam', name: '전남', fullName: '전라남도', group: '전라권', badge: '전', tone: 'tone-rose' },
    { id: 'gwangju', name: '광주', fullName: '광주광역시', group: '전라권', badge: '광', tone: 'tone-rose' },
    { id: 'gyeongbuk', name: '경북', fullName: '경상북도', group: '경상권', badge: '경', tone: 'tone-sky' },
    { id: 'gyeongnam', name: '경남', fullName: '경상남도', group: '경상권', badge: '경', tone: 'tone-sky' },
    { id: 'busan', name: '부산', fullName: '부산광역시', group: '경상권', badge: '부', tone: 'tone-sky' },
    { id: 'daegu', name: '대구', fullName: '대구광역시', group: '경상권', badge: '대', tone: 'tone-sky' },
    { id: 'ulsan', name: '울산', fullName: '울산광역시', group: '경상권', badge: '울', tone: 'tone-sky' },
    { id: 'jeju', name: '제주', fullName: '제주특별자치도', group: '제주권', badge: '제', tone: 'tone-mint' }
  ];

  /* 시안 예시 데이터에 쓰는 지역별 대표 시·군·구 (실제 행정구역 이름) */
  var CITIES = {
    seoul: ['광진구', '노원구', '마포구', '송파구'],
    gyeonggi: ['수원시', '성남시', '고양시', '용인시'],
    incheon: ['연수구', '남동구', '부평구', '서구'],
    gangwon: ['춘천시', '원주시', '강릉시'],
    chungnam: ['천안시', '아산시', '공주시', '보령시'],
    chungbuk: ['청주시', '충주시', '제천시'],
    daejeon: ['서구', '유성구', '중구', '대덕구'],
    sejong: ['세종시'],
    jeonbuk: ['전주시', '익산시', '군산시', '정읍시'],
    jeonnam: ['순천시', '여수시', '목포시', '담양군'],
    gwangju: ['북구', '서구', '광산구', '남구'],
    gyeongbuk: ['포항시', '경주시', '안동시', '구미시'],
    gyeongnam: ['창원시', '진주시', '김해시', '통영시'],
    busan: ['부산진구', '해운대구', '연제구', '사하구'],
    daegu: ['달서구', '수성구', '중구', '북구'],
    ulsan: ['남구', '중구', '동구', '북구'],
    jeju: ['제주시', '서귀포시']
  };

  /* ---------- 실제 공공시설·의료기관 참고 항목 도우미 ---------- */
  function realPlay(cfg) {
    return {
      name: cfg.name,
      type: cfg.type || '공공 공원 · 어린이 놀이시설',
      district: cfg.district,
      address: cfg.address || (cfg.regionLabel + ' ' + cfg.district + ' (정확한 위치는 공식 안내 확인)'),
      price: cfg.price || '무료',
      priceNote: cfg.priceNote || '입장료 없음',
      hours: cfg.hours || '공원 상시 개방 (시설별 운영 시간 상이)',
      target: cfg.target || '전 연령',
      tier: cfg.tier || 'free',
      kind: cfg.kind || '일반 놀이터',
      features: cfg.features || ['어린이 놀이터', '산책로', '화장실'],
      note: cfg.note || '실제 공공시설이지만 운영 시간·요금·시설 이용 정보는 방문 전 공식 안내를 확인하세요.',
      real: true
    };
  }

  function realHospital(name, district, regionLabel, features) {
    return {
      name: name,
      type: '상급종합병원 · 응급의료기관',
      district: district,
      address: regionLabel + ' ' + district + ' (정확한 위치는 공식 안내 확인)',
      price: '응급·외래 진료 (진료 항목별 비용 상이)',
      priceNote: '소아 진료 가능 시간은 공식 안내 확인',
      hours: '응급실 24시간 운영 (소아 진료 시간은 공식 안내 확인)',
      schedule: { is24h: true },
      target: '영유아~청소년',
      tags: ['소아과', '응급', '24시간', '주말'],
      features: features || ['응급실 운영', '소아 진료 연계', '주차 가능'],
      note: '실제 의료기관이지만 소아 진료 가능 시간·진료과·응급실 운영은 방문 전 병원 공식 안내나 응급의료포털(E-Gen)에서 확인하세요.',
      statusNote: '응급실 24시간 운영 기준 · 소아 외래 진료 시간·휴진은 방문 전 확인하세요.',
      real: true
    };
  }

  /* ---------- 지역별 실제 공공시설 참고 (기본 정보만) ---------- */
  var SEOUL_REAL_PLAY = [
    {
      name: '어린이대공원',
      type: '공원 · 놀이시설',
      district: '광진구',
      address: '서울 광진구 능동로 216',
      price: '무료',
      priceNote: '입장료 없음 · 일부 유료 시설 별도',
      hours: '공원 상시 개방 (시설별 운영 시간 상이)',
      target: '전 연령',
      tier: 'free',
      kind: '일반 놀이터',
      features: ['모래놀이터·그늘 쉼터', '동물원·놀이동산 인접', '화장실·매점 다수'],
      note: '실제 시설이지만 시설별 운영 시간·휴원일은 공원 공식 안내를 확인하세요.',
      real: true
    },
    {
      name: '서울숲',
      type: '도시공원',
      district: '성동구',
      address: '서울 성동구 뚝섬로 273',
      price: '무료',
      priceNote: '입장료 없음 · 프로그램별 별도',
      hours: '공원 상시 개방 (프로그램별 상이)',
      target: '전 연령',
      tier: 'free',
      kind: '일반 놀이터',
      features: ['어린이 놀이터·모험의숲', '잔디밭 피크닉', '수유실·화장실'],
      note: '실제 시설이지만 프로그램 운영 정보는 공원 공식 안내를 확인하세요.',
      real: true
    },
    {
      name: '북서울꿈의숲',
      type: '도시공원',
      district: '강북구',
      address: '서울 강북구 월계로 173',
      price: '무료',
      priceNote: '입장료 없음',
      hours: '공원 상시 개방 (시설별 상이)',
      target: '전 연령',
      tier: 'free',
      kind: '일반 놀이터',
      features: ['어린이 놀이터', '바람의언덕 산책로', '주차장·화장실'],
      note: '실제 시설이지만 시설별 운영 정보는 공원 공식 안내를 확인하세요.',
      real: true
    },
    {
      name: '서울형 키즈카페',
      type: '서울시·자치구 공공 키즈카페',
      district: '서울 전역',
      address: '자치구별 지정 지점 (지점마다 위치가 달라요)',
      price: '지점별 1,000~3,000원 수준',
      priceNote: '무료인 지점도 있어요 · 지점 공지 확인',
      hours: '지점별 상이 (예: 화~일 10:00~19:00)',
      target: '영유아~초등 저학년',
      tier: 'under10k',
      kind: '공공 놀이터',
      features: ['서울시 공식 홈페이지에서 가까운 지점 확인', '온라인 예약 후 이용', '물품 보관·수유 공간은 지점별 상이'],
      note: '실제 시설이지만 요금·운영 정보는 지점마다 달라 공식 안내 확인이 필요해요.',
      real: true
    }
  ];

  var SEOUL_REAL_MEDICAL = [
    {
      name: '서울대학교병원 어린이병원',
      type: '상급종합병원 · 소아응급',
      district: '종로구',
      address: '서울 종로구 대학로 101',
      price: '응급 진료 (진료 항목별 비용 상이)',
      priceNote: '야간·공휴일 응급실 이용',
      hours: '응급실 24시간 운영',
      schedule: { is24h: true },
      target: '영유아~청소년',
      tags: ['소아과', '응급', '24시간', '주말'],
      features: ['소아 전용 응급실', '입원·전문 진료 연계', '야간·주말 응급 대응'],
      note: '실제 시설이지만 진료 가능 시간·진료과는 방문 전 병원 공식 안내를 확인하세요.',
      statusNote: '응급실 24시간 운영 기준 · 소아 외래 진료 시간·휴진은 방문 전 확인하세요.',
      real: true
    },
    {
      name: '서울아산병원 어린이병원',
      type: '상급종합병원 · 소아응급',
      district: '송파구',
      address: '서울 송파구 올림픽로43길 88',
      price: '응급 진료 (진료 항목별 비용 상이)',
      priceNote: '야간·공휴일 응급실 이용',
      hours: '응급실 24시간 운영',
      schedule: { is24h: true },
      target: '영유아~청소년',
      tags: ['소아과', '응급', '24시간', '주말'],
      features: ['소아응급센터', '전문 진료과 연계', '주차 가능'],
      note: '실제 시설이지만 진료 가능 시간·진료과는 방문 전 병원 공식 안내를 확인하세요.',
      statusNote: '응급실 24시간 운영 기준 · 소아 외래 진료 시간·휴진은 방문 전 확인하세요.',
      real: true
    },
    {
      name: '세브란스 어린이병원',
      type: '상급종합병원 · 소아응급',
      district: '서대문구',
      address: '서울 서대문구 연세로 50-1',
      price: '응급 진료 (진료 항목별 비용 상이)',
      priceNote: '야간·공휴일 응급실 이용',
      hours: '응급실 24시간 운영',
      schedule: { is24h: true },
      target: '영유아~청소년',
      tags: ['소아과', '응급', '24시간', '주말'],
      features: ['소아응급실', '야간·주말 응급 대응', '대중교통 접근성'],
      note: '실제 시설이지만 진료 가능 시간·진료과는 방문 전 병원 공식 안내를 확인하세요.',
      statusNote: '응급실 24시간 운영 기준 · 소아 외래 진료 시간·휴진은 방문 전 확인하세요.',
      real: true
    }
  ];

  var REAL_REFS = {
    seoul: { play: SEOUL_REAL_PLAY, medical: SEOUL_REAL_MEDICAL },
    gyeonggi: {
      play: [
        realPlay({ name: '서울대공원', type: '도시공원 · 동물원', district: '과천시', regionLabel: '경기', tier: 'under10k', kind: '일반 놀이터', price: '성인 2,000원·어린이 1,000원 수준', priceNote: '입장권 별도 · 요금은 공식 안내 확인', features: ['동물원·식물원', '어린이 놀이터', '주차장·셔틀'], note: '실제 공공시설이지만 입장료·운영 시간은 방문 전 공식 안내를 확인하세요.' }),
        realPlay({ name: '광교호수공원', district: '수원시', regionLabel: '경기', features: ['호수 산책로', '어린이 놀이터', '잔디밭·피크닉'] }),
        realPlay({ name: '일산호수공원', district: '고양시', regionLabel: '경기', features: ['호수 산책로', '어린이 놀이터', '자전거 대여'] })
      ],
      medical: [
        realHospital('분당서울대학교병원', '성남시', '경기'),
        realHospital('아주대학교병원', '수원시', '경기')
      ]
    },
    incheon: {
      play: [
        realPlay({ name: '인천대공원', district: '남동구', regionLabel: '인천', features: ['어린이 놀이터·산책로', '넓은 잔디밭', '화장실·매점'] }),
        realPlay({ name: '송도 센트럴파크', district: '연수구', regionLabel: '인천', features: ['호수 산책로', '물놀이·보트', '카페·화장실'] })
      ],
      medical: [
        realHospital('가천대 길병원', '남동구', '인천'),
        realHospital('인하대학교병원', '중구', '인천')
      ]
    },
    gangwon: {
      play: [
        realPlay({ name: '강원도립화목원', type: '수목원 · 공원', district: '춘천시', regionLabel: '강원', features: ['산책로·숲 놀이터', '계절별 식물', '주차장·화장실'] }),
        realPlay({ name: '강릉 솔향수목원', type: '수목원 · 공원', district: '강릉시', regionLabel: '강원', features: ['솔숲 산책로', '어린이 놀이터', '전망대'] })
      ],
      medical: [
        realHospital('강원대학교병원', '춘천시', '강원'),
        realHospital('원주세브란스기독병원', '원주시', '강원')
      ]
    },
    chungbuk: {
      play: [
        realPlay({ name: '청주랜드', type: '공원 · 동물원 · 어린이회관', district: '청주시', regionLabel: '충북', kind: '체험형 놀이공간', price: '무료', priceNote: '일부 유료 시설 별도', features: ['동물원·식물원', '어린이회관', '놀이동산(유료)'] }),
        realPlay({ name: '제천 의림지', type: '유원지 · 공원', district: '제천시', regionLabel: '충북', features: ['호수 산책로', '어린이 놀이터', '분수·그늘 쉼터'] })
      ],
      medical: [
        realHospital('충북대학교병원', '청주시', '충북'),
        realHospital('건국대학교 충주병원', '충주시', '충북')
      ]
    },
    chungnam: {
      play: [
        realPlay({ name: '독립기념관', type: '기념관 · 야외 체험공간', district: '천안시', regionLabel: '충남', kind: '체험형 놀이공간', features: ['야외 전시·산책로', '어린이 체험 프로그램', '넓은 주차장'] }),
        realPlay({ name: '대천해수욕장', type: '해변 · 해수욕장', district: '보령시', regionLabel: '충남', features: ['모래놀이 해변', '산책로·자전거', '화장실·샤워실'] })
      ],
      medical: [
        realHospital('순천향대학교 부속 천안병원', '천안시', '충남'),
        realHospital('단국대학교병원', '천안시', '충남')
      ]
    },
    daejeon: {
      play: [
        realPlay({ name: '대전한밭수목원', type: '수목원 · 공원', district: '서구', regionLabel: '대전', features: ['산책로·숲 놀이터', '계절별 식물', '주차장·화장실'] }),
        realPlay({ name: '유림공원', type: '근린공원', district: '유성구', regionLabel: '대전', features: ['어린이 놀이터', '산책로·잔디밭', '화장실'] })
      ],
      medical: [
        realHospital('충남대학교병원', '중구', '대전'),
        realHospital('을지대학교병원', '서구', '대전')
      ]
    },
    sejong: {
      play: [
        realPlay({ name: '세종호수공원', type: '도시공원', district: '세종시', regionLabel: '세종', features: ['호수 산책로', '어린이 놀이터', '잔디밭·피크닉'] }),
        realPlay({ name: '국립세종수목원', type: '수목원 · 공원', district: '세종시', regionLabel: '세종', features: ['산책로·숲 놀이터', '어린이 정원', '주차장·화장실'] })
      ],
      medical: [
        realHospital('세종충남대학교병원', '세종시', '세종')
      ]
    },
    jeonbuk: {
      play: [
        realPlay({ name: '전주한옥마을', type: '한옥마을 · 전통문화 체험', district: '전주시', regionLabel: '전북', kind: '체험형 놀이공간', features: ['전통문화 체험', '골목 산책·먹거리', '주차장'] }),
        realPlay({ name: '전주 덕진공원', type: '도시공원', district: '전주시', regionLabel: '전북', features: ['호수 산책로', '어린이 놀이터', '그늘 쉼터'] })
      ],
      medical: [
        realHospital('전북대학교병원', '전주시', '전북'),
        realHospital('원광대학교병원', '익산시', '전북')
      ]
    },
    jeonnam: {
      play: [
        realPlay({ name: '여수 오동도', type: '섬 · 해안 산책로', district: '여수시', regionLabel: '전남', features: ['해안 산책로', '동백숲', '화장실·매점'] }),
        realPlay({ name: '담양 관방제림', type: '숲길 · 공원', district: '담양군', regionLabel: '전남', features: ['숲길 산책', '어린이 놀이터', '주차장'] })
      ],
      medical: [
        realHospital('화순전남대학교병원', '화순군', '전남')
      ]
    },
    gwangju: {
      play: [
        realPlay({ name: '중외공원', type: '도시공원 · 문화공원', district: '북구', regionLabel: '광주', features: ['어린이 놀이터', '산책로·잔디밭', '문화시설 인접'] }),
        realPlay({ name: '광주호 호수생태원', type: '생태공원', district: '북구', regionLabel: '광주', features: ['호수 산책로', '생태 관찰', '주차장·화장실'] })
      ],
      medical: [
        realHospital('전남대학교병원', '북구', '광주'),
        realHospital('조선대학교병원', '동구', '광주')
      ]
    },
    gyeongbuk: {
      play: [
        realPlay({ name: '포항 영일대해수욕장', type: '해변 · 해수욕장', district: '포항시', regionLabel: '경북', features: ['모래놀이 해변', '바다 산책로', '화장실·매점'] }),
        realPlay({ name: '안동 하회마을', type: '마을 · 전통문화 체험', district: '안동시', regionLabel: '경북', tier: 'under10k', kind: '체험형 놀이공간', price: '성인 약 3,000원 수준 · 어린이 할인', priceNote: '입장료 별도 · 요금은 공식 안내 확인', features: ['전통가옥·문화 체험', '낙동강 산책로', '주차장'] })
      ],
      medical: [
        realHospital('동국대학교 경주병원', '경주시', '경북'),
        realHospital('안동병원', '안동시', '경북')
      ]
    },
    gyeongnam: {
      play: [
        realPlay({ name: '창원 주남저수지', type: '저수지 · 생태공원', district: '창원시', regionLabel: '경남', features: ['철새·생태 관찰', '산책로', '주차장·화장실'] }),
        realPlay({ name: '통영 동피랑마을', type: '벽화마을 · 마을 산책길', district: '통영시', regionLabel: '경남', kind: '체험형 놀이공간', features: ['벽화 골목 산책', '전망 포토존', '주차장'] })
      ],
      medical: [
        realHospital('경상국립대학교병원', '진주시', '경남'),
        realHospital('창원경상대학교병원', '창원시', '경남')
      ]
    },
    busan: {
      play: [
        realPlay({ name: '부산시민공원', type: '도시공원', district: '부산진구', regionLabel: '부산', features: ['어린이 놀이터', '넓은 잔디밭', '화장실·분수'] }),
        realPlay({ name: '부산어린이대공원', type: '공원 · 놀이시설', district: '부산진구', regionLabel: '부산', features: ['어린이 놀이터', '동물원·산책로', '주차장'] })
      ],
      medical: [
        realHospital('부산대학교병원', '서구', '부산'),
        realHospital('동아대학교병원', '서구', '부산')
      ]
    },
    daegu: {
      play: [
        realPlay({ name: '대구수목원', type: '수목원 · 공원', district: '달서구', regionLabel: '대구', features: ['산책로·숲 놀이터', '계절별 식물', '주차장·화장실'] }),
        realPlay({ name: '두류공원', type: '도시공원', district: '달서구', regionLabel: '대구', features: ['어린이 놀이터', '산책로·잔디밭', '화장실'] })
      ],
      medical: [
        realHospital('경북대학교병원', '중구', '대구'),
        realHospital('계명대학교 동산병원', '달서구', '대구')
      ]
    },
    ulsan: {
      play: [
        realPlay({ name: '울산대공원', district: '남구', regionLabel: '울산', features: ['어린이 놀이터·동물원', '호수 산책로', '주차장·화장실'] }),
        realPlay({ name: '태화강 국가정원', district: '중구', regionLabel: '울산', features: ['강변 산책로', '어린이 놀이터', '잔디밭·피크닉'] })
      ],
      medical: [
        realHospital('울산대학교병원', '동구', '울산')
      ]
    },
    jeju: {
      play: [
        realPlay({ name: '한라수목원', type: '수목원 · 공원', district: '제주시', regionLabel: '제주', features: ['산책로·숲 놀이터', '제주 식물', '주차장·화장실'] }),
        realPlay({ name: '삼양검은모래해변', type: '해변 · 해수욕장', district: '제주시', regionLabel: '제주', features: ['검은 모래 해변', '산책로', '화장실·샤워실'] })
      ],
      medical: [
        realHospital('제주대학교병원', '제주시', '제주'),
        realHospital('제주한라병원', '제주시', '제주')
      ]
    }
  };

  /* ---------- 공통 필터 정의 ---------- */
  var MEDICAL_FILTERS = [
    { id: 'all', label: '전체' },
    { id: 'open', label: '지금 운영 중' },
    { id: '소아과', label: '소아과' },
    { id: '응급', label: '응급(24시간)' },
    { id: '야간', label: '야간' },
    { id: '주말', label: '주말' },
    { id: '약국', label: '약국' }
  ];

  var PRICE_FILTERS = [
    { id: 'all', label: '전체' },
    { id: 'large', label: '대형 (1만원 초과)' },
    { id: 'small', label: '소형 (1만원 이하)' }
  ];

  /* ---------- 시안 예시 데이터 생성 ---------- */
  function samplePlay(meta, cities) {
    var n = meta.name;
    var c = [
      cities[0],
      cities[1 % cities.length],
      cities[2 % cities.length],
      cities[3 % cities.length]
    ];
    return [
      {
        name: c[0] + ' 해맑은 실내놀이터',
        type: '시립 실내놀이터',
        district: c[0],
        address: n + ' ' + c[0] + ' 일대 (예시 주소)',
        price: '무료',
        priceNote: '2시간 이용 기준 · 사전 예약제',
        hours: '화~일 10:00~18:00 · 월 휴관',
        target: '영유아~초등 저학년',
        tier: 'free',
        kind: '공공 놀이터',
        features: ['수유실·기저귀 교환대', '유모차 보관 가능', '온라인 예약 우선']
      },
      {
        name: c[0] + ' 달빛근린공원 놀이터',
        type: '근린공원 어린이놀이터',
        district: c[0],
        address: n + ' ' + c[0] + ' 일대 (예시 주소)',
        price: '무료',
        priceNote: '상시 개방',
        hours: '매일 상시 개방 (조명 22:00 소등)',
        target: '3~9세',
        tier: 'free',
        kind: '일반 놀이터',
        features: ['그늘막·벤치', '탄성 포장', '화장실 도보 1분']
      },
      {
        name: c[1] + ' 다온 공공 키즈카페',
        type: '시·군·구 공공 키즈카페',
        district: c[1],
        address: n + ' ' + c[1] + ' 일대 (예시 주소)',
        price: '2,000원',
        priceNote: '2시간 이용 기준 · 보호자 1인 무료',
        hours: '매일 10:00~19:00 · 주말 운영',
        target: '6개월~9세',
        tier: 'under10k',
        kind: '공공 놀이터',
        features: ['보호자 휴게 공간', '간식 취식 가능', '주차 30분 무료']
      },
      {
        name: c[2] + ' 아늑 동네 키즈카페',
        type: '소형 실내 키즈카페',
        district: c[2],
        address: n + ' ' + c[2] + ' 일대 (예시 주소)',
        price: '6,000원',
        priceNote: '평일 2시간 기준 · 주말 8,000원',
        hours: '매일 10:00~20:00',
        target: '6개월~7세',
        tier: 'under10k',
        kind: '실내 키즈카페',
        features: ['소규모 정원제', '보호자 휴게 공간', '장난감 대여']
      },
      {
        name: c[1] + ' 별빛 어린이체험관',
        type: '어린이 체험형 놀이공간',
        district: c[1],
        address: n + ' ' + c[1] + ' 일대 (예시 주소)',
        price: '8,000원',
        priceNote: '1회 90분 · 어린이 1인 기준',
        hours: '화~일 10:00~18:00 · 월 휴관',
        target: '3~10세',
        tier: 'under10k',
        kind: '체험형 놀이공간',
        features: ['역할놀이·만들기 체험', '보호자 동반 필수', '예약제 운영']
      },
      {
        name: c[3] + ' 키즈플레이 대형점',
        type: '대형 실내 키즈카페',
        district: c[3],
        address: n + ' ' + c[3] + ' 일대 (예시 주소)',
        price: '12,000원',
        priceNote: '평일 2시간 기준 · 주말 15,000원',
        hours: '매일 10:00~21:00',
        target: '12개월~10세',
        tier: 'over10k',
        kind: '실내 키즈카페',
        features: ['트램폴린·볼풀·직업체험', '카페·식사 공간 넓음', '전용 주차']
      },
      {
        name: c[2] + ' 점프 트램폴린파크',
        type: '트램폴린 · 실내 놀이파크',
        district: c[2],
        address: n + ' ' + c[2] + ' 일대 (예시 주소)',
        price: '13,000원',
        priceNote: '1시간 이용 기준 · 양말 별도',
        hours: '매일 10:00~21:00',
        target: '4~12세',
        tier: 'over10k',
        kind: '체험형 놀이공간',
        features: ['트램폴린·에어바운스', '보호자 대기 공간', '온라인 예약 할인']
      }
    ];
  }

  function sampleMedical(meta, cities) {
    var n = meta.name;
    var c = [
      cities[0],
      cities[1 % cities.length],
      cities[2 % cities.length]
    ];
    return [
      {
        name: c[0] + ' 달빛어린이병원 (예시)',
        type: '소아과 · 야간·주말 진료',
        district: c[0],
        address: n + ' ' + c[0] + ' 일대 (예시 주소)',
        price: '진료비 항목별 상이',
        priceNote: '야간·공휴일 진료',
        hours: '평일 18:00~24:00 · 토·일 09:00~18:00',
        schedule: { is24h: false, weekday: [1080, 1440], sat: [540, 1080], sun: [540, 1080], holiday: [540, 1080] },
        target: '영유아~초등',
        tags: ['소아과', '야간', '주말'],
        features: ['야간 소아 진료', '토·일 진료', '예약·접수 확인 필요'],
        statusNote: '시안 예시 운영시간이에요 · 공휴일·점심시간·휴진은 방문 전 꼭 확인하세요.'
      },
      {
        name: c[1] + ' 새싹소아과 (예시)',
        type: '동네 소아과',
        district: c[1],
        address: n + ' ' + c[1] + ' 일대 (예시 주소)',
        price: '진료비 항목별 상이',
        priceNote: '예방접종·검진 가능',
        hours: '평일 09:00~19:00 · 토 09:00~13:00',
        schedule: { is24h: false, weekday: [540, 1140], sat: [540, 780], sun: null, holiday: null },
        target: '영유아~초등',
        tags: ['소아과', '주말'],
        features: ['예방접종·검진', '토요일 오전 진료', '인근 공영주차장 이용'],
        statusNote: '시안 예시 운영시간이에요 · 공휴일·점심시간·휴진은 방문 전 꼭 확인하세요.'
      },
      {
        name: c[2] + ' 밤길약국 (예시)',
        type: '야간 약국',
        district: c[2],
        address: n + ' ' + c[2] + ' 일대 (예시 주소)',
        price: '일반 의약품 · 조제 비용 상이',
        priceNote: '처방전 조제 가능',
        hours: '평일 09:00~23:00 · 토·일 10:00~22:00',
        schedule: { is24h: false, weekday: [540, 1380], sat: [600, 1320], sun: [600, 1320], holiday: [600, 1320] },
        target: '전 연령',
        tags: ['약국', '야간', '주말'],
        features: ['야간·주말 운영', '처방 조제 가능', '조제 소요 시간 확인 필요'],
        statusNote: '시안 예시 운영시간이에요 · 공휴일·점심시간·휴진은 방문 전 꼭 확인하세요.'
      }
    ];
  }

  function buildPrices(meta, cities) {
    var c = [
      cities[0],
      cities[1 % cities.length],
      cities[2 % cities.length],
      cities[3 % cities.length]
    ];
    var n = meta.name;
    return {
      notice: '가격은 시안용 예시 금액입니다. 실제 요금·할인은 시설 공지와 공식 채널에서 확인해 주세요. 보호자 입장료나 양말 구매비가 별도인 곳도 있어요.',
      tips: [
        '대형 키즈카페(1만원 초과)는 체험 시설이 많지만 주말 2시간권이 평일보다 2,000~3,000원 높은 경우가 많아요.',
        '소형·동네 키즈카페(1만원 이하)는 2시간권이 4,000~6,000원대로 가성비가 좋아요.',
        '무인 운영 매장은 보호자가 함께 놀아야 하고, 종일권이 시간권 2회보다 저렴한 경우가 많아요.'
      ],
      groups: [
        {
          id: 'large',
          label: '대형 키즈카페 (1만원 초과)',
          items: [
            { name: n + ' 키즈플레이 A', district: c[0], target: '12개월~10세', weekday: 12000, weekend: 15000, daypass: 25000, feature: '트램폴린·볼풀·직업체험' },
            { name: n + ' 플레이하우스 B', district: c[1], target: '12개월~9세', weekday: 11000, weekend: 14000, daypass: 22000, feature: '카페·식사 공간 넓음' },
            { name: n + ' 점프월드 C', district: c[2], target: '3~12세', weekday: 13000, weekend: 16000, daypass: 27000, feature: '트램폴린 특화·전용 주차' }
          ]
        },
        {
          id: 'small',
          label: '소형 키즈카페 (1만원 이하)',
          items: [
            { name: n + ' 동네키즈카페 D', district: c[1], target: '6개월~7세', weekday: 6000, weekend: 8000, daypass: 12000, feature: '소규모·보호자 휴게 공간' },
            { name: n + ' 아늑키즈 E', district: c[2], target: '6개월~6세', weekday: 5000, weekend: 7000, daypass: 11000, feature: '장난감 대여 연계' },
            { name: n + ' 무인키즈카페 F', district: c[3], target: '12개월~8세', weekday: 4000, weekend: 5500, daypass: 9000, feature: '무인 운영·시간권 중심' }
          ]
        }
      ]
    };
  }

  var TIER_LABEL = {};
  TIERS.forEach(function (t) { TIER_LABEL[t.id] = t.label; });

  function buildRegion(meta, index) {
    var cities = CITIES[meta.id] || [meta.name + ' 시내'];
    var refs = REAL_REFS[meta.id] || { play: [], medical: [] };

    var playItems = refs.play.concat(samplePlay(meta, cities)).map(function (item, i) {
      var copy = {};
      Object.keys(item).forEach(function (k) { copy[k] = item[k]; });
      copy.tags = [TIER_LABEL[copy.tier] || '', copy.kind || ''].concat(copy.tags || []);
      copy._order = i;
      return copy;
    });

    var medicalItems = refs.medical.concat(sampleMedical(meta, cities)).map(function (item) {
      return item;
    });

    /* 무료 → 1만원 이하 → 1만원 초과 순, 같은 단계에서는 실제 참고 → 예시 순 */
    var tierRank = { free: 0, under10k: 1, over10k: 2 };
    playItems.sort(function (a, b) {
      var d = (tierRank[a.tier] == null ? 9 : tierRank[a.tier]) - (tierRank[b.tier] == null ? 9 : tierRank[b.tier]);
      if (d !== 0) return d;
      return (b.real ? 1 : 0) - (a.real ? 1 : 0) || a._order - b._order;
    });

    var playCount = { free: 0, under10k: 0, over10k: 0 };
    playItems.forEach(function (it) { if (playCount[it.tier] != null) playCount[it.tier] += 1; });

    var prices = buildPrices(meta, cities);
    prices.filters = PRICE_FILTERS;

    return {
      id: meta.id,
      updatedAt: '2026-12-20',
      counts: {
        play: playItems.length,
        free: playCount.free,
        under10k: playCount.under10k,
        over10k: playCount.over10k,
        medical: medicalItems.length,
        prices: prices.groups.reduce(function (n, g) { return n + g.items.length; }, 0)
      },
      tabs: {
        play: {
          tabLabel: '놀이터·키즈카페',
          placeholder: '시설 검색 (예: 무료, 실내, 수원)',
          emptyText: '검색어나 필터를 바꿔 다시 찾아보세요. 예: "무료", "실내 키즈카페"',
          items: playItems
        },
        medical: {
          tabLabel: '소아과·병원·약국',
          placeholder: '병원·약국 검색 (예: 응급, 야간, 약국)',
          emptyText: '검색어나 필터를 바꿔 다시 찾아보세요. 예: "응급", "약국"',
          emptyTextOpen: '지금 시각 기준으로 운영 중인 병원·약국이 없어요. "전체"로 바꿔 확인해 보세요.',
          filters: MEDICAL_FILTERS,
          items: medicalItems
        },
        prices: prices
      }
    };
  }

  var DATA = {};
  REGIONS.forEach(function (meta, index) {
    DATA[meta.id] = buildRegion(meta, index);
  });

  window.YOOKAON_TIERS = TIERS;
  window.YOOKAON_KINDS = KINDS;
  window.YOOKAON_REGIONS = REGIONS;
  window.YOOKAON_DATA = DATA;
  window.YookaonData = {
    updatedAt: '2026-12-20',
    tiers: TIERS,
    tierLabel: TIER_LABEL,
    kinds: KINDS,
    regions: REGIONS,
    getRegion: function (id) { return DATA[id] || null; },
    getMeta: function (id) {
      for (var i = 0; i < REGIONS.length; i++) {
        if (REGIONS[i].id === id) return REGIONS[i];
      }
      return null;
    }
  };
})();
