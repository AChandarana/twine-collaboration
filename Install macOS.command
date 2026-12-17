#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 22 or newer, then run this file again."
  read -r
  exit 1
fi
node scripts/build-mac.cjs
APP="$HOME/Applications/Twine Collaboration.app"
if /usr/libexec/PlistBuddy -c 'Print :ElectronAsarIntegrity' "$APP/Contents/Info.plist" >/dev/null 2>&1; then
  echo "This build needs archive-integrity signing support. The new app has not been signed."
  read -r
  exit 1
fi
/usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier org.twinecollaboration.desktop' "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Set :CFBundleName Twine Collaboration' "$APP/Contents/Info.plist"
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
echo "Created $APP. Configure your server in the app's Server panel."
echo "This macOS build is experimental and has not been validated on Mac hardware."
read -r
