# 육아온 — 전국 육아 생활정보 (시안 v0.1)

전국 시·도별 **공공·가성비 놀이터 / 일반 놀이터 / 소아과·야간병원·약국 / 키즈카페 가격 비교** 정보를 담는 정적 웹사이트 시안입니다.
빌드 도구 없이 순수 HTML · CSS · JS 파일만으로 동작해서 GitHub Pages에 폴더째 올리면 바로 열립니다.

## 파일 구성

```
parenting-info-site/
├── index.html              # 전국 권역·시·도 허브 (메인)
├── seoul/
│   └── index.html          # 서울 상세 샘플 페이지 (탭·검색·필터·가격 비교표)
├── assets/
│   ├── style.css           # 공통 스타일 (모바일 우선 반응형, 밝고 따뜻한 톤)
│   ├── app.js              # 공통 스크립트 (허브 검색 / 탭·검색·필터·렌더링)
│   └── seoul-data.js       # 서울 상세 페이지 예시 데이터 (시설·가격)
├── screenshots/            # 렌더링 확인 스크린샷
└── README.md
```

## 로컬에서 확인하기

```bash
cd parenting-info-site
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000 접속
# 서울 상세 페이지: http://localhost:8000/seoul/
```

`index.html` 파일을 더블클릭해도 대부분 동작하지만, 상대 경로·해시 이동까지 정확히 확인하려면 위처럼 로컬 서버로 여는 것을 권장합니다.

## GitHub Pages에 올리기

1. 이 폴더(`parenting-info-site`)를 GitHub 저장소에 그대로 올립니다. (저장소 루트에 `index.html`이 오도록)
2. 저장소 **Settings → Pages**에서 Branch를 `main` / `/ (root)`로 지정합니다.
3. `https://<아이디>.github.io/<저장소이름>/` 로 메인 허브가 열리고, 서울 샘플은 `.../seoul/` 로 열립니다.
4. 나중에 다른 지역을 추가할 때는 `seoul/` 폴더를 복사해 `busan/`, `gyeonggi/` 처럼 만들고, `assets/<지역>-data.js`만 교체하면 됩니다.

## 꼭 바꿔야 할 곳 (운영 전 체크리스트)

### 1) 쇼핑 리워드(제휴) 링크
| 위치 | 파일 | 바꿀 내용 |
|---|---|---|
| 상단 리워드 스트립 | `index.html` → `.reward-strip` 안의 `<a class="mini-reward" href="#">` | `href="#"` 를 실제 제휴 링크로 교체, `data-placeholder-link` 속성 삭제 |
| 하단 리워드 카드 | `index.html` → `#rewards` 안의 `.reward-card` 링크 4개 | `href="#"` → 쿠팡 파트너스 / 네이버 쇼핑 커넥트 링크, `slot-tag` 배지 삭제, 상품명·설명·가격 문구 수정 |
| 서울 페이지 리워드 카드 | `seoul/index.html` → `#rewards` 안의 `.reward-card` 링크 4개 | 위와 동일 |
| 공정위 대가성 문구 | 두 페이지의 `.disclosure` | 문구는 그대로 두고, 실제 제휴 프로그램에 맞게 유지 (쿠팡 파트너스는 전용 문구 사용) |

- 링크 연결 전까지는 `href="#"`을 누르면 "제휴 링크 자리입니다" 안내 토스트가 뜹니다. (`data-placeholder-link` 속성이 있는 링크만 해당)
- 쿠팡 파트너스 링크에는 `rel="nofollow sponsored noopener"`를 붙여 두는 것을 권장합니다.
- 대가성 문구(필수 고지)는 글/페이지 상단 또는 하단에 눈에 띄게 유지해야 합니다.

### 2) 시설·가격 데이터
- **서울 상세 데이터**: `assets/seoul-data.js` 한 파일에서 관리합니다.
  - `tabs.public.items` — 공공·가성비 놀이터 / 공공 키즈카페
  - `tabs.playground.items` — 일반 놀이터
  - `tabs.medical.items` — 소아과·야간/주말 병원·약국
  - `tabs.prices.groups` — 대형/소형 키즈카페 가격 비교표 (`weekday`, `weekend`, `daypass`는 원 단위 숫자)
- 각 항목의 `real: true` 는 "실제 공공시설 참고" 배지가 붙고, 없으면 "시안 예시 데이터" 배지가 붙습니다. 실제 정보로 교체한 항목은 `real: true`로 바꾸거나 배지 문구를 수정하세요.
- 필터 칩은 각 탭의 `filters` 배열로 정해지고, 항목의 `tags` 배열 값과 정확히 일치하면 걸러집니다. 새 필터를 추가하려면 `filters`와 `tags`를 함께 맞춰 주세요.
- 시설명·주소·운영시간·요금을 실제 정보로 바꿀 때는 **보건복지부 달빛어린이병원·응급의료포털(E-Gen)**, **건강보험심사평가원 병원·약국 정보**, **각 지자체 공공데이터/어린이놀이시설 안전관리 정보(행정안전부)**, **국토교통부 TAGO** 등을 원천으로 사용하고, 페이지의 안내 문구("시안용 예시 데이터")를 실제 운영 문구로 바꿔 주세요.

### 3) 안내 문구·브랜드
- 사이트 이름 "육아온"과 설명 문구는 두 `index.html`의 `<title>`, 헤더 `.brand`, 푸터에서 교체할 수 있습니다.
- 실제 서비스 전에는 `seoul/index.html`의 `.sample-box`(시안 안내 박스)와 푸터의 "시안" 문구를 실제 운영 문구로 바꾸거나 삭제하세요.

## 기타 메모
- 외부 폰트·라이브러리 의존성이 없어 오프라인에서도 동일하게 보입니다. Pretendard 등 웹폰트를 쓰고 싶다면 `assets/style.css`의 `--font` 맨 앞에 이미 `"Pretendard"`가 들어 있으니 `<head>`에 폰트 링크만 추가하면 됩니다.
- 서울 페이지는 URL 해시로 탭을 바로 열 수 있습니다: `seoul/#public`, `seoul/#playground`, `seoul/#medical`, `seoul/#prices`
