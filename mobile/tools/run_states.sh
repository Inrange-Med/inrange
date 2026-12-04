#!/bin/sh
# Signs in as every seeded patient (tools/seeded_states.json) on the running emulator and screenshots Home,
# saving the device's JS errors per patient. Usage: tools/run_states.sh <out-dir>
OUT=${1:?out dir}; mkdir -p "$OUT"
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home PATH="$PATH:$HOME/Library/Android/sdk/platform-tools"
python3 -c "import json;[print(p['mobile'], p['key']) for p in json.load(open('$(dirname "$0")/seeded_states.json'))['patients']]" 2>/dev/null > "$OUT/list.txt" || exit 1
while read -r mobile key; do
  [ "$key" = "NEW" ] && continue
  d="$OUT/$key"; mkdir -p "$d"; adb logcat -c
  timeout 240 "$HOME/.maestro/maestro/bin/maestro" test -e MOBILE="$mobile" -e CODE=123456 -e OUT="$d" "$(dirname "$0")/../.maestro/state-home.yaml" > "$d/maestro.txt" 2>&1
  r=$?; adb logcat -d | grep -E "ReactNativeJS.*(Error|Warning|Unhandled)|FATAL EXCEPTION" > "$d/jserrors.txt"
  echo "$key $mobile exit=$r jserrors=$(wc -l < "$d/jserrors.txt" | tr -d ' ')"
done < "$OUT/list.txt"
