#!/bin/sh
# Prints the Homebrew formula for a tagged release, to put in a tap repository as
# Formula/wrapped-for-claude.rb (for example github.com/DogukanK/homebrew-tap):
#   packaging/homebrew/formula.sh v1.2.0 > ../personal/homebrew-tap/Formula/wrapped-for-claude.rb
# Users then run: brew install dogukank/tap/wrapped-for-claude && wrapped-for-claude
#
# By default the formula installs the prebuilt binary from the GitHub release (fast, no Go toolchain needed).
# Pass --from-source after the tag to emit a source-built formula instead.
set -eu

tag="${1:?usage: formula.sh vX.Y.Z [--from-source]}"
mode="${2:-binary}"
ver="${tag#v}"
repo="${REPO:-DogukanK/wrapped-for-claude}"

if [ "$mode" = "--from-source" ]; then
  url="https://github.com/$repo/archive/refs/tags/$tag.tar.gz"
  sha=$(curl -fsSL "$url" | shasum -a 256 | awk '{ print $1 }')
  cat <<EOF
class WrappedForClaude < Formula
  desc "Your year with Claude and Claude Code as a tap-through story"
  homepage "https://wrapped.kurnaz.dev"
  url "$url"
  sha256 "$sha"
  license "MIT"

  depends_on "go" => :build

  def install
    system "go", "build", "-mod=vendor", *std_go_args(ldflags: "-s -w -X main.version=$tag")
  end

  test do
    out = shell_output("#{bin}/wrapped-for-claude local --dry-run --claude-dir #{testpath} --app-dir #{testpath} --downloads #{testpath}")
    assert_match "Found on this machine", out
  end
end
EOF
  exit 0
fi

if [ -n "${SHA256SUMS_FILE:-}" ] && [ -f "$SHA256SUMS_FILE" ]; then
  sums=$(cat "$SHA256SUMS_FILE")
else
  sums=$(curl -fsSL "https://github.com/$repo/releases/download/$tag/SHA256SUMS")
fi

sum_for() {
  printf '%s\n' "$sums" | awk -v n="$1" '$2 == n { print tolower($1); exit }'
}

sha_darwin_arm64=$(sum_for wrapped-darwin-arm64)
sha_darwin_amd64=$(sum_for wrapped-darwin-amd64)
sha_linux_arm64=$(sum_for wrapped-linux-arm64)
sha_linux_amd64=$(sum_for wrapped-linux-amd64)

for s in "$sha_darwin_arm64" "$sha_darwin_amd64" "$sha_linux_arm64" "$sha_linux_amd64"; do
  if [ -z "$s" ]; then
    echo "missing checksum in SHA256SUMS for $tag" >&2
    exit 1
  fi
done

cat <<EOF
class WrappedForClaude < Formula
  desc "Your year with Claude and Claude Code as a tap-through story"
  homepage "https://wrapped.kurnaz.dev"
  version "$ver"
  license "MIT"

  livecheck do
    url "https://github.com/$repo"
    strategy :github_latest
  end

  on_macos do
    if Hardware::CPU.arm?
      url "https://github.com/$repo/releases/download/v#{version}/wrapped-darwin-arm64", using: :nounzip
      sha256 "$sha_darwin_arm64"
    else
      url "https://github.com/$repo/releases/download/v#{version}/wrapped-darwin-amd64", using: :nounzip
      sha256 "$sha_darwin_amd64"
    end
  end

  on_linux do
    if Hardware::CPU.arm?
      url "https://github.com/$repo/releases/download/v#{version}/wrapped-linux-arm64", using: :nounzip
      sha256 "$sha_linux_arm64"
    else
      url "https://github.com/$repo/releases/download/v#{version}/wrapped-linux-amd64", using: :nounzip
      sha256 "$sha_linux_amd64"
    end
  end

  def install
    os = OS.mac? ? "darwin" : "linux"
    arch = Hardware::CPU.arm? ? "arm64" : "amd64"
    bin.install "wrapped-#{os}-#{arch}" => "wrapped-for-claude"
  end

  test do
    out = shell_output("#{bin}/wrapped-for-claude local --dry-run --claude-dir #{testpath} --app-dir #{testpath} --downloads #{testpath}")
    assert_match "Found on this machine", out
  end
end
EOF
