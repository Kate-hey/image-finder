#!/bin/bash
# Builds "build/Image Finder.app". Needs Xcode. No Xcode project and no dependencies.
# The Final Cut extension is included when Apple's Workflow Extension SDK is installed.
#   SDK_DIR=/path/to/WorkflowExtensionSDK.sdk   use an SDK in another place
#   SIGN_ID="Apple Development: ..."            sign with that identity (default: local ad hoc signature)
set -euo pipefail
cd "$(dirname "$0")"

SIGN_ID="${SIGN_ID:--}"
APP="build/Image Finder.app"
MACOS=13.0
SHARED=(Sources/SearchEngine.swift Sources/Downloader.swift Sources/FinalCutPasteboard.swift Sources/Settings.swift
        Sources/Cutout.swift Sources/ResultTile.swift Sources/FinderViewController.swift)

copy_js() {
  mkdir -p "$1/js"
  cp ../src/providers.js ../src/util.js js/bridge.js "$1/js/"
}

# compile <output> <swiftc arguments>: one binary for Apple silicon and Intel.
# -S leaves out debug entries, which hold folder paths from the Mac that built it.
compile() {
  local out="$1" arch; shift
  for arch in arm64 x86_64; do
    xcrun swiftc -O -swift-version 5 -target "$arch-apple-macos$MACOS" "$@" -Xlinker -S -o "$out-$arch"
  done
  lipo -create "$out-arm64" "$out-x86_64" -output "$out"
  rm "$out-arm64" "$out-x86_64"
}

# A Developer ID signature needs Apple's timestamp to be notarized; a local one cannot have it.
sign() {
  local stamp=--timestamp
  [ "$SIGN_ID" = - ] && stamp=--timestamp=none
  codesign --force --sign "$SIGN_ID" "$stamp" --options runtime --entitlements ImageFinder.entitlements "$1"
}

rm -rf build
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp App-Info.plist "$APP/Contents/Info.plist"
copy_js "$APP/Contents/Resources"
cp AppIcon.icns "$APP/Contents/Resources/"
compile "$APP/Contents/MacOS/ImageFinder" "${SHARED[@]}" Sources/SelfTest.swift Sources/main.swift

if [ -z "${SDK_DIR:-}" ]; then
  SDK_DIR="$(ls -d /Library/Developer/SDKs/WorkflowExtension*.sdk 2>/dev/null | tail -1 || true)"
fi
if [ -n "$SDK_DIR" ]; then
  [ -f "$SDK_DIR/usr/lib/libProExtension.a" ] || { echo "No usr/lib/libProExtension.a in $SDK_DIR" >&2; exit 1; }
  EXT="$APP/Contents/PlugIns/ImageFinderExtension.appex"
  mkdir -p "$EXT/Contents/MacOS" "$EXT/Contents/Resources"
  cp Extension/Info.plist "$EXT/Contents/Info.plist"
  copy_js "$EXT/Contents/Resources"
  cp AppIcon.icns "$EXT/Contents/Resources/"
  compile "$EXT/Contents/MacOS/ImageFinderExtension" -application-extension -parse-as-library \
    -module-name ImageFinderExtension "${SHARED[@]}" Extension/ExtensionViewController.swift \
    -L "$SDK_DIR/usr/lib" -lProExtension -framework CoreMedia \
    -Xlinker -e -Xlinker _ProExtensionMain
  sign "$EXT"
  echo "Final Cut extension: included"
else
  # Still check that the extension's code compiles; only linking needs the SDK.
  xcrun swiftc -typecheck -swift-version 5 -target "arm64-apple-macos$MACOS" -application-extension -parse-as-library \
    "${SHARED[@]}" Extension/ExtensionViewController.swift
  echo "Final Cut extension: left out (Workflow Extension SDK not found)"
fi

sign "$APP"
codesign --verify --deep --strict "$APP"
echo "Built $APP"
