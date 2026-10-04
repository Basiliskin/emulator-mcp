#!/usr/bin/env bash
set -euo pipefail

variant="${1:-default}"
case "$variant" in
  default) package="com.example.testapp"; out_name="test-app.apk"; strip_launcher=0; add_permission=0 ;;
  --no-launcher) package="com.example.testapp.nolauncher"; out_name="test-app-no-launcher.apk"; strip_launcher=1; add_permission=0 ;;
  --with-permission) package="com.example.testapp.permission"; out_name="test-app-permission.apk"; strip_launcher=0; add_permission=1 ;;
  --with-text-field) package="com.example.testapp.textfield"; out_name="test-app-text-field.apk"; strip_launcher=0; add_permission=0; java_src_dir="src-text-field" ;;
  --with-tap-target) package="com.example.testapp.taptarget"; out_name="test-app-tap-target.apk"; strip_launcher=0; add_permission=0; java_src_dir="src-tap-target" ;;
  --with-url-view) package="com.example.testapp.urlview"; out_name="test-app-url-view.apk"; strip_launcher=0; add_permission=0; java_src_dir="src-url-view"; add_url_view=1 ;;
  --with-delayed-change) package="com.example.testapp.delayedchange"; out_name="test-app-delayed-change.apk"; strip_launcher=0; add_permission=0; java_src_dir="src-delayed-change" ;;
  *) echo "usage: build.sh [--no-launcher|--with-permission|--with-text-field|--with-tap-target|--with-url-view|--with-delayed-change]" >&2; exit 2 ;;
esac
java_src_dir="${java_src_dir:-src}"
add_url_view="${add_url_view:-0}"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
build_tools="$sdk/build-tools/36.1.0"
android_jar="$sdk/platforms/android-36/android.jar"
export JAVA_HOME="${TEST_APK_JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
java_bin="$JAVA_HOME/bin"

for path in "$build_tools/aapt2" "$build_tools/d8" "$build_tools/zipalign" "$build_tools/apksigner" \
  "$android_jar" "$java_bin/javac" "$java_bin/keytool"; do
  [ -e "$path" ] || { echo "missing tool: $path" >&2; exit 1; }
done

out="$here/build"
work="$out/work-${package##*.}"
rm -rf "$work"
mkdir -p "$work/classes"

keystore="$out/test.keystore"
if [ ! -f "$keystore" ]; then
  "$java_bin/keytool" -genkeypair -keystore "$keystore" -storepass android -keypass android \
    -alias test -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=emulator-mcp test" >/dev/null 2>&1
fi

sed "s/@PACKAGE@/$package/" "$here/AndroidManifest.xml" >"$work/AndroidManifest.xml"
if [ "$strip_launcher" = 1 ]; then
  sed -i.bak '/<intent-filter>/,/<\/intent-filter>/d' "$work/AndroidManifest.xml"
  rm "$work/AndroidManifest.xml.bak"
fi
if [ "$add_permission" = 1 ]; then
  sed -i.bak 's|<application|<uses-permission android:name="android.permission.CAMERA" />\
    <application|' "$work/AndroidManifest.xml"
  rm "$work/AndroidManifest.xml.bak"
fi
if [ "$add_url_view" = 1 ]; then
  sed -i.bak 's|android:exported="true">|android:exported="true" android:launchMode="singleTop">|' "$work/AndroidManifest.xml"
  sed -i.bak 's|</activity>|<intent-filter>\
                <action android:name="android.intent.action.VIEW" />\
                <category android:name="android.intent.category.DEFAULT" />\
                <category android:name="android.intent.category.BROWSABLE" />\
                <data android:scheme="mcpurl" />\
            </intent-filter>\
        </activity>|' "$work/AndroidManifest.xml"
  rm "$work/AndroidManifest.xml.bak"
fi

"$java_bin/javac" --release 8 -classpath "$android_jar" -d "$work/classes" "$here/$java_src_dir/MainActivity.java" 2>/dev/null
"$build_tools/d8" --lib "$android_jar" --output "$work" "$work"/classes/com/example/testapp/*.class
"$build_tools/aapt2" link -o "$work/base.apk" -I "$android_jar" --manifest "$work/AndroidManifest.xml"
(cd "$work" && zip -q base.apk classes.dex)
"$build_tools/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
"$build_tools/apksigner" sign --ks "$keystore" --ks-pass pass:android --key-pass pass:android \
  --out "$out/$out_name" "$work/aligned.apk"
"$build_tools/apksigner" verify "$out/$out_name"
echo "built $out/$out_name ($(wc -c <"$out/$out_name" | tr -d ' ') bytes)"
