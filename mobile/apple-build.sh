#!/bin/bash
# Run after npm run stage && npx cap sync ios. No uploads or account changes.
set -euo pipefail

action=${1:-check}
output=${2:-ios/App/output}
case "$action" in
  check|simulator|unsigned-archive|signed-archive) ;;
  *) echo 'Usage: ./apple-build.sh [check|simulator|unsigned-archive|signed-archive] [output-directory]' >&2; exit 2 ;;
esac
if [[ "$output" != /* ]]; then output="$PWD/$output"; fi
cd "$(dirname "$0")"
project=ios/App/App.xcodeproj
node apple-check.mjs
swiftc -frontend -parse ios/App/App/*.swift
xmllint --nonet --noout "$project/xcshareddata/xcschemes/App.xcscheme" \
  "$project/project.xcworkspace/contents.xcworkspacedata" ios/App/App/Base.lproj/*.storyboard
if [[ "$action" == check ]]; then exit 0; fi

if ! xcode=$(xcodebuild -version 2>/dev/null) || [[ ! "$xcode" =~ ^Xcode[[:space:]]([0-9]+) ]] || (( BASH_REMATCH[1] < 26 )); then
  echo '需要完整的 Xcode 26 或更新版本。可用 DEVELOPER_DIR 选择现有 Xcode。' >&2
  exit 1
fi
sdk=iphoneos
if [[ "$action" == simulator ]]; then sdk=iphonesimulator; fi
version=$(xcrun --sdk "$sdk" --show-sdk-version)
if (( ${version%%.*} < 26 )); then echo "需要 26 或更新版本的 $sdk SDK。" >&2; exit 1; fi
printf '%s\n%s SDK %s\n' "$xcode" "$sdk" "$version"

args=(-project "$project" -scheme App -configuration Release -sdk "$sdk"
      -derivedDataPath "$output/DerivedData" -clonedSourcePackagesDirPath "$output/SourcePackages")
if [[ -n "${APPLE_BUILD_NUMBER:-}" ]]; then
  [[ "$APPLE_BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]] || { echo 'APPLE_BUILD_NUMBER 应为正整数。' >&2; exit 2; }
  args+=("CURRENT_PROJECT_VERSION=$APPLE_BUILD_NUMBER")
fi

if [[ "$action" == simulator ]]; then
  # Local simulator uses ad-hoc signing and never requests a development team.
  bundle="$output/simulator/App.app"
  test ! -e "$bundle" || { echo "请选择空目录，已存在 $bundle" >&2; exit 1; }
  mkdir -p "$output/simulator"
  xcodebuild "${args[@]}" -destination 'generic/platform=iOS Simulator' "ARCHS=$(uname -m)" build
  ditto "$output/DerivedData/Build/Products/Release-iphonesimulator/App.app" "$bundle"
else
  if [[ "$action" == unsigned-archive ]]; then
    args+=(CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO)
    destination="$output/unsigned"
  else
    [[ "${APPLE_TEAM_ID:-}" =~ ^[A-Z0-9]{10}$ ]] || { echo '请提供已获授权的 APPLE_TEAM_ID。' >&2; exit 2; }
    test "${APPLE_BUNDLE_ID:-}" = "$(node -p "require('./capacitor.config.json').appId")" ||
      { echo 'APPLE_BUNDLE_ID 必须与已注册并配置在项目内的标识符一致。' >&2; exit 2; }
    args+=("DEVELOPMENT_TEAM=$APPLE_TEAM_ID")
    destination="$output/signed"
  fi
  archive="$destination/EchoDiary.xcarchive"
  test ! -e "$archive" || { echo "请选择空目录，已存在 $archive" >&2; exit 1; }
  mkdir -p "$destination"
  xcodebuild "${args[@]}" -destination 'generic/platform=iOS' -archivePath "$archive" archive
  bundle="$archive/Products/Applications/App.app"
  if [[ "$action" == signed-archive ]]; then
    codesign --verify --deep --strict "$bundle"
    test -s "$bundle/embedded.mobileprovision"
  fi
fi
node apple-check.mjs "$bundle" "$sdk"
echo "构建完成 $bundle"
