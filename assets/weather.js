/* ==========================================================================
   육아온 — 헤더 날씨 칩 (현재 · 내일 · 7일 예보 팝오버 · 오전/오후)
   --------------------------------------------------------------------------
   · 현재 실황·오늘 남은 시간 강수는 기상청 단기예보 조회서비스(공공데이터포털 15084084)
     초단기실황 getUltraSrtNcst(기온·습도·풍속·1시간 강수량·강수형태) + 초단기예보
     getUltraSrtFcst(앞으로 6시간 강수형태·강수량)를 우선 표시한다
     → assets/data/weather_kma.js (window.WEATHER_KMA)를 동적으로 불러오고,
       3시간 넘게 오래됐거나 가까운 관측 지점(18곳)이 없으면 Open-Meteo 로 매끄럽게 폴백
   · 7일 주간 예보·내일·미세먼지는 지금처럼 Open-Meteo 보조 (API 키 없음 · CORS 허용 · 한국시간 Asia/Seoul)
   · 요청 1번(current + daily + hourly, forecast_days=7)으로 오늘·내일·7일 예보를 함께 받는다
   · 7일 예보 각 줄은 hourly를 오전(06–11시)·오후(12–17시)로 묶어
     더 '강한' 날씨(뇌우>눈>비>안개>흐림>맑음)와 최대 강수확률을 보여 준다
   · 7일 예보의 날짜 줄(button)을 누르면 위쪽 요약 카드가 그날 상세(최저·최고·
     체감 최저~최고·강수확률 최대·그날 00~23시 연속 눈/비 구간)로 바뀌고,
     '오늘' 줄을 누르면 오늘(현재)로 돌아온다
   · 미세·초미세는 Air Quality hourly(5일)로 날짜별 하루 평균을 내 보여 주고,
     예보 범위 밖(5일째 이후)은 '예보 범위 밖' 한 줄만 남긴다
   · 같은 요청의 daily(sunrise·sunset·uv_index_max)로 선택한 날짜의 일출·일몰(HH:MM)과
     자외선 최댓값·등급(낮음/보통/높음/매우 높음/위험)을 요약 카드 맨 아래 1줄로 보여 준다
   · 팝오버 아래 '📍 내 위치' 버튼 옆 한 줄에 '네이버 →' · '기상청 →' 바로가기(새 탭)
     — 네이버는 지금 보고 있는 지역명+날씨 검색 (예: 대구 → '대구 날씨')
   · 헤더 칩은 '🌤 6° · 7일 ▾' 한 줄 — 320px에서도 줄바꿈·가로 넘침 없이 표시
   · 허브(index.html)·할인행사(events/index.html) 기본 위치 우선순위
       ① 최근 24시간 내 저장된 '내 위치' GPS 캐시(yookaon_weather_geo_v1)
       ② 없으면 '📍 내 지역'(yookaon_home_region_v1, 예: chungnam → 충남)
       ③ 둘 다 없을 때만 서울
   · GPS '내 위치'는 무료 역지오코딩(BigDataCloud, 키 없음 · CORS)으로 실제 시·군·구명을 구해
     캐시에 { lat, lng, t, district }로 함께 저장하고, 제목을 '📍 충남 · 서산시'로 보여 주며
     네이버 날씨 검색어는 '_시·군·구 이름_'만으로 좁힌다(예: '서산시 날씨' — '충남 날씨'는
     도청 인근으로 열리는 문제 방지). 실패하면 시·도명('충남')으로 안전하게 폴백
   · 양방향 연동: 허브 '📍 내 지역'을 바꾸면 GPS 캐시를 해제하고 그 지역 날씨로 즉시 전환
     (yookaon:home-region-change) · '📍 내 위치' 성공 시 가장 가까운 시·도를
     계산해 팝오버·알약에는 그 시·도명(예: 대구)을 📍 아이콘과 함께 보여 주고,
     '내 지역'(yookaon_home_region_v1)에 저장하고 알린다 (yookaon:geo-region-change)
   · 지역(region/index.html): 주소의 id·district 로 지역/시군구 중심 좌표를 자동 선택
     ('📍 내 위치'를 누르면 그 위치로 전환하고 24시간 캐시에 저장)
   · 날씨 응답은 반올림한 좌표별 sessionStorage 에 15분 캐시
   · 위치는 localStorage 에 24시간 캐시 (GPS 권한 팝업은 버튼을 눌렀을 때만)
   · 네트워크 실패 시 조용히 짧은 안내만 표시하고 콘솔 오류를 내지 않는다
   ========================================================================== */
