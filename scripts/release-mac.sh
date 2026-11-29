#!/usr/bin/env bash
# Build, sign, and notarize mdo for macOS.
#
# Usage:
#   scripts/release-mac.sh [--universal]
#
# Builds for Apple Silicon (arm64) by default; must be run on an Apple Silicon Mac.
# --universal additionally includes Intel (x86_64) code. Intel Macs are not
# officially distributed, so this is only for local use.
#
# Prerequisites (one time):
#   - A "Developer ID Application" certificate in the login keychain
#   - Notarization credentials stored in the keychain:
#       xcrun notarytool store-credentials mdo-notary \
#         --apple-id "<Apple ID>" --team-id "<Team ID>"
#     (run this in a regular terminal; it prompts for an app-specific password)
#
# Environment overrides:
#   APPLE_SIGNING_IDENTITY  signing identity (default: first Developer ID Application found)
#   NOTARY_PROFILE          notarytool keychain profile (default: mdo-notary)
#
# Output:
#   src-tauri/target/<target>/release/bundle/macos/mdo.app   (signed, notarized, stapled)
#   dist-mac/mdo_<version>_<arch>.dmg                        (signed, notarized, stapled)

set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"

# ---- options ---------------------------------------------------------------
UNIVERSAL=0
for arg in "$@"; do
  case "$arg" in
    --universal) UNIVERSAL=1 ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done

# ---- toolchains ------------------------------------------------------------
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
if ! command -v npm >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  export NVM_DIR="$HOME/.nvm"
  . "$NVM_DIR/nvm.sh"
fi
for cmd in npm npx cargo xcrun codesign hdiutil; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "error: '$cmd' not found" >&2; exit 1; }
done

# ---- credentials -----------------------------------------------------------
NOTARY_PROFILE="${NOTARY_PROFILE:-mdo-notary}"
if [ -z "${APPLE_SIGNING_IDENTITY:-}" ]; then
  APPLE_SIGNING_IDENTITY="$(security find-identity -v -p codesigning \
    | sed -n 's/.*"\(Developer ID Application: .*\)"/\1/p' | head -n1)"
fi
[ -n "$APPLE_SIGNING_IDENTITY" ] || { echo "error: no Developer ID Application identity found" >&2; exit 1; }

if ! xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" >/dev/null 2>&1; then
  echo "error: notarytool profile '$NOTARY_PROFILE' is not usable." >&2
  echo "       Run: xcrun notarytool store-credentials $NOTARY_PROFILE --apple-id <id> --team-id <team>" >&2
  exit 1
fi

# Tauri notarizes on its own when these are set; we do it ourselves with the keychain profile.
unset APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID APPLE_API_KEY APPLE_API_ISSUER APPLE_API_KEY_PATH
export APPLE_SIGNING_IDENTITY

VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version")"
if [ "$UNIVERSAL" -eq 1 ]; then
  rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null
  TARGET_ARGS=(--target universal-apple-darwin)
  BUNDLE_DIR="src-tauri/target/universal-apple-darwin/release/bundle"
  ARCH="universal"
else
  TARGET_ARGS=()
  BUNDLE_DIR="src-tauri/target/release/bundle"
  if [ "$(uname -m)" != "arm64" ]; then
    echo "error: run this on an Apple Silicon Mac (or pass --universal)" >&2
    exit 1
  fi
  ARCH="aarch64"
fi
APP="$BUNDLE_DIR/macos/mdo.app"
OUT_DIR="$ROOT/dist-mac"
DMG="$OUT_DIR/mdo_${VERSION}_${ARCH}.dmg"

echo "==> mdo $VERSION ($ARCH)"
echo "    identity: $APPLE_SIGNING_IDENTITY"
echo "    profile:  $NOTARY_PROFILE"

notarize() {
  echo "==> Notarizing $(basename "$1")"
  xcrun notarytool submit "$1" --keychain-profile "$NOTARY_PROFILE" --wait \
    | tee /dev/stderr | grep "status: Accepted" >/dev/null \
    || { echo "error: notarization failed (see 'xcrun notarytool log <id> --keychain-profile $NOTARY_PROFILE')" >&2; exit 1; }
}

# ---- 1. build & sign the app ----------------------------------------------
echo "==> Installing dependencies"
npm ci

echo "==> Building and signing mdo.app"
npx tauri build --bundles app ${TARGET_ARGS[@]+"${TARGET_ARGS[@]}"}

# ---- 2. notarize & staple the app -----------------------------------------
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
ditto -c -k --keepParent "$APP" "$WORK/mdo.zip"
notarize "$WORK/mdo.zip"
xcrun stapler staple "$APP"

# ---- 3. build, sign, notarize & staple the DMG ----------------------------
echo "==> Creating DMG"
mkdir -p "$OUT_DIR" "$WORK/dmg"
ditto "$APP" "$WORK/dmg/mdo.app"
ln -s /Applications "$WORK/dmg/Applications"
rm -f "$DMG"
hdiutil create -volname "mdo" -srcfolder "$WORK/dmg" -ov -format UDZO "$DMG" >/dev/null
codesign --force --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$DMG"
notarize "$DMG"
xcrun stapler staple "$DMG"

# ---- 4. verify -------------------------------------------------------------
echo "==> Verifying"
spctl -a -vv -t exec "$APP"
spctl -a -vv -t open --context context:primary-signature "$DMG"

echo
echo "Done:"
echo "  $ROOT/$APP"
echo "  $DMG"
