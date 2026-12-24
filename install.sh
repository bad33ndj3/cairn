#!/bin/sh
# Installs the newest cairn in /Applications, or replaces an older one. For people who like the terminal, and for agents: docs/install-for-agents.md.
# It asks only github.com, needs no sudo, and changes nothing but /Applications/cairn.app. Reviews and the login stay where they are.
set -eu

releases=https://github.com/bad33ndj3/cairn/releases
target=/Applications/cairn.app
stop() { echo "cairn is not installed: $1" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || stop 'it only works on a Mac.'
[ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ] || stop 'it needs a Mac with Apple silicon.'
[ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ] || stop 'it needs macOS 13 Ventura or later.'
[ -w /Applications ] || stop 'this account may not change /Applications. Ask the owner of the Mac.'
if [ -e "$target" ] && [ ! -w "$target" ]; then stop "this account may not change $target."; fi
if pgrep -f "^$target/Contents/MacOS/cairn" >/dev/null; then stop 'cairn is open. Quit cairn, and run this again.'; fi

work=$(mktemp -d)
trap 'rm -rf "$work" "$target.new"' EXIT
get() { curl --fail --silent --show-error --location --proto '=https' --retry 3 --output "$2" "$1" || stop "could not download $1"; }
field() { plutil -extract "$1" raw -o - "$work/feed.json"; }

get "$releases/latest/download/cairn-darwin-arm64.json" "$work/feed.json"
version=$(field version)
url=$(field url)
case $url in "$releases/download/"*) ;; *) stop 'the release names a download from another place.' ;; esac
echo "Downloading cairn $version, about 125 MB."
get "$url" "$work/cairn.zip"
[ "$(shasum -a 256 "$work/cairn.zip" | cut -d' ' -f1)" = "$(field sha256)" ] || stop 'the download is damaged: its checksum is wrong.'
ditto -x -k "$work/cairn.zip" "$work"
codesign --verify --deep --strict "$work/cairn.app" || stop 'the app is damaged: its signature is wrong.'

# The new app is complete before the old one goes.
rm -rf "$target.new"
ditto "$work/cairn.app" "$target.new"
rm -rf "$target"
mv "$target.new" "$target"
echo "cairn $version is in /Applications. Open it with: open $target"
