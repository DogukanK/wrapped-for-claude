#!/bin/sh
# Wrapped for Claude, one-line install for macOS and Linux:
#   curl -fsSL https://<this site>/install.sh | sh
# Downloads the "wrapped" program for this computer into a temporary folder, checks it against the
# published SHA256SUMS, and runs "wrapped local": it reads your Claude Code data on this computer and
# opens your Wrapped in the browser with the totals after the "#" in the address, which browsers do not
# send to any server. Nothing is uploaded unless you ask for a phone link or press "Create share link".
# The temporary folder is removed when it stops. Pass flags after "sh -s --", for example: curl -fsSL .../install.sh | sh -s -- --dry-run
set -eu

ORIGIN="__WRAPPED_ORIGIN__" # filled in by the server that serves this file
if [ -z "$ORIGIN" ]; then
  echo "This copy of the script has no site address in it. Download it from the Wrapped site." >&2
  exit 1
fi

os=$(uname -s)
arch=$(uname -m)
case "$os" in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  *) echo "This installer supports macOS and Linux. On Windows, run in PowerShell: irm $ORIGIN/install.ps1 | iex" >&2; exit 1 ;;
esac
case "$arch" in
  x86_64 | amd64) arch=amd64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *) echo "No build for this processor ($arch). Open $ORIGIN in your browser instead." >&2; exit 1 ;;
esac
name="wrapped-$os-$arch"

dir=$(mktemp -d 2>/dev/null || mktemp -d -t wrapped)
trap 'rm -rf "$dir"' EXIT
trap 'exit 130' INT TERM

echo "Downloading $name from $ORIGIN ..."
curl -fsSL "$ORIGIN/dl/SHA256SUMS" -o "$dir/SHA256SUMS"
want=$(awk -v n="$name" '$2 == n { print $1 }' "$dir/SHA256SUMS")
if [ -z "$want" ]; then
  echo "No checksum for $name on $ORIGIN, so nothing was downloaded." >&2
  exit 1
fi
# The checksum in the address names this exact build, so caches on the way can keep it.
curl -fsSL "$ORIGIN/dl/$want/$name" -o "$dir/wrapped"
if command -v sha256sum >/dev/null 2>&1; then
  got=$(sha256sum "$dir/wrapped" | awk '{ print $1 }')
else
  got=$(shasum -a 256 "$dir/wrapped" | awk '{ print $1 }')
fi
if [ -z "$want" ] || [ "$want" != "$got" ]; then
  echo "The download does not match its checksum, so it was not run." >&2
  exit 1
fi
chmod +x "$dir/wrapped"
echo "Checksum OK."
echo

# The script itself arrives on standard input, so give the program the terminal for its one question.
if [ -r /dev/tty ] && (exec </dev/tty) 2>/dev/null; then
  "$dir/wrapped" local --public "$ORIGIN" "$@" </dev/tty
else
  "$dir/wrapped" local --public "$ORIGIN" "$@"
fi
