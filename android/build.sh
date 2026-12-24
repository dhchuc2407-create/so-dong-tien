#!/bin/sh
# Đóng gói APK. Cần: aapt, zipalign, apksigner, dalvik-exchange, JDK.
# Biến môi trường: ANDROID_JAR (lớp Java của Android, API 33 trở lên), ANDROID_RES_JAR (tài nguyên hệ thống API 32 hoặc 33, aapt không đọc được bản mới hơn), KEYSTORE, KEYPASS_FILE, OUT (nơi ghi file .apk).
# Bản cập nhật phải ký bằng đúng khóa cũ và tăng versionCode trong AndroidManifest.xml.
set -eu
cd "$(dirname "$0")/.."
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
mkdir -p "$B/gen" "$B/cls" "$B/assets/www"

cp -r index.html manifest.webmanifest css js icons fonts "$B/assets/www/"
cp -r android/res "$B/res"; mkdir -p "$B/res/drawable-nodpi"; cp icons/icon-512.png "$B/res/drawable-nodpi/icon_fg.png"
aapt package -f -m -J "$B/gen" -M android/AndroidManifest.xml -S "$B/res" -A "$B/assets" -I "$ANDROID_RES_JAR" -F "$B/a.apk"
javac -nowarn --release 8 -Xlint:-options -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$B/cls" "$B"/gen/vn/sodongtien/app/R.java android/MainActivity.java
dalvik-exchange --dex --min-sdk-version=26 --output="$B/classes.dex" "$B/cls"
(cd "$B" && aapt add a.apk classes.dex >/dev/null)
zipalign -f 4 "$B/a.apk" "$B/b.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass "file:$KEYPASS_FILE" --out "$OUT" "$B/b.apk"
