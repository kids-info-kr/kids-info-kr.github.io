# 오늘 뭐하고 놀지? 안드로이드 앱 (`kr.kidsinfo.yookaon`)

`https://kids-info-kr.github.io/` 를 전체 화면 WebView로 감싼 가벼운 안드로이드 앱입니다.

- 앱 이름: 오늘 뭐하고 놀지? · 패키지 `kr.kidsinfo.yookaon` · 버전 `1.0.3` (versionCode 4) · minSdk 24 · targetSdk 34
- JavaScript/DOM 저장소/캐시 기본(라이브 업데이트 반영), HTTPS만 허용(`usesCleartextTraffic=false`)
- 상단 상태바·내비게이션바 크림색(`#FFF9F0`) + 어두운 아이콘
- 뒤로 가기: 웹뷰 히스토리 뒤로 이동, 더 없으면 종료
- `kids-info-kr.github.io` 이외의 주소는 기본 브라우저/외부 앱으로 넘김 (`m.place.naver.com`, `map.kakao.com`, `link.coupang.com`, `docs.google.com`, `tel:`, `intent://`, `nmap://`, `kakaomap://` 등)
- 오프라인 화면 + "다시 시도" 버튼, 당겨서 새로고침

## 구성

```
android-app/
├─ AndroidManifest.xml
├─ src/kr/kidsinfo/yookaon/MainActivity.java
├─ res/            (아이콘 mipmap-*dpi, 적응형 아이콘 anydpi-v26, 레이아웃/색/문구)
├─ tools/make_icons.py   (크림 배경 + 새싹 런처 아이콘 생성)
└─ build.sh        (Gradle 없이 aapt2·javac·d8·zipalign·apksigner로 빌드)
```

## 다시 빌드하기

필요: JDK 17, Android SDK `platforms;android-34` · `build-tools;34.0.0`, python3(+Pillow는 아이콘 재생성 시에만).

```bash
# (아이콘을 바꿀 때만) python3 tools/make_icons.py

export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
export YOOKAON_KEYSTORE=/path/to/yookaon-release.p12   # 서명 키(공개 저장소에 올리지 않음)
bash build.sh /path/to/yookaon-v1.0.3.apk
```

> 서명 키를 바꾸면 기존에 설치한 앱 위에 업데이트 설치가 되지 않으므로, 같은 키를 계속 사용하세요.
