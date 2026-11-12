#!/usr/bin/env bash
# Builds the app for this Mac and installs it into /Applications, replacing an
# older copy.
set -euo pipefail
cd "$(dirname "$0")/.."

name="APO Photoshop"
target="/Applications/$name.app"

case "$(uname -m)" in
  arm64) arch="osx-arm64" ;;
  *) arch="osx-x64" ;;
esac

# Only the unpacked app for this architecture: no archives, no other targets.
node scripts/build.mjs "$arch" --no-archive

app="tmp/build/$arch/$name.app"
if [[ ! -d "$app" ]]; then
  echo "Built app not found: $app" >&2
  exit 1
fi

# A running copy would keep the old files open, so quit it first.
if pgrep -xq "$name"; then
  osascript -e "quit app \"$name\""
  for _ in {1..20}; do
    pgrep -xq "$name" || break
    sleep 0.5
  done
fi

rm -rf "$target"
ditto "$app" "$target"
# The build output is no longer needed and takes a few hundred megabytes.
rm -rf tmp/build tmp/stage
echo "Installed: $target"
open "$target"
