#!/bin/bash
# Moves the real mouse pointer for a few seconds. Needs permission to post events (Accessibility).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=build/drag-test
rm -rf "$OUT"; mkdir -p "$OUT/js"
cp ../src/providers.js ../src/util.js js/bridge.js "$OUT/js/"
cp Tests/DragTest.swift "$OUT/main.swift"
xcrun swiftc -swift-version 5 Sources/SearchEngine.swift Sources/Downloader.swift Sources/FinalCutPasteboard.swift \
  Sources/Settings.swift Sources/Cutout.swift Sources/ResultTile.swift Sources/FinderViewController.swift "$OUT/main.swift" -o "$OUT/DragTest"
status=0
for answer in copy generic; do
  echo "== target answers $answer"
  "$OUT/DragTest" target "$answer" & target=$!
  sleep 2
  "$OUT/DragTest" source || status=1
  kill "$target"
done
exit $status
