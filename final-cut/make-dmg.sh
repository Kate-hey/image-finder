#!/bin/bash
# Builds the app and packs "build/image-finder-final-cut-<version>.dmg" for testers.
# Without a Developer ID the app is not notarized, and testers must allow it in System Settings.
#   SIGN_ID="Developer ID Application: ..." NOTARY_PROFILE=<name> ./make-dmg.sh   signed and notarized
#   (make the profile once with: xcrun notarytool store-credentials <name>)
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
APP="build/Image Finder.app"
[ -d "$APP/Contents/PlugIns/ImageFinderExtension.appex" ] || { echo "The Final Cut extension is missing; install Apple's SDK first" >&2; exit 1; }

DMG="build/image-finder-final-cut-$(plutil -extract CFBundleShortVersionString raw App-Info.plist)-test.dmg"
mkdir build/dmg
ditto "$APP" "build/dmg/Image Finder.app"
ln -s /Applications build/dmg/Applications
hdiutil create -quiet -volname "Image Finder" -srcfolder build/dmg -format UDZO "$DMG"
rm -r build/dmg

if [ -n "${NOTARY_PROFILE:-}" ]; then
  codesign --sign "$SIGN_ID" --timestamp "$DMG"
  xcrun notarytool submit "$DMG" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DMG"
fi
shasum -a 256 "$DMG"