(function () {
  'use strict';

  var API = 'https://api.open-meteo.com/v1/forecast';
  var AIR_API = 'https://air-quality-api.open-meteo.com/v1/air-quality';
  var API_TTL = 15 * 60 * 1000;   /* 날씨 응답 캐시 15분 */
  var GEO_TTL = 24 * 60 * 60 * 1000;   /* 내 위치 캐시 24시간 */
  var API_KEY = 'yookaon_weather_v6_';   /* v6: 일출·일몰(sunrise/sunset)·자외선(uv_index_max) 포함 — v5 캐시 무효화 */
  var AIR_KEY = 'yookaon_air_v2_';        /* v2: 날짜별(5일) PM10·PM2.5 hourly 포함 — 15분 캐시 */
  var GEO_KEY = 'yookaon_weather_geo_v1';
  var HOME_REGION_KEY = 'yookaon_home_region_v1';   /* home-region.js '내 지역' (예: 'chungnam') */
  var KMA_VER = '20261228kma1';   /* assets/data/weather_kma.js 캐시버스터 */
  var KMA_TTL = 3 * 60 * 60 * 1000;   /* 기상청 초단기실황 유효 3시간 */
  /* 이 스크립트(weather.js) 옆의 data/weather_kma.js 경로 — 허브·지역 페이지 어디서든 같은 상대 경로 */
  var KMA_SRC = (function () {
    try {
      var sc = document.currentScript;
      var src = sc && sc.src ? sc.src : '';
      if (!src) {
        var ss = document.getElementsByTagName('script');
        for (var i = 0; i < ss.length; i++) {
          if (/\/weather\.js(\?|$)/.test(ss[i].src || '')) { src = ss[i].src; break; }
        }
      }
      if (src) return src.replace(/\/weather\.js(\?.*)?$/, '/data/weather_kma.js?v=' + KMA_VER);
    } catch (e) { /* noop */ }
    return '';
  })();
  var REGIONS = {
    seoul:     { name: '서울', lat: 37.5665, lng: 126.9780 },
    busan:     { name: '부산', lat: 35.1796, lng: 129.0756 },
    daegu:     { name: '대구', lat: 35.8714, lng: 128.6014 },
    incheon:   { name: '인천', lat: 37.4563, lng: 126.7052 },
    gwangju:   { name: '광주', lat: 35.1595, lng: 126.8526 },
    daejeon:   { name: '대전', lat: 36.3504, lng: 127.3845 },
    ulsan:     { name: '울산', lat: 35.5384, lng: 129.3114 },
    sejong:    { name: '세종', lat: 36.4800, lng: 127.2890 },
    gyeonggi:  { name: '경기', lat: 37.4138, lng: 127.5183 },
    gangwon:   { name: '강원', lat: 37.8813, lng: 127.7298 },
    chungbuk:  { name: '충북', lat: 36.6424, lng: 127.4890 },
    chungnam:  { name: '충남', lat: 36.6010, lng: 126.6608 },
    jeonbuk:   { name: '전북', lat: 35.8242, lng: 127.1480 },
    jeonnam:   { name: '전남', lat: 34.8679, lng: 126.9910 },
    gyeongbuk: { name: '경북', lat: 36.5684, lng: 128.7294 },
    gyeongnam: { name: '경남', lat: 35.2280, lng: 128.6811 },
    jeju:      { name: '제주', lat: 33.4996, lng: 126.5312 }
  };

  /* ---------- 시·군·구 중심 좌표 (지역 페이지 ?district= 자동 매칭용) ---------- */
  var DISTRICTS = {
    seoul: {
      '종로구': [37.5735, 126.9790], '중구': [37.5641, 126.9979], '용산구': [37.5324, 126.9905],
      '성동구': [37.5509, 127.0411], '광진구': [37.5384, 127.0823], '동대문구': [37.5744, 127.0403],
      '중랑구': [37.6063, 127.0927], '성북구': [37.6067, 127.0233], '강북구': [37.6396, 127.0257],
      '도봉구': [37.6688, 127.0471], '노원구': [37.6542, 127.0568], '은평구': [37.6027, 126.9291],
      '서대문구': [37.5791, 126.9368], '마포구': [37.5663, 126.9019], '양천구': [37.5169, 126.8664],
      '강서구': [37.5509, 126.8495], '구로구': [37.4954, 126.8874], '금천구': [37.4519, 126.9020],
      '영등포구': [37.5264, 126.8962], '동작구': [37.5124, 126.9393], '관악구': [37.4784, 126.9516],
      '서초구': [37.4837, 127.0324], '강남구': [37.5172, 127.0473], '송파구': [37.5145, 127.1059],
      '강동구': [37.5301, 127.1238]
    },
    busan: {
      '기장군': [35.2446, 129.2223], '북구': [35.1972, 128.9903], '강서구': [35.2122, 128.9805],
      '부산진구': [35.1629, 129.0532], '해운대구': [35.1631, 129.1636], '사하구': [35.1045, 128.9748],
      '사상구': [35.1527, 128.9910], '동래구': [35.2049, 129.0837], '연제구': [35.1762, 129.0798],
      '남구': [35.1365, 129.0842], '금정구': [35.2431, 129.0896], '영도구': [35.0909, 129.0667],
      '수영구': [35.1455, 129.1131], '서구': [35.0979, 129.0240], '동구': [35.1294, 129.0454],
      '중구': [35.1062, 129.0323]
    },
    daegu: {
      '북구': [35.8858, 128.5829], '달서구': [35.8299, 128.5326], '달성군': [35.7747, 128.4314],
      '동구': [35.8868, 128.6356], '수성구': [35.8583, 128.6306], '남구': [35.8461, 128.5977],
      '서구': [35.8717, 128.5596], '중구': [35.8693, 128.6062], '군위군': [36.2429, 128.5729]
    },
    incheon: {
      '서구': [37.5454, 126.6760], '남동구': [37.4472, 126.7313], '연수구': [37.4101, 126.6785],
      '미추홀구': [37.4636, 126.6500], '부평구': [37.5071, 126.7219], '계양구': [37.5374, 126.7370],
      '중구': [37.4738, 126.6214], '동구': [37.4740, 126.6420], '강화군': [37.7465, 126.4877],
      '옹진군': [37.4467, 126.6364], '영종구': [37.4900, 126.5200], '검단구': [37.5900, 126.6800],
      '서해구': [37.4500, 126.6000], '제물포구': [37.4650, 126.6400]
    },
    gwangju: {
      '북구': [35.1740, 126.9120], '광산구': [35.1395, 126.7936], '서구': [35.1520, 126.8895],
      '남구': [35.1330, 126.9020], '동구': [35.1460, 126.9230]
    },
    daejeon: {
      '유성구': [36.3623, 127.3566], '서구': [36.3554, 127.3837], '대덕구': [36.3466, 127.4157],
      '동구': [36.3120, 127.4549], '중구': [36.3254, 127.4213]
    },
    ulsan: {
      '울주군': [35.5223, 129.2425], '남구': [35.5438, 129.3298], '북구': [35.5827, 129.3609],
      '중구': [35.5691, 129.3322], '동구': [35.5048, 129.4165]
    },
    sejong: {
      '세종시': [36.4800, 127.2890], '조치원읍': [36.6000, 127.2950], '한솔동': [36.4800, 127.2500],
      '고운동': [36.5100, 127.2800], '아름동': [36.5150, 127.2450], '도담동': [36.5050, 127.2650],
      '나성동': [36.4800, 127.2890]
    },
    gyeonggi: {
      '수원시': [37.2636, 127.0286], '성남시': [37.4199, 127.1265], '고양시': [37.6584, 126.8320],
      '용인시': [37.2411, 127.1776], '부천시': [37.5034, 126.7660], '안산시': [37.3219, 126.8309],
      '안양시': [37.3925, 126.9568], '남양주시': [37.6360, 127.2165], '화성시': [37.1995, 126.8312],
      '평택시': [36.9921, 127.1129], '파주시': [37.7600, 126.7800], '의정부시': [37.7381, 127.0337],
      '시흥시': [37.3800, 126.8029], '김포시': [37.6153, 126.7156], '광주시': [37.4294, 127.2550],
      '하남시': [37.5393, 127.2148], '오산시': [37.1499, 127.0770], '이천시': [37.2723, 127.4350],
      '양주시': [37.7853, 127.0456], '안성시': [37.0079, 127.2797], '구리시': [37.5943, 127.1296],
      '군포시': [37.3617, 126.9352], '의왕시': [37.3447, 126.9684], '포천시': [37.8949, 127.2003],
      '양평군': [37.4917, 127.4877], '여주시': [37.2982, 127.6367], '동두천시': [37.9035, 127.0605],
      '과천시': [37.4292, 126.9876], '가평군': [37.8315, 127.5095], '연천군': [38.0967, 127.0747],
      '광명시': [37.4785, 126.8646]
    },
    gangwon: {
      '춘천시': [37.8813, 127.7298], '원주시': [37.3422, 127.9202], '강릉시': [37.7519, 128.8761],
      '홍천군': [37.6969, 127.8887], '동해시': [37.5247, 129.1143], '속초시': [38.2070, 128.5918],
      '삼척시': [37.4499, 129.1653], '인제군': [38.0697, 128.1707], '철원군': [38.1468, 127.3134],
      '양구군': [38.1101, 127.9897], '영월군': [37.1836, 128.4618], '횡성군': [37.4915, 127.9847],
      '평창군': [37.3705, 128.3902], '정선군': [37.3806, 128.6609], '태백시': [37.1641, 128.9856],
      '고성군': [38.3806, 128.4677], '화천군': [38.1064, 127.7084], '양양군': [38.0754, 128.6191]
    },
    chungnam: {
      '아산시': [36.7898, 127.0018], '천안시': [36.8151, 127.1139], '당진시': [36.8931, 126.6281],
      '서산시': [36.7849, 126.4503], '보령시': [36.3334, 126.6128], '예산군': [36.6826, 126.8453],
      '홍성군': [36.6010, 126.6608], '논산시': [36.1871, 127.0987], '태안군': [36.7456, 126.2991],
      '공주시': [36.4465, 127.1190], '금산군': [36.1089, 127.4881], '부여군': [36.2757, 126.9098],
      '서천군': [36.0803, 126.6917], '계룡시': [36.2745, 127.2486], '청양군': [36.4591, 126.8020]
    },
    chungbuk: {
      '충주시': [36.9910, 127.9259], '청주시': [36.6424, 127.4890], '제천시': [37.1326, 128.1910],
      '진천군': [36.8553, 127.4355], '음성군': [36.9402, 127.6901], '증평군': [36.7850, 127.5810],
      '단양군': [36.9847, 128.3655], '괴산군': [36.8150, 127.7860], '옥천군': [36.3065, 127.5713],
      '영동군': [36.1750, 127.7760], '보은군': [36.4894, 127.7299]
    },
    jeonbuk: {
      '전주시': [35.8242, 127.1480], '익산시': [35.9483, 126.9577], '군산시': [35.9676, 126.7368],
      '남원시': [35.4164, 127.3905], '완주군': [35.9047, 127.1620], '김제시': [35.8035, 126.8808],
      '정읍시': [35.5699, 126.8558], '진안군': [35.7917, 127.4249], '고창군': [35.4356, 126.7019],
      '임실군': [35.6178, 127.2890], '부안군': [35.7317, 126.7335], '무주군': [36.0070, 127.6606],
      '순창군': [35.3744, 127.1373], '장수군': [35.6473, 127.5212]
    },
    jeonnam: {
      '여수시': [34.7604, 127.6622], '순천시': [34.9506, 127.4872], '목포시': [34.8118, 126.3922],
      '광양시': [34.9407, 127.6959], '나주시': [35.0158, 126.7108], '완도군': [34.3110, 126.7550],
      '해남군': [34.5739, 126.5987], '무안군': [34.9903, 126.4815], '고흥군': [34.6112, 127.2849],
      '구례군': [35.2024, 127.4630], '담양군': [35.3212, 126.9881], '영광군': [35.2772, 126.5119],
      '화순군': [35.0645, 126.9867], '보성군': [34.7715, 127.0803], '장흥군': [34.6815, 126.9069],
      '함평군': [35.0659, 126.5160], '곡성군': [35.2820, 127.2920], '영암군': [34.8002, 126.6965],
      '장성군': [35.3019, 126.7849], '진도군': [34.4868, 126.2635], '강진군': [34.6422, 126.7673],
      '신안군': [34.8335, 126.3510]
    },
    gyeongbuk: {
      '구미시': [36.1195, 128.3440], '포항시': [36.0190, 129.3435], '경산시': [35.8250, 128.7410],
      '경주시': [35.8562, 129.2247], '안동시': [36.5684, 128.7294], '문경시': [36.5866, 128.1867],
      '영주시': [36.8057, 128.6240], '영천시': [35.9733, 128.9386], '김천시': [36.1398, 128.1136],
      '상주시': [36.4109, 128.1591], '예천군': [36.6577, 128.4522], '칠곡군': [35.9953, 128.4016],
      '의성군': [36.3527, 128.6972], '울진군': [36.9931, 129.4004], '성주군': [35.9189, 128.2829],
      '영덕군': [36.4150, 129.3657], '청도군': [35.6471, 128.7340], '청송군': [36.4360, 129.0570],
      '봉화군': [36.8931, 128.7324], '고령군': [35.7263, 128.2626], '영양군': [36.6664, 129.1125],
      '울릉군': [37.4844, 130.9057]
    },
    gyeongnam: {
      '양산시': [35.3350, 129.0370], '김해시': [35.2342, 128.8894], '진주시': [35.1800, 128.1076],
      '창원시': [35.2280, 128.6811], '거제시': [34.8804, 128.6211], '밀양시': [35.5037, 128.7468],
      '통영시': [34.8544, 128.4331], '사천시': [35.0038, 128.0642], '거창군': [35.6866, 127.9096],
      '함안군': [35.2726, 128.4062], '남해군': [34.8376, 127.8927], '의령군': [35.3222, 128.2617],
      '창녕군': [35.5446, 128.4922], '합천군': [35.5666, 128.1660], '함양군': [35.5204, 127.7253],
      '고성군': [34.9732, 128.3223], '산청군': [35.4156, 127.8735], '하동군': [35.0670, 127.7514]
    },
    jeju: {
      '제주시': [33.4996, 126.5312], '서귀포시': [33.2541, 126.5601],
      '노형동': [33.4840, 126.4770], '도련일동': [33.5120, 126.5800]
    }
  };

  /* ---------- 팝오버 빠른 지역 칩 ---------- */
  var QUICK = [
    { id: 'seoul',   label: '서울',        regionId: 'seoul',    district: '',       lat: 37.5665, lng: 126.9780 },
    { id: 'busan',   label: '부산',        regionId: 'busan',    district: '',       lat: 35.1796, lng: 129.0756 },
    { id: 'daejeon', label: '대전',        regionId: 'daejeon',  district: '',       lat: 36.3504, lng: 127.3845 },
    { id: 'daegu',   label: '대구',        regionId: 'daegu',    district: '',       lat: 35.8714, lng: 128.6014 },
    { id: 'gwangju', label: '광주',        regionId: 'gwangju',  district: '',       lat: 35.1595, lng: 126.8526 },
    { id: 'jeju',    label: '제주',        regionId: 'jeju',     district: '',       lat: 33.4996, lng: 126.5312 },
    { id: 'seosan',  label: '충남 · 서산시', regionId: 'chungnam', district: '서산시', lat: 36.7849, lng: 126.4503 }
  ];

  /* ---------- WMO 날씨 코드 → [아이콘, 설명] ---------- */
  var WMO = {
    0: ['☀️', '맑음'],
    1: ['🌤️', '대체로 맑음'],
    2: ['⛅', '구름 조금'],
    3: ['☁️', '흐림'],
    45: ['🌫️', '안개'],
    48: ['🌫️', '안개'],
    51: ['🌦️', '약한 이슬비'],
    53: ['🌦️', '이슬비'],
    55: ['🌦️', '짙은 이슬비'],
    56: ['🌧️', '어는 이슬비'],
    57: ['🌧️', '어는 이슬비'],
    61: ['🌧️', '약한 비'],
    63: ['🌧️', '비'],
    65: ['🌧️', '강한 비'],
    66: ['🌧️', '어는 비'],
    67: ['🌧️', '어는 비'],
    71: ['❄️', '약한 눈'],
    73: ['❄️', '눈'],
    75: ['❄️', '강한 눈'],
    77: ['🌨️', '눈 입자'],
    80: ['🌦️', '약한 소나기'],
    81: ['🌦️', '소나기'],
    82: ['🌦️', '강한 소나기'],
    85: ['🌨️', '눈 소나기'],
    86: ['🌨️', '강한 눈 소나기'],
    95: ['⛈️', '천둥번개'],
    96: ['⛈️', '천둥번개 · 우박'],
    99: ['⛈️', '천둥번개 · 우박']
  };
  function wmo(code) {
    var found = WMO[code];
    return found || ['⛅', '구름 조금'];
  }

  /* ---------- 기상청 공식 API(15084084) 초단기실황·초단기예보 ---------- */
  /* PTY 강수형태: 0 없음, 1 비, 2 비/눈, 3 눈, 5 빗방울, 6 빗방울·눈날림, 7 눈날림 */
  var KMA_PTY = {
    1: ['🌧️', '비'],
    2: ['🌨️', '비/눈'],
    3: ['❄️', '눈'],
    5: ['🌦️', '빗방울'],
    6: ['🌨️', '빗방울·눈날림'],
    7: ['🌨️', '눈날림']
  };
  /* SKY 하늘상태: 1 맑음, 3 구름많음, 4 흐림 */
  var KMA_SKY = {
    1: ['☀️', '맑음'],
    3: ['⛅', '구름많음'],
    4: ['☁️', '흐림']
  };
  function haversineKm(lat1, lng1, lat2, lng2) {
    var R = 6371;
    var d2r = Math.PI / 180;
    var p1 = lat1 * d2r, p2 = lat2 * d2r;
    var dp = (lat2 - lat1) * d2r, dl = (lng2 - lng1) * d2r;
    var a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
  }
  function kmaFresh(at) {
    if (!at) return false;
    var t = Date.parse(at);
    if (!isFinite(t)) return false;
    var age = Date.now() - t;
    return age <= KMA_TTL && age >= -60 * 60 * 1000;
  }
  /* 현재 위치(loc)에 맞는 기상청 관측 지점(18곳) 선택 — 3시간 넘게 오래됐으면 null(Open-Meteo 帎용) */
  function pickKma(loc) {
    var w = window.WEATHER_KMA;
    if (!w || !w.regions || !loc) return null;
    var regions = w.regions;
    var lat = Number(loc.lat), lng = Number(loc.lng);
    if (!isFinite(lat) || !isFinite(lng)) return null;
    var bestId = '', bestD = Infinity;
    for (var id in regions) {
      if (!Object.prototype.hasOwnProperty.call(regions, id)) continue;
      var r = regions[id];
      if (!r || r.lat == null || r.lng == null) continue;
      var d = haversineKm(lat, lng, Number(r.lat), Number(r.lng));
      if (d < bestD) { bestD = d; bestId = id; }
    }
    var pickId = '';
    var seosanD = regions.seosan ? haversineKm(lat, lng, Number(regions.seosan.lat), Number(regions.seosan.lng)) : Infinity;
    /* ① 서산시·서산 좌표 근처(15km) → seosan ② 시군구 중심이 있으면 가까운 지점(40km)
       ③ 충남(regionId=chungnam) → seosan ④ 같은 regionId 지점 ⑤ 좌표에서 가장 가까운 지점(40km) */
    if (loc.district && String(loc.district).indexOf('서산') === 0 && regions.seosan) pickId = 'seosan';
    else if (regions.seosan && seosanD <= 15) pickId = 'seosan';
    else if (loc.district && bestId && bestD <= 40) pickId = bestId;
    else if (loc.regionId === 'chungnam' && regions.seosan) pickId = 'seosan';
    else if (loc.regionId && regions[loc.regionId]) pickId = loc.regionId;
    else if (bestId && bestD <= 40) pickId = bestId;
    if (!pickId) return null;
    var e = regions[pickId];
    if (!e || !e.obs) return null;
    var at = e.obsAt || w.updatedAt;
    if (!kmaFresh(at)) return null;
    return { id: pickId, entry: e, at: at };
  }
  function kmaCurrent() {
    var k = state.kma;
    if (!k || !k.entry || !k.entry.obs) return null;
    if (!kmaFresh(k.at)) return null;
    return k;
  }
  /* 실황 PTY(눈/비/비눈) 우선, 없으면 SKY(맑음/구름많음/흐림) — wmo() 와 같은 [아이콘, 설명] 배열 */
  function kmaWeather(entry) {
    var obs = entry && entry.obs ? entry.obs : {};
    var pty = obs.pty == null ? 0 : Number(obs.pty);
    if (KMA_PTY[pty]) return KMA_PTY[pty];
    var sky = entry && entry.sky != null ? Number(entry.sky) : 0;
    if (KMA_SKY[sky]) return KMA_SKY[sky];
    return ['⛅', '구름 조금'];
  }
  function kmaTemp(entry) {
    var t = entry && entry.obs ? rawNum(entry.obs.temp) : null;
    if (t == null) return null;
    var r = Math.round(t);
    return r === 0 ? 0 : r;
  }
  /* 기상청 체감온도 산출식 — 5~9월 습도(Stull 습구온도), 10~4월 풍속(기온 10℃↓·풍속 1.3m/s↑) */
  function kmaFeels(obs) {
    if (!obs) return null;
    var t = rawNum(obs.temp);
    if (t == null) return null;
    var now = seoulNow();
    var month = Number(String(now.date).slice(5, 7));
    if (month >= 5 && month <= 9) {
      var rh = rawNum(obs.reh);
      if (rh == null) return null;
      var tw = t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh)
        - Math.atan(rh - 1.67633) + 0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035;
      var at = -0.2442 + 0.55399 * tw + 0.45535 * t - 0.0022 * tw * tw + 0.00278 * tw * t + 3.0;
      return Math.round(at) || 0;
    }
    if (t <= 10) {
      var ws = rawNum(obs.wsd);
      if (ws == null || ws < 1.3) return Math.round(t) || 0;
      var v = ws * 3.6;
      var v16 = Math.pow(v, 0.16);
      var wct = 13.12 + 0.6215 * t - 11.37 * v16 + 0.3965 * v16 * t;
      return Math.round(wct) || 0;
    }
    return Math.round(t) || 0;
  }
  /* 오늘(지금~23시) 시간별 강수 재료 — KMA 초단기실황(현재)·초단기예보(6시간) 우선, 그 뒤 시간은 Open-Meteo */
  function kmaTodayHours(d, kma) {
    if (!kma || !d) return null;
    var now = seoulNow();
    if (d.dayDate !== now.date) return null;
    var e = kma.entry;
    var obs = e.obs || {};
    var byHour = {};
    var fc = e.fcst || [];
    var todayNum = now.date.replace(/-/g, '');
    for (var i = 0; i < fc.length; i++) {
      var f = fc[i];
      if (!f || String(f.date) !== todayNum) continue;
      var fh = Math.floor(Number(f.time) / 100);
      if (!isFinite(fh)) continue;
      byHour[fh] = { h: fh, pty: f.pty == null ? 0 : Number(f.pty), rn1: f.rn1, rn1Text: f.rn1Text };
    }
    /* 현재 시각은 실황 관측(PTY)이 우선 */
    byHour[now.hour] = { h: now.hour, pty: obs.pty == null ? 0 : Number(obs.pty), rn1: obs.rn1, rn1Text: obs.rn1Text };
    var om = {};
    if (d.dayHours) {
      for (var j = 0; j < d.dayHours.length; j++) om[d.dayHours[j].h] = d.dayHours[j];
    }
    var out = [];
    for (var hh = now.hour; hh <= 23; hh++) {
      if (Object.prototype.hasOwnProperty.call(byHour, hh)) out.push(byHour[hh]);
      else if (om[hh]) out.push(om[hh]);
      else out.push({ h: hh, code: null, pop: null });
    }
    return out;
  }
  /* 날씨 코드 '강한 순' 순위 — 오전/오후 대표 날씨를 고를 때 사용 (뇌우>눈·어는비>비>안개>흐림>구름>맑음) */
  function codeRank(c) {
    var n = Number(c);
    if (!isFinite(n)) return -1;
    if (n >= 95) return 7000 + n;
    if ((n >= 71 && n <= 77) || n === 85 || n === 86 || n === 56 || n === 57 || n === 66 || n === 67) return 6000 + n;
    if ((n >= 51 && n <= 67) || n === 80 || n === 81 || n === 82) return 5000 + n;
    if (n === 45 || n === 48) return 4000 + n;
    if (n === 3) return 3000 + n;
    if (n === 2) return 2000 + n;
    if (n === 1) return 1000 + n;
    return n;
  }
  /* hourly 응답 → 날짜별 오전(06–11시)·오후(12–17시) 대표 날씨 코드 + 최대 강수확률 */
  function summarizeHalves(json) {
    var out = {};
    var hourly = json && json.hourly ? json.hourly : {};
    var hTimes = hourly.time || [];
    var hCodes = hourly.weather_code || [];
    var hPops = hourly.precipitation_probability || [];
    for (var h = 0; h < hTimes.length; h++) {
      var ts = String(hTimes[h] || '');
      if (ts.length < 13) continue;
      var hour = Number(ts.slice(11, 13));
      if (!isFinite(hour)) continue;
      var part = (hour >= 6 && hour <= 11) ? 'am' : (hour >= 12 && hour <= 17 ? 'pm' : '');
      if (!part) continue;
      var date = ts.slice(0, 10);
      var day = out[date] || (out[date] = {
        am: { rank: -1, code: null, pop: null },
        pm: { rank: -1, code: null, pop: null }
      });
      var cell = day[part];
      var code = numCode(hCodes[h], 0);
      var rank = codeRank(code);
      if (rank > cell.rank) { cell.rank = rank; cell.code = code; }
      var pop = numInt(hPops[h]);
      if (pop != null && (cell.pop == null || pop > cell.pop)) cell.pop = pop;
    }
    return out;
  }

  /* ---------- 오늘 시간대별 강수 요약 재료 (현재 시각 ~ 23시) ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /* 한국시간(Asia/Seoul = UTC+9) 기준 오늘 날짜·현재 시 */
  function seoulNow() {
    var t = new Date(Date.now() + 9 * 3600 * 1000);
    return {
      date: t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()),
      hour: t.getUTCHours()
    };
  }
  /* hourly 응답(7일 × 24시간)을 날짜별 시간 목록 {h, code, pop}으로 묶는다 */
  function hoursByDate(json) {
    var out = {};
    var hourly = json && json.hourly ? json.hourly : {};
    var hTimes = hourly.time || [];
    var hCodes = hourly.weather_code || [];
    var hPops = hourly.precipitation_probability || [];
    for (var h = 0; h < hTimes.length; h++) {
      var ts = String(hTimes[h] || '');
      if (ts.length < 13) continue;
      var date = ts.slice(0, 10);
      var hour = Number(ts.slice(11, 13));
      if (!isFinite(hour)) continue;
      var list = out[date] || (out[date] = []);
      list.push({ h: hour, code: numCode(hCodes[h], 0), pop: numInt(hPops[h]) });
    }
    return out;
  }
  function isSnowCode(code) {
    var c = Number(code);
    return (c >= 71 && c <= 77) || c === 85 || c === 86;
  }
  function hourLabel(h) {
    if (h === 0) return '자정';
    if (h < 6) return '새벽 ' + h + '시';
    if (h < 12) return '오전 ' + h + '시';
    if (h === 12) return '오후 12시';
    if (h <= 21) return '오후 ' + (h - 12) + '시';
    return '밤 ' + (h - 12) + '시';
  }
  function precipCat(it) {
    if (it.pty != null) {
      var p = Number(it.pty);
      if (p === 2 || p === 6) return 'mixed';
      if (p === 3 || p === 7) return 'snow';
      return 'rain';
    }
    if (it.code != null && it.code >= 51 && isSnowCode(it.code)) return 'snow';
    return 'rain';
  }
  function precipWet(it) {
    if (it.pty != null) return Number(it.pty) !== 0;
    return (it.pop != null && it.pop >= 30) || (it.code != null && it.code >= 51);
  }
  function segText(seg) {
    var type = (seg.mixed > 0 || (seg.snow > 0 && seg.rain > 0)) ? '비/눈'
      : ((seg.snow > 0 && seg.rain === 0) ? '눈' : '비');
    var range = seg.start === seg.end ? hourLabel(seg.start)
      : hourLabel(seg.start) + '~' + (seg.end === 23 ? '밤' : hourLabel(seg.end));
    var extra = '';
    if (seg.amtMax != null && seg.amtMax >= 1) extra = ' (' + seg.amtMax + 'mm)';
    else if (seg.amtMinText) extra = ' (' + seg.amtMinText + ')';
    else if (seg.maxPop >= 30) extra = ' (' + seg.maxPop + '%)';
    return range + ' ' + type + extra;
  }
  /* fromHour~toHour 사이 강수확률 30%↑ 또는 눈/비 코드·강수형태(PTY)인 연속 구간 → 짧은 한 줄 요약 재료 */
  function precipSegments(hours, fromHour, toHour) {
    if (!hours || !hours.length) return null;
    var segs = [];
    var cur = null;
    for (var i = 0; i < hours.length; i++) {
      var it = hours[i];
      if (it.h < fromHour || it.h > toHour) continue;
      if (!precipWet(it)) { cur = null; continue; }
      var cat = precipCat(it);
      /* 비↔눈이 직접 바뀔 때만 구간을 나누고, 비/눈(mixed)은 이웃 구간에 합친다 */
      var split = !cur || cur.end !== it.h - 1 ||
        ((cur.cat === 'rain' && cat === 'snow') || (cur.cat === 'snow' && cat === 'rain'));
      if (split) {
        cur = { start: it.h, end: it.h, cat: cat, snow: 0, rain: 0, mixed: 0,
                maxPop: 0, amtMax: null, amtMinText: '' };
        segs.push(cur);
      } else {
        cur.end = it.h;
        if (cat === 'mixed') cur.cat = 'mixed';
      }
      if (it.pop != null && it.pop > cur.maxPop) cur.maxPop = it.pop;
      if (it.pty != null) {
        if (cat === 'snow') cur.snow++;
        else if (cat === 'mixed') cur.mixed++;
        else cur.rain++;
      } else if (it.code != null && it.code >= 51) {
        if (isSnowCode(it.code)) cur.snow++; else cur.rain++;
      }
      if (it.rn1 != null && it.rn1 > 0) {
        if (cur.amtMax == null || it.rn1 > cur.amtMax) cur.amtMax = it.rn1;
      } else if (it.rn1Text && /미만/.test(it.rn1Text) && !cur.amtMinText) {
        cur.amtMinText = it.rn1Text;
      }
    }
    if (!segs.length) return null;
    var texts = [];
    for (var j = 0; j < segs.length && j < 2; j++) texts.push(segText(segs[j]));
    if (segs.length > 2) texts[texts.length - 1] += ' 외 ' + (segs.length - 2) + '구간';
    var snowOnly = segs[0].snow > 0 && segs[0].rain === 0 && segs[0].mixed === 0;
    return { texts: texts, icon: snowOnly ? '❄️' : '🌧️' };
  }
  /* 오늘 남은 시간(지금~23시) — 없으면 null(줄 숨김, 기존과 동일). 기상청 실황·초단기예보 우선 */
  function precipSummary(data) {
    if (!data || !data.dayDate || !data.dayHours || !data.dayHours.length) return null;
    var now = seoulNow();
    if (data.dayDate !== now.date) return null;
    var kma = kmaCurrent();
    var hours = kma ? kmaTodayHours(data, kma) : null;
    return precipSegments(hours || data.dayHours, now.hour, 23);
  }
  /* 다른 날 하루 전체(00~23시) — 눈/비가 없으면 '눈·비 소식 없음' 한 줄 */
  function dayPrecipSummary(day) {
    if (!day || !day.hours || !day.hours.length) return null;
    var seg = precipSegments(day.hours, 0, 23);
    if (seg) return seg;
    var w = wmo(day.code);
    return { texts: ['눈·비 소식 없음'], icon: w[0], dry: true };
  }

  /* ---------- 미세먼지 등급 (환경부 기준) · Open-Meteo Air Quality ---------- */
  function airGrade(kind, v) {
    var n = Number(v);
    if (v == null || !isFinite(n)) return null;
    if (kind === 'pm25') {
      if (n <= 15) return { key: 'good', label: '좋음' };
      if (n <= 35) return { key: 'mod', label: '보통' };
      if (n <= 75) return { key: 'bad', label: '나쁨' };
      return { key: 'vbad', label: '매우나쁨' };
    }
    if (n <= 30) return { key: 'good', label: '좋음' };
    if (n <= 80) return { key: 'mod', label: '보통' };
    if (n <= 150) return { key: 'bad', label: '나쁨' };
    return { key: 'vbad', label: '매우나쁨' };
  }
  function airHTML(air) {
    if (!air) return '';
    var parts = [];
    if (air.pm10 != null) {
      var g10 = airGrade('pm10', air.pm10);
      if (g10) parts.push('<span class="wp-air-item is-' + g10.key + '">미세 <b>' + g10.label + '</b> <em>(' + air.pm10 + ')</em></span>');
    }
    if (air.pm25 != null) {
      var g25 = airGrade('pm25', air.pm25);
      if (g25) parts.push('<span class="wp-air-item is-' + g25.key + '">초미세 <b>' + g25.label + '</b> <em>(' + air.pm25 + ')</em></span>');
    }
    return parts.join('<span class="wp-air-sep" aria-hidden="true"> · </span>');
  }

  /* ---------- 자외선(UV) 등급 (WHO 기준) · 일출·일몰 ---------- */
  function uvGrade(v) {
    var n = Number(v);
    if (v == null || !isFinite(n)) return null;
    if (n < 3) return { key: 'low', label: '낮음' };
    if (n < 6) return { key: 'mod', label: '보통' };
    if (n < 8) return { key: 'high', label: '높음' };
    if (n < 11) return { key: 'vhigh', label: '매우 높음' };
    return { key: 'ext', label: '위험' };
  }
  /* Open-Meteo daily.sunrise/sunset 'YYYY-MM-DDTHH:MM' → 'HH:MM' (timezone=Asia/Seoul) */
  function hhmm(v) {
    var m = /T(\d{2}:\d{2})/.exec(String(v || ''));
    return m ? m[1] : '';
  }
  function round1(v) {
    var n = rawNum(v);
    return n == null ? null : Math.round(n * 10) / 10;
  }

  /* ---------- 요일 (daily.time 'YYYY-MM-DD' → 한국 날짜 기준 요일) ---------- */
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  function weekdayOf(timeStr) {
    var parts = String(timeStr || '').split('-');
    if (parts.length !== 3) return '';
    var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(dt.getTime())) return '';
    return WEEKDAYS[dt.getDay()] || '';
  }
  function localDateStr(offset) {
    var t = new Date();
    t.setDate(t.getDate() + offset);
    var m = t.getMonth() + 1, d = t.getDate();
    return t.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }

  /* ---------- 작은 도우미 ---------- */
  function getParam(name) {
    var m = new RegExp('[?&]' + name + '=([^&]*)').exec(window.location.search);
    if (!m) return '';
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
  }
  function numInt(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? Math.round(n) : null;
  }
  function rawNum(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function numCode(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback == null ? 0 : fallback;
    var n = Number(v);
    return isFinite(n) ? n : (fallback == null ? 0 : fallback);
  }
  function readSession(key) {
    try {
      var raw = window.sessionStorage.getItem(key);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch (e) { return null; }
  }
  function writeSession(key, value) {
    try { window.sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* noop */ }
  }
  function readGeo() {
    try {
      var raw = window.localStorage.getItem(GEO_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || !isFinite(obj.lat) || !isFinite(obj.lng)) return null;
      if (!obj.t || Date.now() - obj.t > GEO_TTL) return null;
      return { lat: Number(obj.lat), lng: Number(obj.lng), district: obj.district ? String(obj.district) : '' };
    } catch (e) { return null; }
  }
  function writeGeo(lat, lng, district) {
    try {
      window.localStorage.setItem(GEO_KEY, JSON.stringify({ lat: lat, lng: lng, t: Date.now(), district: district ? String(district) : '' }));
    } catch (e) { /* noop */ }
  }
  /* '📍 내 지역' — REGIONS 에 있는 시·도 id 일 때만 인정한다 */
  function readHomeRegion() {
    try {
      var raw = window.localStorage.getItem(HOME_REGION_KEY);
      if (!raw) return '';
      var id = String(raw).trim().toLowerCase();
      return REGIONS[id] ? id : '';
    } catch (e) { return ''; }
  }
  function homeLocation(id) {
    if (id === 'seoul') {
      return { key: 'chip:seoul', regionId: 'seoul', district: '', label: REGIONS.seoul.name, lat: REGIONS.seoul.lat, lng: REGIONS.seoul.lng };
    }
    var reg = REGIONS[id];
    return { key: 'home-region', regionId: id, district: '', label: reg.name, lat: reg.lat, lng: reg.lng };
  }
  /* 좌표 → 17개 시·도(REGIONS) 중 가장 가까운 id (하버사인) — '내 위치'를 '내 지역'으로 자동 연동 */
  function nearestRegionId(lat, lng) {
    var bestId = '', bestD = Infinity;
    for (var id in REGIONS) {
      if (!Object.prototype.hasOwnProperty.call(REGIONS, id)) continue;
      var r = REGIONS[id];
      var d = haversineKm(lat, lng, Number(r.lat), Number(r.lng));
      if (d < bestD) { bestD = d; bestId = id; }
    }
    return bestId;
  }

  /* 좌표 → '내 위치' 위치 객체 — 팝오버·알약에는 가장 가까운 시·도명(예: 대구)을 보여 주고,
     GPS 기준임은 gps: true 로 표시한다(작은 📍 아이콘). 역지오코딩으로 받은 시·군·구명
     (district, 예: 서산시)이 있으면 '충남 · 서산시'로 제목을 좁힌다 */
  function geoLocation(lat, lng, district) {
    var nearId = nearestRegionId(lat, lng);
    var reg = nearId ? REGIONS[nearId] : null;
    var d = district ? String(district).trim() : '';
    return {
      key: 'geo',
      regionId: nearId || '',
      district: d,
      label: reg ? (reg.name + (d ? ' · ' + d : '')) : (d || '내 위치'),
      gps: true,
      lat: lat,
      lng: lng
    };
  }

  /* ---------- GPS 좌표 → 시·군·구명 (무료 클라이언트 역지오코딩 · BigDataCloud) ---------- */
  var GEO_REV_API = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
  function looksDistrict(s) {
    var v = String(s || '').trim();
    return /^[가-힣]{1,6}(시|군|구)$/.test(v) ? v : '';
  }
  /* 응답 → 시·군·구명 (city → administrative(adminLevel 6) → 목록 순) */
  function districtFromGeoJson(json) {
    if (!json || typeof json !== 'object') return '';
    var d = looksDistrict(json.city);
    if (d) return d;
    var list = json.localityInfo && json.localityInfo.administrative ? json.localityInfo.administrative : [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      if (Number(list[i].adminLevel) === 6 || Number(list[i].order) === 6) {
        d = looksDistrict(list[i].name);
        if (d) return d;
      }
    }
    for (i = 0; i < list.length; i++) {
      d = list[i] ? looksDistrict(list[i].name) : '';
      if (d) return d;
    }
    return '';
  }
  /* 실패·오프라인 대비: 등록된 시·군·구 중심 좌표 중 30km 안 가장 가까운 곳 */
  function nearestDistrictName(lat, lng, regionId) {
    var best = '', bestD = 30;
    var ids = regionId && DISTRICTS[regionId] ? [regionId] : Object.keys(DISTRICTS);
    for (var i = 0; i < ids.length; i++) {
      var map = DISTRICTS[ids[i]];
      if (!map) continue;
      for (var k in map) {
        if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
        var dd = haversineKm(lat, lng, map[k][0], map[k][1]);
        if (dd < bestD) { bestD = dd; best = k; }
      }
    }
    return best;
  }
  function fetchGeoDistrict(lat, lng, regionId, done) {
    var finished = false;
    function finish(name) {
      if (finished) return;
      finished = true;
      done(name || '');
    }
    if (typeof window.fetch !== 'function') { finish(nearestDistrictName(lat, lng, regionId)); return; }
    var timer = setTimeout(function () { finish(nearestDistrictName(lat, lng, regionId)); }, 4000);
    try {
      window.fetch(GEO_REV_API + '?latitude=' + Number(lat).toFixed(4) + '&longitude=' + Number(lng).toFixed(4) + '&localityLanguage=ko', { mode: 'cors' })
        .then(function (res) {
          if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
          return res.json();
        })
        .then(function (json) {
          clearTimeout(timer);
          finish(districtFromGeoJson(json) || nearestDistrictName(lat, lng, regionId));
        })
        .catch(function () {
          clearTimeout(timer);
          finish(nearestDistrictName(lat, lng, regionId));
        });
    } catch (e) {
      clearTimeout(timer);
      finish(nearestDistrictName(lat, lng, regionId));
    }
  }
  /* GPS 위치의 시·군·구명을 받아 제목('충남 · 서산시')·네이버 검색어('서산시 날씨')를 좁히고
    24시간 캐시에 함께 저장한다. 실패하면 시·도명만 유지 */
  function refineGeoDistrict(lat, lng, regionIdHint) {
    fetchGeoDistrict(lat, lng, regionIdHint || (state.loc ? state.loc.regionId : ''), function (district) {
      if (!district) return;
      /* 그 사이 다른 위치로 옮겼으면 무시 */
      if (!state.loc || state.loc.key !== 'geo') return;
      if (Math.abs(Number(state.loc.lat) - Number(lat)) > 0.0005 || Math.abs(Number(state.loc.lng) - Number(lng)) > 0.0005) return;
      if (state.loc.district === district) return;
      writeGeo(lat, lng, district);
      state.loc = geoLocation(lat, lng, district);
      state.kma = pickKma(state.loc);
      render();
    });
  }

  /* ---------- 현재 페이지의 지역·시군구 → 위치 ---------- */
  function locateInRegion(id, district) {
    var reg = REGIONS[id] || REGIONS.seoul;
    if (!REGIONS[id]) id = 'seoul';
    var coords = null;
    var map = DISTRICTS[id];
    if (district && map) {
      if (map[district]) {
        coords = map[district];
      } else {
        var head = String(district).split(' ')[0];
        if (map[head]) {
          coords = map[head];
        } else {
          for (var k in map) {
            if (Object.prototype.hasOwnProperty.call(map, k) && district.indexOf(k) === 0) {
              coords = map[k];
              break;
            }
          }
        }
      }
    }
    return {
      key: 'page',
      regionId: id,
      district: district || '',
      label: reg.name + (district ? ' · ' + district : ''),
      lat: coords ? coords[0] : reg.lat,
      lng: coords ? coords[1] : reg.lng
    };
  }

  function pageRegionInfo() {
    var id = getParam('id') || document.body.getAttribute('data-region') || 'seoul';
    if (!REGIONS[id]) id = 'seoul';
    var district = getParam('district') || '';
    if (district === 'all') district = '';
    return { id: id, district: district };
  }

  function initialLocation() {
    var page = document.body.getAttribute('data-page');
    if (page === 'region') {
      var info = pageRegionInfo();
      return locateInRegion(info.id, info.district);
    }
    /* 허브·할인행사: ① 최근 24시간 '내 위치' GPS → ② '내 지역' → ③ 서울 */
    var geo = readGeo();
    if (geo) return geoLocation(geo.lat, geo.lng, geo.district);
    var homeId = readHomeRegion();
    if (homeId) return homeLocation(homeId);
    return homeLocation('seoul');
  }

  /* ---------- Open-Meteo 응답 → 필요한 값만 ---------- */
  function normalize(json) {
    if (!json || !json.current) return null;
    var cur = json.current;
    var day = json.daily || {};
    var times = day.time || [];
    if (!times.length) return null;
    var max = day.temperature_2m_max || [];
    var min = day.temperature_2m_min || [];
    var aMax = day.apparent_temperature_max || [];
    var aMin = day.apparent_temperature_min || [];
    var pops = day.precipitation_probability_max || [];
    var codes = day.weather_code || [];
    var rises = day.sunrise || [];
    var sets = day.sunset || [];
    var uvs = day.uv_index_max || [];
    var todayCode = numCode(cur.weather_code, numCode(codes[0], 0));
    var halfMap = summarizeHalves(json);
    var hourMap = hoursByDate(json);
    var days = [];
    for (var i = 0; i < times.length && i < 7; i++) {
      var dayCode = numCode(codes[i], 0);
      var dayPop = numInt(pops[i]);
      var hb = halfMap[times[i]];
      var amCell = hb ? hb.am : null;
      var pmCell = hb ? hb.pm : null;
      days.push({
        time: times[i],
        code: dayCode,
        min: numInt(min[i]),
        max: numInt(max[i]),
        /* 그날 체감 최저/최고 — Open-Meteo daily apparent_temperature_min/max */
        feelsMin: numInt(aMin[i]),
        feelsMax: numInt(aMax[i]),
        pop: dayPop,
        /* 그날 일출·일몰(HH:MM)과 자외선 최댓값(소수 1자리) */
        sunrise: hhmm(rises[i]),
        sunset: hhmm(sets[i]),
        uv: round1(uvs[i]),
        /* 그날 00~23시 시간별 weather_code·강수확률 (연속 눈/비 구간 요약용) */
        hours: hourMap[times[i]] || [],
        /* hourly가 없으면 일별 예보로 대신 채운다 */
        am: amCell && amCell.code != null ? { code: amCell.code, pop: amCell.pop } : { code: dayCode, pop: dayPop },
        pm: pmCell && pmCell.code != null ? { code: pmCell.code, pop: pmCell.pop } : { code: dayCode, pop: dayPop }
      });
    }
    var out = {
      temp: numInt(cur.temperature_2m),
      /* 체감온도 — Open-Meteo current.apparent_temperature (없으면 null → 모달에서 숨김) */
      feels: numInt(cur.apparent_temperature),
      code: todayCode,
      today: {
        min: numInt(min[0]),
        max: numInt(max[0]),
        pop: numInt(pops[0])
      },
      tmrw: times.length > 1 ? {
        code: numCode(codes[1], 0),
        min: numInt(min[1]),
        max: numInt(max[1]),
        pop: numInt(pops[1])
      } : null,
      days: days
    };
    if (out.temp == null) out.temp = out.today.max;
    /* 오늘 남은 시간 강수 요약용 — 오늘(첫째 날)의 시간별 weather_code·강수확률 */
    out.dayDate = times[0];
    out.dayHours = hourMap[times[0]] || [];
    return out;
  }

  /* ---------- 날씨 요청 (반올림 좌표별 sessionStorage 15분 캐시) ---------- */
  function fetchWeather(lat, lng, done) {
    var rlat = Math.round(Number(lat) * 100) / 100;
    var rlng = Math.round(Number(lng) * 100) / 100;
    if (!isFinite(rlat) || !isFinite(rlng)) { done('bad-coord'); return; }
    var key = API_KEY + rlat.toFixed(2) + ',' + rlng.toFixed(2);
    var cached = readSession(key);
    if (cached && cached.d && cached.t && (Date.now() - cached.t) < API_TTL &&
        cached.d.days && cached.d.days.length >= 7) {
      done(null, cached.d);
      return;
    }
    if (typeof window.fetch !== 'function') { done('no-fetch'); return; }
    var url = API + '?latitude=' + rlat + '&longitude=' + rlng +
      '&current=temperature_2m,apparent_temperature,weather_code' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,sunrise,sunset,uv_index_max' +
      '&hourly=weather_code,precipitation_probability' +
      '&timezone=Asia%2FSeoul&forecast_days=7';

    var finished = false;
    var timer = setTimeout(function () { finish('timeout'); }, 8000);
    function finish(err, data) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (!err && data) writeSession(key, { t: Date.now(), d: data });
      done(err, data);
    }
    try {
      window.fetch(url, { mode: 'cors' }).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
        return res.json();
      }).then(function (json) {
        var data = null;
        try { data = normalize(json); } catch (e) { data = null; }
        if (!data) finish('bad-data'); else finish(null, data);
      }).catch(function (err) { finish(err || 'error'); });
    } catch (e) {
      finish(e || 'error');
    }
  }

  /* ---------- 미세먼지 요청 (Open-Meteo Air Quality · 반올림 좌표별 15분 캐시) ---------- */
  /* Air Quality hourly(5일) pm10·pm2_5 → 날짜별 하루 평균(반올림) */
  function airDays(json) {
    var hourly = json && json.hourly ? json.hourly : {};
    var times = hourly.time || [];
    var a10 = hourly.pm10 || [];
    var a25 = hourly.pm2_5 || [];
    var acc = {};
    var dates = [];
    for (var i = 0; i < times.length; i++) {
      var date = String(times[i] || '').slice(0, 10);
      if (!date) continue;
      var v10 = rawNum(a10[i]);
      var v25 = rawNum(a25[i]);
      if (v10 == null && v25 == null) continue;
      var d = acc[date];
      if (!d) { d = acc[date] = { s10: 0, n10: 0, s25: 0, n25: 0 }; dates.push(date); }
      if (v10 != null) { d.s10 += v10; d.n10++; }
      if (v25 != null) { d.s25 += v25; d.n25++; }
    }
    var out = {};
    for (var j = 0; j < dates.length; j++) {
      var k = dates[j], a = acc[k];
      out[k] = { pm10: a.n10 ? Math.round(a.s10 / a.n10) : null, pm25: a.n25 ? Math.round(a.s25 / a.n25) : null };
    }
    return out;
  }
  function fetchAir(lat, lng, done) {
    var rlat = Math.round(Number(lat) * 100) / 100;
    var rlng = Math.round(Number(lng) * 100) / 100;
    if (!isFinite(rlat) || !isFinite(rlng)) { done('bad-coord'); return; }
    var key = AIR_KEY + rlat.toFixed(2) + ',' + rlng.toFixed(2);
    var cached = readSession(key);
    if (cached && cached.d && cached.t && (Date.now() - cached.t) < API_TTL) {
      done(null, cached.d);
      return;
    }
    if (typeof window.fetch !== 'function') { done('no-fetch'); return; }
    var url = AIR_API + '?latitude=' + rlat + '&longitude=' + rlng +
      '&current=pm10,pm2_5&hourly=pm10,pm2_5&timezone=Asia%2FSeoul&forecast_days=5';
    var finished = false;
    var timer = setTimeout(function () { finish('timeout'); }, 8000);
    function finish(err, data) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (!err && data) writeSession(key, { t: Date.now(), d: data });
      done(err, data);
    }
    try {
      window.fetch(url, { mode: 'cors' }).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
        return res.json();
      }).then(function (json) {
        var cur = json && json.current ? json.current : null;
        var pm10 = cur ? numInt(cur.pm10) : null;
        var pm25 = cur ? numInt(cur.pm2_5) : null;
        var dayMap = airDays(json);
        var hasDays = false;
        for (var dk in dayMap) {
          if (Object.prototype.hasOwnProperty.call(dayMap, dk)) { hasDays = true; break; }
        }
        if (pm10 == null && pm25 == null && !hasDays) finish('bad-data');
        else finish(null, { pm10: pm10, pm25: pm25, days: dayMap, hasDays: hasDays });
      }).catch(function (err) { finish(err || 'error'); });
    } catch (e) {
      finish(e || 'error');
    }
  }

  /* ---------- 상태 ---------- */
  var pill = document.querySelector('[data-weather-pill]');
  if (!pill) return;

  var state = {
    loc: null,
    status: 'loading',   /* loading | ready | error */
    data: null,
    air: null,
    kma: null,           /* 현재 위치에 맞는 기상청 실황({ id, entry, at }) — 없으면 Open-Meteo */
    note: '',
    seq: 0,
    open: false,
    geoBusy: false,
    sel: 0              /* 7일 예보에서 고른 날짜(0=오늘, 1=내일 … 6) */
  };

  var backdrop = null;
  var ui = {};

  /* ---------- 팝오버 DOM (두 페이지 공통 · 버튼 하나만 HTML에 둔다) ---------- */
  function buildPopover() {
    if (backdrop) return;
    backdrop = document.createElement('div');
    backdrop.className = 'wp-backdrop';
    backdrop.id = 'weatherPopover';
    backdrop.hidden = true;

    var chips = '';
    for (var i = 0; i < QUICK.length; i++) {
      chips += '<button type="button" class="wp-chip" data-wp-chip="' + QUICK[i].id + '">' + QUICK[i].label + '</button>';
    }

    backdrop.innerHTML =
      '<div class="wp-pop" role="dialog" aria-modal="true" aria-labelledby="wpLoc" aria-describedby="wpSrc">' +
        '<div class="wp-head">' +
          '<div class="wp-head-copy">' +
            '<p class="wp-kicker" data-wp-kicker>⛅ 오늘의 날씨</p>' +
            '<h2 class="wp-loc" id="wpLoc" data-wp-loc>서울</h2>' +
          '</div>' +
          '<button type="button" class="wp-close" data-wp-close aria-label="날씨 닫기">✕</button>' +
        '</div>' +
        '<div class="wp-today" data-wp-today aria-label="오늘 현재 날씨">' +
          '<div class="wp-today-head">' +
            '<span class="wp-tag" data-wp-tag>오늘 · 현재</span>' +
            '<span class="wp-rain">💧 강수확률 <b data-wp-today-pop>--%</b></span>' +
          '</div>' +
          '<p class="wp-air" data-wp-air hidden></p>' +
          '<div class="wp-today-main">' +
            '<span class="wp-big-ic" data-wp-today-ico aria-hidden="true">⛅</span>' +
            '<div class="wp-today-copy">' +
              '<p class="wp-temp"><strong data-wp-cur>--°</strong><span class="wp-desc" data-wp-today-desc>불러오는 중</span></p>' +
              '<p class="wp-range">최저 <b data-wp-today-min>--°</b><span data-wp-max-wrap> · 최고 <b data-wp-today-max>--°</b></span>' +
                '<span class="wp-feels" data-wp-feels hidden>(체감 <b data-wp-feels-v>--°</b>)</span></p>' +
            '</div>' +
          '</div>' +
          '<p class="wp-obs" data-wp-obs hidden></p>' +
          '<p class="wp-precip" data-wp-precip hidden><span class="wp-precip-ic" data-wp-precip-ic aria-hidden="true">🌧️</span><span class="wp-precip-txt" data-wp-precip-txt></span></p>' +
          '<p class="wp-sun" data-wp-sun hidden></p>' +
        '</div>' +
        '<div class="wp-tmrw" aria-label="내일 날씨">' +
          '<span class="wp-tmrw-tag">내일</span>' +
          '<span class="wp-tmrw-ic" data-wp-tmrw-ico aria-hidden="true">⛅</span>' +
          '<span class="wp-tmrw-desc" data-wp-tmrw-desc>--</span>' +
          '<span class="wp-tmrw-range"><b data-wp-tmrw-min>--°</b> / <b data-wp-tmrw-max>--°</b></span>' +
          '<span class="wp-tmrw-pop">💧 <b data-wp-tmrw-pop>--%</b></span>' +
        '</div>' +
        '<div class="wp-week" aria-label="7일 예보 · 날짜를 누르면 자세히">' +
          '<div class="wp-week-head">' +
            '<span class="wp-week-title">📅 7일 예보</span>' +
            '<span class="wp-week-hint">👆 날짜를 눌러 자세히</span>' +
          '</div>' +
          '<div class="wp-wcol" aria-hidden="true"><span>요일</span><span>오전</span><span>오후</span><span>최저 / 최고</span></div>' +
          '<ul class="wp-week-list" data-wp-week></ul>' +
        '</div>' +
        '<p class="wp-msg" data-wp-msg role="status" hidden></p>' +
        '<div class="wp-acts">' +
          '<div class="wp-acts-row" role="group" aria-label="내 위치 · 날씨 바로가기">' +
            '<button type="button" class="wp-geo" data-wp-geo>📍 내 위치</button>' +
            '<a class="wp-link" data-wp-link="naver" href="https://m.search.naver.com/search.naver?query=' + encodeURIComponent('서울 날씨') + '" target="_blank" rel="noopener noreferrer" aria-label="네이버 날씨 바로가기">네이버 →</a>' +
            '<a class="wp-link" data-wp-link="kma" href="https://www.weather.go.kr/w/index.do" target="_blank" rel="noopener noreferrer" aria-label="기상청 날씨누리 바로가기">기상청 →</a>' +
          '</div>' +
          '<div class="wp-chips" role="group" aria-label="빠른 지역 선택">' + chips + '</div>' +
        '</div>' +
        '<p class="wp-src" id="wpSrc">날씨·미세먼지: Open-Meteo (실시간 · 한국시간)</p>' +
      '</div>';

    document.body.appendChild(backdrop);

    var q = function (sel) { return backdrop.querySelector(sel); };
    ui.loc = q('[data-wp-loc]');
    ui.close = q('[data-wp-close]');
    ui.todayIco = q('[data-wp-today-ico]');
    ui.cur = q('[data-wp-cur]');
    ui.todayDesc = q('[data-wp-today-desc]');
    ui.todayMin = q('[data-wp-today-min]');
    ui.todayMax = q('[data-wp-today-max]');
    ui.feels = q('[data-wp-feels]');
    ui.feelsV = q('[data-wp-feels-v]');
    ui.air = q('[data-wp-air]');
    ui.obs = q('[data-wp-obs]');
    ui.precip = q('[data-wp-precip]');
    ui.precipIc = q('[data-wp-precip-ic]');
    ui.precipTxt = q('[data-wp-precip-txt]');
    ui.sun = q('[data-wp-sun]');
    ui.todayPop = q('[data-wp-today-pop]');
    ui.tmrwIco = q('[data-wp-tmrw-ico]');
    ui.tmrwDesc = q('[data-wp-tmrw-desc]');
    ui.tmrwMin = q('[data-wp-tmrw-min]');
    ui.tmrwMax = q('[data-wp-tmrw-max]');
    ui.tmrwPop = q('[data-wp-tmrw-pop]');
    ui.week = q('[data-wp-week]');
    ui.msg = q('[data-wp-msg]');
    ui.geo = q('[data-wp-geo]');
    ui.chips = backdrop.querySelectorAll('[data-wp-chip]');
    ui.kicker = q('[data-wp-kicker]');
    ui.today = q('[data-wp-today]');
    ui.tag = q('[data-wp-tag]');
    ui.maxWrap = q('[data-wp-max-wrap]');
    ui.tmrw = q('.wp-tmrw');
    ui.src = q('.wp-src');
    ui.naver = q('[data-wp-link="naver"]');

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) { closePop(true); return; }
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-wp-close]')) { closePop(true); return; }
      if (t.closest('[data-wp-geo]')) { locateMe(); return; }
      var dayBtn = t.closest('[data-wp-day]');
      if (dayBtn) { selectDay(Number(dayBtn.getAttribute('data-wp-day'))); return; }
      var chip = t.closest('[data-wp-chip]');
      if (chip) {
        var id = chip.getAttribute('data-wp-chip');
        for (var j = 0; j < QUICK.length; j++) {
          if (QUICK[j].id === id) {
            loadLocation({
              key: 'chip:' + QUICK[j].id,
              regionId: QUICK[j].regionId,
              district: QUICK[j].district,
              label: QUICK[j].label,
              lat: QUICK[j].lat,
              lng: QUICK[j].lng
            });
            break;
          }
        }
      }
    });
  }

  /* ---------- 표시 도우미 ---------- */
  function txt(el, value) { if (el) el.textContent = value; }
  function tStr(v) { return v == null ? '--°' : v + '°'; }
  function popStr(v) { return v == null ? '-' : v + '%'; }

  /* ---------- 7일 예보 미니 표 (요일 · 오전 · 오후 · 최저/최고) ---------- */
  function halfCellHTML(label, half) {
    var has = half && half.code != null;
    var w = has ? wmo(half.code) : ['⛅', ''];
    var pop = half ? half.pop : null;
    var aria = label + ' ' + (w[1] ? w[1] + ' ' : '') + '강수확률 ' + popStr(pop);
    return '<span class="wp-wday-half" aria-label="' + aria + '">' +
      '<span class="wp-hic" aria-hidden="true">' + w[0] + '</span>' +
      '<b class="wp-hpop' + (pop == null ? ' is-dim' : '') + '">' + popStr(pop) + '</b>' +
    '</span>';
  }

  function weekRowsHTML(days, sel) {
    var list = [];
    var i, d;
    if (days && days.length) {
      for (i = 0; i < days.length && i < 7; i++) list.push(days[i]);
    } else {
      for (i = 0; i < 7; i++) list.push({ time: localDateStr(i), code: null, min: null, max: null, pop: null, am: null, pm: null });
    }
    var html = '';
    for (i = 0; i < list.length; i++) {
      d = list[i];
      var wd = weekdayOf(d.time);
      var name;
      if (i === 0) name = '오늘' + (wd ? ' <em>(' + wd + ')</em>' : '');
      else if (i === 1) name = '내일' + (wd ? ' <em>(' + wd + ')</em>' : '');
      else name = wd || '·';
      var selected = (i === sel);
      var cls = 'wp-wday' + (i === 0 ? ' is-today' : '') + (selected ? ' is-selected' : '') + (wd === '토' ? ' is-sat' : '') + (wd === '일' ? ' is-sun' : '');
      /* 날짜 줄 = button — 누르면 위쪽 요약 카드가 그날 상세로 바뀐다 (aria-pressed = 선택 중) */
      html += '<li class="' + cls + '">' +
        '<button type="button" class="wp-wday-btn" data-wp-day="' + i + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
          '<span class="wp-wday-name">' + name + '</span>' +
          halfCellHTML('오전', d.am || null) +
          halfCellHTML('오후', d.pm || null) +
          '<span class="wp-wday-range"><b>' + tStr(d.min) + '</b> / <b>' + tStr(d.max) + '</b></span>' +
        '</button>' +
      '</li>';
    }
    return html;
  }

  /* 선택 강조만 갈아 끼운다(목록을 다시 그리지 않아 누른 버튼의 포커스가 남는다) */
  function applyWeekSelection() {
    if (!ui.week) return;
    var btns = ui.week.querySelectorAll('[data-wp-day]');
    for (var i = 0; i < btns.length; i++) {
      var on = Number(btns[i].getAttribute('data-wp-day')) === state.sel;
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      var li = btns[i].parentNode;
      if (li && li.classList) li.classList.toggle('is-selected', on);
    }
  }

  /* 7일 예보에서 날짜 선택 — 0=오늘(현재), 1=내일 … 6 */
  function selectDay(i) {
    var days = (state.status === 'ready' && state.data) ? state.data.days : null;
    if (!days || !(i >= 0 && i < days.length)) return;
    if (state.sel === i) return;
    state.sel = i;
    renderDetail();
    applyWeekSelection();
  }

  function renderPill() {
    var icEl = pill.querySelector('.wp-ic');
    var nowEl = pill.querySelector('[data-wp-now]');
    var ready = state.status === 'ready' && !!state.data;
    var kma = kmaCurrent();
    pill.classList.toggle('is-error', state.status === 'error' && !kma);
    pill.classList.toggle('is-loading', !ready && !kma && state.status !== 'error');
    if (ready) {
      var d = state.data;
      var w = kma ? kmaWeather(kma.entry) : wmo(d.code);
      var temp = kma ? kmaTemp(kma.entry) : null;
      if (temp == null) temp = d.temp;
      txt(icEl, w[0]);
      txt(nowEl, temp == null ? '--°' : temp + '°');
      var label = (state.loc ? ((state.loc.gps ? '📍 ' : '') + state.loc.label) : '');
      var desc = label + ' ' + (temp == null ? '' : temp + '도');
      if (d.tmrw && d.tmrw.min != null && d.tmrw.max != null) desc += ', 내일 ' + d.tmrw.min + '~' + d.tmrw.max + '도';
      pill.setAttribute('aria-label', '날씨: ' + desc.replace(/\s+/g, ' ').replace(/ ,/g, ',') + '. 오전·오후 7일 예보 보기');
    } else if (kma) {
      /* Open-Meteo 예보가 로딩·실패 중이어도 기상청 실황이 있으면 현재 날씨는 보여 준다 */
      var kw = kmaWeather(kma.entry);
      var kt = kmaTemp(kma.entry);
      txt(icEl, kw[0]);
      txt(nowEl, kt == null ? '--°' : kt + '°');
      var kl = (state.loc ? ((state.loc.gps ? '📍 ' : '') + state.loc.label) : '');
      pill.setAttribute('aria-label', '날씨: ' + (kl + ' ' + (kt == null ? '' : kt + '도')).replace(/\s+/g, ' ').trim() + '. 오전·오후 7일 예보 보기');
    } else if (state.status === 'error') {
      txt(icEl, '⛅');
      txt(nowEl, '날씨 --');
      pill.setAttribute('aria-label', '날씨를 불러오지 못했어요. 잠시 후 다시 눌러 7일 예보를 확인해 주세요');
    } else {
      txt(icEl, '⛅');
      txt(nowEl, '날씨…');
      pill.setAttribute('aria-label', '날씨 불러오는 중');
    }
  }

  /* 네이버 날씨 검색어 — 시·도 안에서 이름이 겹치지 않는 시·군·구(예: 서산시)는 그 이름만으로
     '서산시 날씨'. 중구·서구·남구처럼 여러 시·도에 같은 이름이 있거나 '광주시'(경기)처럼
     시·도 이름과 헷갈리는 이름은 시·도명을 붙인다('서울 중구 날씨' · '경기 광주시 날씨') */
  function districtIsUnique(name, ownRegionId) {
    var count = 0;
    for (var rid in DISTRICTS) {
      if (!Object.prototype.hasOwnProperty.call(DISTRICTS, rid)) continue;
      if (Object.prototype.hasOwnProperty.call(DISTRICTS[rid], name)) count++;
    }
    if (count !== 1) return false;
    var stem = String(name).replace(/(시|군|구)$/, '');
    for (var id in REGIONS) {
      if (!Object.prototype.hasOwnProperty.call(REGIONS, id)) continue;
      if (REGIONS[id].name === stem && id !== ownRegionId) return false;
    }
    return true;
  }
  function naverLocName(loc) {
    if (!loc) return '';
    var label = loc.label ? String(loc.label) : '';
    var d = loc.district ? String(loc.district).trim() : '';
    if (d && districtIsUnique(d, loc.regionId)) return d;
    if (!label || label === '내 위치') return '';
    return label.replace(/\s*·\s*/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function isQuickActive(q) {
    var loc = state.loc;
    if (!loc) return false;
    if (loc.key === 'chip:' + q.id) return true;
    if (loc.key === 'page' && loc.regionId === q.regionId) {
      if (q.id === 'seosan') return loc.district === '서산시';
      return !loc.district;
    }
    return false;
  }

  function fmtMonthDay(time) {
    var p = String(time || '').split('-');
    if (p.length !== 3) return '';
    return Number(p[1]) + '/' + Number(p[2]);
  }

  /* 다른 날(내일~+6일) 미세·초미세 — Air Quality 5일 예보의 그날 하루 평균 */
  function airDayHTML(time) {
    var air = state.air;
    if (!air) return '';
    if (air.days && air.days[time]) {
      var html = airHTML(air.days[time]);
      if (!html) return '';
      return '<span class="wp-air-lb">하루 평균</span> ' + html;
    }
    if (air.hasDays) return '<span class="wp-air-out">미세·초미세 예보 범위 밖</span>';
    return '';
  }

  function fillPrecip(psum) {
    if (!ui.precip) return;
    if (psum && psum.texts && psum.texts.length) {
      txt(ui.precipIc, psum.icon);
      /* 구간이 둘 이상이면 구간 단위로만 줄바꿈되게 한다 */
      var phtml = '';
      for (var pi = 0; pi < psum.texts.length; pi++) {
        phtml += '<span class="wp-precip-seg">' + (pi ? '<span class="wp-precip-sep" aria-hidden="true">· </span>' : '') + psum.texts[pi] + '</span>';
      }
      ui.precipTxt.innerHTML = phtml;
      ui.precip.hidden = false;
    } else {
      ui.precip.hidden = true;
      ui.precipTxt.innerHTML = '';
    }
  }

  /* 선택한 날짜의 일출·일몰·자외선(최댓값) — 요약 카드 맨 아래 1줄 슬림 행 (값이 없으면 [hidden]) */
  function fillSun(day) {
    if (!ui.sun) return;
    if (!day) { ui.sun.hidden = true; ui.sun.innerHTML = ''; return; }
    var rise = day.sunrise || '';
    var set = day.sunset || '';
    var uv = day.uv;
    var g = uvGrade(uv);
    if (!rise && !set && !g) { ui.sun.hidden = true; ui.sun.innerHTML = ''; return; }
    var parts = [];
    if (rise) parts.push('<span class="wp-sun-item" aria-label="일출 ' + rise + '"><span class="wp-sun-ic" aria-hidden="true">🌅</span><b>' + rise + '</b></span>');
    if (set) parts.push('<span class="wp-sun-item" aria-label="일몰 ' + set + '"><span class="wp-sun-ic" aria-hidden="true">🌇</span><b>' + set + '</b></span>');
    if (g) {
      var uvTxt = Number(uv).toFixed(1);
      parts.push('<span class="wp-sun-item wp-uv" aria-label="자외선 최대 ' + uvTxt + ' ' + g.label + '">' +
        '<span class="wp-sun-ic" aria-hidden="true">☀️</span>자외선 <b>' + uvTxt + '</b>' +
        '<span class="wp-uv-b is-' + g.key + '">' + g.label + '</span></span>');
    }
    ui.sun.innerHTML = parts.join('<span class="wp-sun-sep" aria-hidden="true">·</span>');
    ui.sun.hidden = false;
  }

  /* 기상청 실황 부가 정보 — 습도·풍속·1시간 강수량 (실황이 없으면 줄 숨김) */
  function fillObs(entry) {
    if (!ui.obs) return;
    var obs = entry && entry.obs ? entry.obs : null;
    if (!obs) { ui.obs.hidden = true; ui.obs.innerHTML = ''; return; }
    var parts = [];
    if (obs.reh != null) parts.push('💧 습도 <b>' + obs.reh + '%</b>');
    if (obs.wsd != null) parts.push('💨 풍속 <b>' + obs.wsd + 'm/s</b>');
    if (obs.rn1 != null && obs.rn1 > 0) parts.push('🌧️ 1시간 <b>' + obs.rn1 + 'mm</b>');
    else if (obs.rn1Text && /미만/.test(obs.rn1Text)) parts.push('🌧️ 1시간 <b>' + obs.rn1Text + '</b>');
    if (!parts.length) { ui.obs.hidden = true; ui.obs.innerHTML = ''; return; }
    ui.obs.innerHTML = parts.join('<span class="wp-obs-sep" aria-hidden="true"> · </span>');
    ui.obs.hidden = false;
  }

  function renderTmrw(d) {
    if (d.tmrw) {
      var tw = wmo(d.tmrw.code);
      txt(ui.tmrwIco, tw[0]);
      txt(ui.tmrwDesc, tw[1]);
      txt(ui.tmrwMin, tStr(d.tmrw.min));
      txt(ui.tmrwMax, tStr(d.tmrw.max));
      txt(ui.tmrwPop, popStr(d.tmrw.pop));
    } else {
      txt(ui.tmrwIco, '⛅');
      txt(ui.tmrwDesc, '정보 없음');
      txt(ui.tmrwMin, '--°');
      txt(ui.tmrwMax, '--°');
      txt(ui.tmrwPop, '-');
    }
  }

  /* 위쪽 요약 카드 — 오늘이면 현재 날씨(기존 그대로), 다른 날이면 그날 상세 */
  function renderDetail() {
    var ready = state.status === 'ready' && !!state.data;
    var days = ready ? state.data.days : null;
    var sel = (ready && days && state.sel > 0 && state.sel < days.length) ? state.sel : 0;
    var isToday = sel === 0;

    if (ui.tmrw) ui.tmrw.hidden = !isToday;
    if (ui.kicker) txt(ui.kicker, isToday ? '⛅ 오늘의 날씨' : '⛅ 날짜별 날씨');

    if (ready) {
      var d = state.data;
      if (isToday) {
        var kt0 = kmaCurrent();
        var w = kt0 ? kmaWeather(kt0.entry) : wmo(d.code);
        var curTemp = kt0 ? kmaTemp(kt0.entry) : null;
        if (curTemp == null) curTemp = d.temp;
        if (ui.tag) txt(ui.tag, '오늘 · 현재');
        if (ui.today) ui.today.setAttribute('aria-label', '오늘 현재 날씨');
        txt(ui.todayIco, w[0]);
        txt(ui.cur, curTemp == null ? '--°' : curTemp + '°');
        txt(ui.todayDesc, w[1]);
        txt(ui.todayMin, tStr(d.today.min));
        if (ui.maxWrap) ui.maxWrap.hidden = false;
        txt(ui.todayMax, tStr(d.today.max));
        if (ui.feels) {
          var feelNow = kt0 ? kmaFeels(kt0.entry.obs) : null;
          if (feelNow == null) feelNow = d.feels;
          var hasFeels = feelNow != null;
          ui.feels.hidden = !hasFeels;
          if (hasFeels) txt(ui.feelsV, tStr(feelNow));
        }
        if (ui.air) {
          var ahtml = airHTML(state.air);
          ui.air.innerHTML = ahtml;
          ui.air.hidden = !ahtml;
        }
        fillObs(kt0 ? kt0.entry : null);
        fillPrecip(precipSummary(d));
        txt(ui.todayPop, popStr(d.today.pop));
      } else {
        var day = days[sel];
        var wd = weekdayOf(day.time);
        var md = fmtMonthDay(day.time);
        var dl = wmo(day.code);
        var tagTxt;
        if (sel === 1) tagTxt = '내일' + (md ? ' · ' + md + (wd ? '(' + wd + ')' : '') : '');
        else tagTxt = (md || '') + (wd ? '(' + wd + ')' : '');
        if (ui.tag) txt(ui.tag, tagTxt || '날씨');
        if (ui.today) ui.today.setAttribute('aria-label', (tagTxt || '선택한 날') + ' 날씨');
        txt(ui.todayIco, dl[0]);
        /* 다른 날은 '현재 기온'이 없으니 그날 최고를 크게, 최저·체감은 아래 줄에 */
        ui.cur.innerHTML = '<span class="wp-cur-lb">최고</span> ' + tStr(day.max);
        txt(ui.todayDesc, dl[1]);
        txt(ui.todayMin, tStr(day.min));
        if (ui.maxWrap) ui.maxWrap.hidden = true;
        txt(ui.todayMax, tStr(day.max));
        if (ui.feels) {
          var fm = day.feelsMin, fx = day.feelsMax;
          var hasF = fm != null || fx != null;
          ui.feels.hidden = !hasF;
          if (hasF) txt(ui.feelsV, (fm != null && fx != null) ? (tStr(fm) + ' ~ ' + tStr(fx)) : tStr(fm != null ? fm : fx));
        }
        if (ui.air) {
          var da = airDayHTML(day.time);
          ui.air.innerHTML = da;
          ui.air.hidden = !da;
        }
        fillPrecip(dayPrecipSummary(day));
        fillObs(null);
        txt(ui.todayPop, popStr(day.pop));
      }
      fillSun(days[sel] || null);
      renderTmrw(d);
    } else {
      var kk = kmaCurrent();
      if (kk) {
        /* Open-Meteo 예보 없이도 기상청 실황이 있으면 현재 날씨를 보여 준다 */
        var kwx = kmaWeather(kk.entry);
        var ktx = kmaTemp(kk.entry);
        if (ui.tag) txt(ui.tag, '오늘 · 현재');
        if (ui.today) ui.today.setAttribute('aria-label', '오늘 현재 날씨');
        txt(ui.todayIco, kwx[0]);
        txt(ui.cur, ktx == null ? '--°' : ktx + '°');
        txt(ui.todayDesc, kwx[1]);
        txt(ui.todayMin, '--°');
        if (ui.maxWrap) ui.maxWrap.hidden = false;
        txt(ui.todayMax, '--°');
        if (ui.feels) {
          var kfx = kmaFeels(kk.entry.obs);
          ui.feels.hidden = kfx == null;
          if (kfx != null) txt(ui.feelsV, tStr(kfx));
        }
        if (ui.air) { ui.air.hidden = true; ui.air.innerHTML = ''; }
        fillObs(kk.entry);
        fillSun(null);
        if (ui.precip) ui.precip.hidden = true;
        txt(ui.todayPop, '-');
        txt(ui.tmrwIco, '⛅');
        txt(ui.tmrwDesc, state.status === 'error' ? '정보 없음' : '불러오는 중…');
        txt(ui.tmrwMin, '--°');
        txt(ui.tmrwMax, '--°');
        txt(ui.tmrwPop, '-');
      } else if (state.status === 'error') {
        if (ui.tag) txt(ui.tag, '오늘 · 현재');
        if (ui.today) ui.today.setAttribute('aria-label', '오늘 현재 날씨');
        txt(ui.todayIco, '⛅');
        txt(ui.cur, '--°');
        txt(ui.todayDesc, '정보 없음');
        txt(ui.todayMin, '--°');
        if (ui.maxWrap) ui.maxWrap.hidden = false;
        txt(ui.todayMax, '--°');
        if (ui.feels) ui.feels.hidden = true;
        if (ui.air) { ui.air.hidden = true; ui.air.innerHTML = ''; }
        fillObs(null);
        fillSun(null);
        if (ui.precip) ui.precip.hidden = true;
        txt(ui.todayPop, '-');
        txt(ui.tmrwIco, '⛅');
        txt(ui.tmrwDesc, '정보 없음');
        txt(ui.tmrwMin, '--°');
        txt(ui.tmrwMax, '--°');
        txt(ui.tmrwPop, '-');
      } else {
        if (ui.tag) txt(ui.tag, '오늘 · 현재');
        if (ui.today) ui.today.setAttribute('aria-label', '오늘 현재 날씨');
        txt(ui.todayIco, '⛅');
        txt(ui.cur, '--°');
        txt(ui.todayDesc, '불러오는 중…');
        txt(ui.todayMin, '--°');
        if (ui.maxWrap) ui.maxWrap.hidden = false;
        txt(ui.todayMax, '--°');
        if (ui.feels) ui.feels.hidden = true;
        if (ui.air) { ui.air.hidden = true; ui.air.innerHTML = ''; }
        fillObs(null);
        fillSun(null);
        if (ui.precip) ui.precip.hidden = true;
        txt(ui.todayPop, '-');
        txt(ui.tmrwIco, '⛅');
        txt(ui.tmrwDesc, '불러오는 중…');
        txt(ui.tmrwMin, '--°');
        txt(ui.tmrwMax, '--°');
        txt(ui.tmrwPop, '-');
      }
    }
  }

  function updatePopover() {
    if (!backdrop) return;
    txt(ui.loc, state.loc ? state.loc.label : '서울');
    if (ui.loc) {
      /* GPS 로 찾은 위치면 시·도명 앞에 작은 📍 표시(::before) */
      if (state.loc && state.loc.gps) ui.loc.setAttribute('data-gps', '1');
      else ui.loc.removeAttribute('data-gps');
    }

    if (ui.chips && ui.chips.length) {
      for (var i = 0; i < ui.chips.length; i++) {
        var id = ui.chips[i].getAttribute('data-wp-chip');
        var active = false;
        for (var j = 0; j < QUICK.length; j++) {
          if (QUICK[j].id === id) { active = isQuickActive(QUICK[j]); break; }
        }
        ui.chips[i].classList.toggle('is-active', active);
        ui.chips[i].setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    }

    var ready = state.status === 'ready' && !!state.data;
    renderDetail();

    if (ui.week) {
      var wdays = ready ? state.data.days : null;
      var sel = (ready && state.sel > 0 && state.sel < (wdays ? wdays.length : 0)) ? state.sel : 0;
      ui.week.innerHTML = weekRowsHTML(wdays, sel);
    }

    var msg = state.note;
    if (!msg && state.status === 'error') {
      msg = kmaCurrent() ? '현재 실황만 보여 드려요. 7일 예보를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.'
        : '날씨를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.';
    }
    if (msg) {
      ui.msg.textContent = msg;
      ui.msg.hidden = false;
    } else {
      ui.msg.textContent = '';
      ui.msg.hidden = true;
    }

    if (ui.naver) {
      /* 지금 보고 있는 지역명으로 네이버 날씨 검색 — 시·군·구명이 겹치지 않는 곳(예: 서산시)은
         '서산시 날씨'로 좁히고, 없거나 '중구·서구'처럼 겹치면 '충남 서산시 날씨'·'서울 중구 날씨'처럼 시·도명을 붙인다 */
      var locName = naverLocName(state.loc);
      ui.naver.href = 'https://m.search.naver.com/search.naver?query=' + encodeURIComponent(locName ? locName + ' 날씨' : '날씨');
    }

    if (ui.src) {
      txt(ui.src, kmaCurrent() ? '현재 실황: 기상청 AWS 실황 · 예보·미세먼지: Open-Meteo'
        : '날씨·미세먼지: Open-Meteo (실시간 · 한국시간)');
    }

    if (ui.geo) {
      ui.geo.disabled = !!state.geoBusy;
      ui.geo.textContent = state.geoBusy ? '📍 확인 중…' : '📍 내 위치';
    }
  }

  function render() {
    renderPill();
    updatePopover();
  }

  /* ---------- 위치 불러오기 ---------- */
  function loadLocation(loc) {
    state.loc = loc;
    state.kma = pickKma(loc);
    state.status = 'loading';
    state.data = null;
    state.air = null;
    state.note = '';
    state.sel = 0;
    var seq = ++state.seq;
    render();
    fetchWeather(loc.lat, loc.lng, function (err, data) {
      if (seq !== state.seq) return;
      if (err || !data) {
        state.status = 'error';
        state.data = null;
      } else {
        state.status = 'ready';
        state.data = data;
      }
      render();
    });
    /* 미세먼지 — 실패해도 조용히 숨기고 날씨 표시는 그대로 */
    fetchAir(loc.lat, loc.lng, function (err, air) {
      if (seq !== state.seq) return;
      state.air = (!err && air) ? air : null;
      updatePopover();
    });
    /* GPS '내 위치'인데 시·군·구명이 아직 없으면(또는 예전 캐시면) 역지오코딩으로 좁힌다 */
    if (loc.key === 'geo' && !loc.district) refineGeoDistrict(loc.lat, loc.lng, loc.regionId);
  }

  function retry() {
    if (state.loc) loadLocation(state.loc);
  }

  /* ---------- 내 위치 (버튼을 눌렀을 때만 GPS 권한 요청) ----------
     · 1차: 고정밀 GPS(enableHighAccuracy: true, 8초) — 막연한 IP 좌표(서울) 방지
     · 1차가 실패(code !== 1)하면 2차: 저정밀(네트워크 위치)로 1번 폴백
     · code === 1(권한 거부)은 다시 묻지 않고 바로 안내한다 */
  function locateMe() {
    if (state.geoBusy) return;
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      state.note = '이 기기에서는 위치 기능을 쓸 수 없어요. 빠른 지역에서 골라 주세요.';
      updatePopover();
      return;
    }
    state.geoBusy = true;
    state.note = '';
    updatePopover();

    function onGeoPos(pos) {
      state.geoBusy = false;
      var lat = pos && pos.coords ? Number(pos.coords.latitude) : NaN;
      var lng = pos && pos.coords ? Number(pos.coords.longitude) : NaN;
      if (!isFinite(lat) || !isFinite(lng)) {
        state.note = '위치를 확인하지 못했어요. 잠시 후 다시 눌러 주세요.';
        updatePopover();
        return;
      }
      writeGeo(lat, lng, '');
      /* 📍 내 위치 → 가장 가까운 시·도를 '내 지역'(yookaon_home_region_v1)에도 저장하고
         home-region.js(#hubRegionChip·12개 카테고리 링크)가 즉시 따라오게 알린다 */
      var geoLoc = geoLocation(lat, lng, '');
      var nearId = geoLoc.regionId;
      if (nearId) {
        try { window.localStorage.setItem(HOME_REGION_KEY, nearId); } catch (e) { /* noop */ }
        try {
          window.dispatchEvent(new CustomEvent('yookaon:geo-region-change', {
            detail: { regionId: nearId, lat: lat, lng: lng }
          }));
        } catch (e2) { /* noop */ }
      }
      loadLocation(geoLoc);
    }

    function onGeoFail(err) {
      state.geoBusy = false;
      var msg = '위치를 가져오지 못했어요. 잠시 후 다시 눌러 주세요.';
      if (err && err.code === 1) msg = '위치 권한이 꺼져 있어요. 허용하면 내 위치 날씨를 보여 드려요.';
      else if (err && err.code === 3) msg = '위치 확인이 오래 걸려요. 잠시 후 다시 눌러 주세요.';
      state.note = msg;
      updatePopover();
    }

    try {
      navigator.geolocation.getCurrentPosition(onGeoPos, function (err) {
        /* 권한 거부(code 1)는 다시 묻지 않는다 */
        if (err && err.code === 1) { onGeoFail(err); return; }
        try {
          navigator.geolocation.getCurrentPosition(onGeoPos, onGeoFail,
            { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
        } catch (e2) {
          onGeoFail(err);
        }
      }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
    } catch (e) {
      state.geoBusy = false;
      state.note = '위치를 가져오지 못했어요. 빠른 지역에서 골라 주세요.';
      updatePopover();
    }
  }

  /* ---------- 팝오버 열기/닫기 ---------- */
  function onKey(e) {
    if (e && (e.key === 'Escape' || e.key === 'Esc')) closePop(true);
  }

  function openPop() {
    buildPopover();
    if (state.open) return;
    state.open = true;
    backdrop.hidden = false;
    pill.setAttribute('aria-expanded', 'true');
    document.body.classList.add('wp-open');
    updatePopover();
    if (state.status === 'error') retry();
    if (ui.close && ui.close.focus) {
      try { ui.close.focus({ preventScroll: true }); } catch (e) {
        try { ui.close.focus(); } catch (e2) { /* noop */ }
      }
    }
    document.addEventListener('keydown', onKey);
  }

  function closePop(restoreFocus) {
    if (!state.open) return;
    state.open = false;
    if (backdrop) backdrop.hidden = true;
    pill.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('wp-open');
    document.removeEventListener('keydown', onKey);
    if (restoreFocus) {
      try { pill.focus({ preventScroll: true }); } catch (e) { /* noop */ }
    }
  }

  pill.addEventListener('click', function () {
    if (state.open) closePop(true);
    else openPop();
  });

  /* 허브 '📍 내 지역'(#hubRegionChip · home-region.js #homeRegionSelect)을 바꾸면
     24시간 GPS 캐시를 해제하고 **즉시** 그 지역 날씨로 전환한다 (index.html·home-region.js 가 보냄). */
  window.addEventListener('yookaon:home-region-change', function (e) {
    var rid = e && e.detail ? String(e.detail.regionId || '').trim().toLowerCase() : '';
    try { window.localStorage.removeItem(GEO_KEY); } catch (e2) { /* noop */ }
    state.geoBusy = false;
    loadLocation(REGIONS[rid] ? homeLocation(rid) : homeLocation('seoul'));
  });
  /* 다른 탭에서 '내 지역'을 바꾸면 — 지금 날씨가 '내 지역'(또는 기본 서울) 기준일 때만 따라간다.
     '내 위치'(key 'geo')·빠른 지역 칩을 직접 고른 상태는 건드리지 않는다. */
  function syncHomeRegion(id) {
    if (!state.loc) return;
    var key = state.loc.key || '';
    if (key !== 'home-region' && key !== 'chip:seoul') return;
    var rid = String(id || '').trim().toLowerCase();
    loadLocation(REGIONS[rid] ? homeLocation(rid) : homeLocation('seoul'));
  }
  window.addEventListener('storage', function (e) {
    if (e && e.key === HOME_REGION_KEY) syncHomeRegion(e.newValue || '');
  });

  /* 지역 페이지에서 시·군·구 선택을 바꾸면 날씨 위치도 따라간다 (직접 고른 위치는 유지). */
  document.addEventListener('change', function (e) {
    var sel = e && e.target;
    if (!sel || sel.id !== 'districtSelect') return;
    if (document.body.getAttribute('data-page') !== 'region') return;
    if (!state.loc || state.loc.key !== 'page') return;
    var info = pageRegionInfo();
    var d = sel.value || '';
    if (d === 'all') d = '';
    loadLocation(locateInRegion(info.id, d));
  });

  /* ---------- 스타일 주입 ----------
     팝오버·칩의 기본 모양은 style.css가 갖고 있고, 여기서는 이 파일이 새로 만든
     요소(헤더 칩 '· 7일 ▾' 힌트 · 7일 표의 오전/오후 4칸)만 보탠다. */
  function injectStyles() {
    if (document.getElementById('wpExtraStyles')) return;
    var st = document.createElement('style');
    st.id = 'wpExtraStyles';
    st.textContent =
      /* 헤더 칩: 힌트는 480px 미만에서도 표시(로딩·오류 때는 숨김) */
      '.weather-pill .wp-more { display: inline; }' +
      '.weather-pill.is-loading .wp-more, .weather-pill.is-error .wp-more { display: none; }' +
      '@media (max-width: 359px) {' +
        '.weather-pill { padding: 0 5px; gap: 1px; }' +
        '.weather-pill .wp-ic { font-size: 0.76rem; }' +
        '.weather-pill .wp-now { font-size: 0.7rem; }' +
        '.weather-pill .wp-more { font-size: 0.6rem; word-spacing: -0.15em; letter-spacing: -0.03em; }' +
      '}' +
      '@media (max-width: 329px) {' +
        '.weather-pill { padding: 0 4px; gap: 0; }' +
        '.weather-pill .wp-ic { font-size: 0.72rem; }' +
        '.weather-pill .wp-now { font-size: 0.66rem; }' +
        '.weather-pill .wp-more { font-size: 0.58rem; }' +
        '.weather-pill .wp-hint-dot { display: none; }' +
      '}' +
      /* 7일 예보: 요일 | 오전 | 오후 | 최저/최고 4칸 */
      '.wp-week .wp-wcol {' +
        'display: grid; grid-template-columns: 52px minmax(0,1fr) minmax(0,1fr) 54px;' +
        'column-gap: 4px; align-items: center; padding: 0 4px 3px;' +
        'border-bottom: 1px solid var(--line);' +
        'font-size: 0.6rem; font-weight: 700; color: var(--muted); line-height: 1.3;' +
      '}' +
      '.wp-week .wp-wcol span:nth-child(2), .wp-week .wp-wcol span:nth-child(3) { text-align: center; }' +
      '.wp-week .wp-wcol span:last-child { text-align: right; }' +
      '.wp-week .wp-wday-btn { grid-template-columns: 52px minmax(0,1fr) minmax(0,1fr) 54px; column-gap: 4px; }' +
      '.wp-week .wp-wday-half {' +
        'display: inline-flex; align-items: center; justify-content: center; gap: 2px;' +
        'min-width: 0; white-space: nowrap; font-variant-numeric: tabular-nums;' +
      '}' +
      '.wp-week .wp-hic { font-size: 0.9rem; line-height: 1; flex-shrink: 0; }' +
      '.wp-week .wp-hpop { font-size: 0.68rem; font-weight: 800; color: var(--sky-deep); }' +
      '.wp-week .wp-hpop.is-dim { color: var(--muted); font-weight: 700; }' +
      /* 기상청 실황 부가 줄 — 습도·풍속·1시간 강수량 */
      '.wp-obs {' +
        'display: flex; flex-wrap: wrap; align-items: baseline; gap: 1px 8px;' +
        'margin: 7px 0 0; font-size: 0.7rem; font-weight: 700; color: var(--ink-soft); line-height: 1.4;' +
      '}' +
      '.wp-obs[hidden] { display: none; }' +
      '.wp-obs b { font-weight: 800; color: var(--ink); }' +
      '.wp-obs-sep { color: var(--muted); }' +
      /* 일출·일몰·자외선 1줄 슬림 행 (360·320 가로 넘침 0 · 줄바꿈 0) */
      '.wp-sun {' +
        'display: flex; align-items: center; flex-wrap: nowrap; justify-content: center; gap: 0 6px;' +
        'margin: 8px 0 0; padding-top: 7px; border-top: 1px dashed var(--line-strong);' +
        'font-size: 0.7rem; font-weight: 700; color: var(--ink-soft); line-height: 1.35; white-space: nowrap;' +
      '}' +
      '.wp-sun[hidden] { display: none; }' +
      '.wp-sun-item { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }' +
      '.wp-sun-item b { font-weight: 800; color: var(--ink); font-variant-numeric: tabular-nums; }' +
      '.wp-sun-ic { font-size: 0.82rem; line-height: 1; }' +
      '.wp-sun-sep { flex-shrink: 0; color: var(--muted); }' +
      '.wp-uv-b {' +
        'display: inline-block; padding: 1px 6px; border-radius: 999px;' +
        'font-size: 0.66rem; font-weight: 800; line-height: 1.3; white-space: nowrap;' +
      '}' +
      '.wp-uv-b.is-low { background: var(--mint-soft); color: var(--mint-deep); }' +
      '.wp-uv-b.is-mod { background: var(--sky-soft); color: var(--sky-deep); }' +
      '.wp-uv-b.is-high { background: var(--honey-soft); color: var(--honey-deep); }' +
      '.wp-uv-b.is-vhigh { background: #FFE4D2; color: #C24A1E; }' +
      '.wp-uv-b.is-ext { background: var(--brand-soft); color: var(--brand-dark); }' +
      '@media (max-width: 339px) {' +
        '.wp-sun { gap: 0 4px; font-size: 0.64rem; }' +
        '.wp-sun-ic { font-size: 0.76rem; }' +
        '.wp-uv-b { padding: 1px 5px; font-size: 0.6rem; }' +
      '}' +
      /* GPS '내 위치' 팝오버 제목 — 시·도명 앞에 작은 📍 아이콘 */
      '.wp-loc[data-gps="1"]::before { content: "📍"; margin-right: 3px; font-size: 0.74em; vertical-align: 0.06em; }' +
      /* 내 위치 버튼 옆 한 줄 바로가기 (네이버 → · 기상청 →) — 320px에서도 1줄, 넘침 없음 */
      '.wp-acts-row {' +
        'display: flex; align-items: stretch; flex-wrap: nowrap; gap: 6px;' +
      '}' +
      '.wp-acts-row .wp-geo {' +
        'flex: 0 0 auto; min-height: 36px; padding: 7px 11px;' +
        'font-size: 0.78rem; white-space: nowrap;' +
      '}' +
      '.wp-acts-row .wp-link {' +
        'flex: 1 1 0; min-width: 0;' +
        'display: inline-flex; align-items: center; justify-content: center;' +
        'min-height: 36px; padding: 5px 4px; border: 1px solid var(--line); border-radius: 999px;' +
        'background: var(--surface); color: var(--ink-soft); text-decoration: none;' +
        'font-size: 0.72rem; font-weight: 800; line-height: 1.2; white-space: nowrap;' +
        'transition: border-color 0.15s, background 0.15s, color 0.15s;' +
      '}' +
      '.wp-acts-row .wp-link:hover { border-color: var(--brand); background: var(--brand-soft); color: var(--brand-dark); }' +
      '@media (max-width: 339px) {' +
        '.wp-acts-row { gap: 4px; }' +
        '.wp-acts-row .wp-geo { padding: 7px 9px; font-size: 0.74rem; }' +
        '.wp-acts-row .wp-link { padding: 5px 2px; font-size: 0.68rem; }' +
      '}' +
    document.head.appendChild(st);
  }

  /* ---------- 기상청 weather_kma.js 동적 로드 (실패해도 조용히 Open-Meteo 유지) ---------- */
  function loadKma(cb) {
    if (window.WEATHER_KMA) { cb(); return; }
    if (!KMA_SRC) { cb(); return; }
    try {
      var s = document.createElement('script');
      s.src = KMA_SRC;
      s.async = true;
      s.onload = function () { cb(); };
      s.onerror = function () { cb(); };
      setTimeout(cb, 5000);
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { cb(); }
  }

  function applyKmaFromGlobal() {
    if (!window.WEATHER_KMA || !state.loc) return;
    state.kma = pickKma(state.loc);
    render();
  }

  var HINT_HTML = '<span class="wp-hint-dot">· </span>7일 <span class="wp-chev" aria-hidden="true">▾</span>';

  /* ---------- 시작 ---------- */
  function init() {
    if (!pill.querySelector('[data-wp-now]')) {
      /* 버튼 안에 기본 자식이 없는 경우에도 동작하도록 보정 */
      pill.innerHTML = '<span class="wp-ic" aria-hidden="true">⛅</span><span class="wp-now" data-wp-now>날씨</span><span class="wp-more" data-wp-more>' + HINT_HTML + '</span>';
    }
    var moreEl = pill.querySelector('[data-wp-more]');
    if (moreEl && !moreEl.querySelector('.wp-chev')) moreEl.innerHTML = HINT_HTML;
    pill.classList.add('is-loading');
    injectStyles();
    buildPopover();
    loadLocation(initialLocation());
    loadKma(applyKmaFromGlobal);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
