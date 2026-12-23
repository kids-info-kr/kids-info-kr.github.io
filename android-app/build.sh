#!/usr/bin/env bash
# 오늘 뭐하고 놀지? APK 수동 빌드 스크립트 (Gradle 없이 Android SDK 빌드툴만 사용)
#   필요: JDK 17, Android SDK (platforms;android-34, build-tools;34.0.0), python3
#   사용: ANDROID_HOME=/path/to/sdk JAVA_HOME=/path/to/jdk YOOKAON_KEYSTORE=/path/key.p12 bash build.sh [출력.apk]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
BUILD_TOOLS="${BUILD_TOOLS:-$SDK/build-tools/34.0.0}"
PLATFORM_JAR="${PLATFORM_JAR:-$SDK/platforms/android-34/android.jar}"
JAVA_BIN="${JAVA_HOME:+$JAVA_HOME/bin/}"
VERSION_NAME="1.0.3"
VERSION_CODE="4"
BUILD="$ROOT/build"
OUT_APK="${1:-$BUILD/yookaon-v${VERSION_NAME}.apk}"

KS="${YOOKAON_KEYSTORE:-$ROOT/signing/yookaon-release.p12}"
KS_PASS="${YOOKAON_KEYSTORE_PASS:-yookaon2026!}"
KS_ALIAS="${YOOKAON_KEY_ALIAS:-yookaon}"

for f in "$BUILD_TOOLS/aapt2" "$BUILD_TOOLS/d8" "$BUILD_TOOLS/zipalign" "$BUILD_TOOLS/apksigner" "$PLATFORM_JAR"; do
  [ -e "$f" ] || { echo "missing build tool: $f" >&2; exit 1; }
done
[ -f "$KS" ] || { echo "missing keystore: $KS (set YOOKAON_KEYSTORE)" >&2; exit 1; }

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"

echo "[1/7] aapt2 compile"
"$BUILD_TOOLS/aapt2" compile --dir "$ROOT/res" -o "$BUILD/res.zip"

echo "[2/7] aapt2 link"
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD/unsigned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$ROOT/AndroidManifest.xml" \
  --java "$BUILD/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --no-version-vectors \
  "$BUILD/res.zip"

echo "[3/7] javac"
find "$ROOT/src" "$BUILD/gen" -name '*.java' > "$BUILD/sources.txt"
"${JAVA_BIN}javac" -source 8 -target 8 -Xlint:-options -encoding UTF-8 \
  -bootclasspath "$PLATFORM_JAR" -classpath "$PLATFORM_JAR" \
  -d "$BUILD/classes" @"$BUILD/sources.txt"

echo "[4/7] d8 (dex)"
find "$BUILD/classes" -name '*.class' > "$BUILD/classes.txt"
"$BUILD_TOOLS/d8" --release --lib "$PLATFORM_JAR" --min-api 24 \
  --output "$BUILD/dex" @"$BUILD/classes.txt"

echo "[5/7] package classes.dex"
python3 - "$BUILD/unsigned.apk" "$BUILD/dex" "$BUILD/unaligned.apk" <<'PY'
import os, sys, zipfile
src, dex_dir, dst = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        zi = zipfile.ZipInfo(item.filename, date_time=item.date_time)
        if item.filename == "resources.arsc" or item.filename.lower().endswith(".png"):
            zi.compress_type = zipfile.ZIP_STORED
        else:
            zi.compress_type = item.compress_type
        zi.external_attr = item.external_attr
        zout.writestr(zi, data)
    for name in sorted(os.listdir(dex_dir)):
        if name.endswith(".dex"):
            zout.write(os.path.join(dex_dir, name), name)
print("packaged:", ", ".join(sorted(os.listdir(dex_dir))))
PY

echo "[6/7] zipalign"
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD/unaligned.apk" "$BUILD/aligned.apk"

echo "[7/7] apksigner sign"
mkdir -p "$(dirname "$OUT_APK")"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KS" --ks-type PKCS12 --ks-key-alias "$KS_ALIAS" \
  --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out "$OUT_APK" "$BUILD/aligned.apk"

echo "--- verify ---"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT_APK"
"$BUILD_TOOLS/aapt2" dump badging "$OUT_APK" | grep -E "^(package|application-label|launchable-activity|sdkVersion|targetSdkVersion|uses-permission)" || true
ls -l "$OUT_APK"
echo "OK: $OUT_APK"
