#!/bin/sh
# Prints the Homebrew formula for a tagged release, to put in a tap repository as
# Formula/wrapped-for-claude.rb (for example github.com/DogukanK/homebrew-tap).
#   packaging/homebrew/formula.sh v1.0.0 > ../homebrew-tap/Formula/wrapped-for-claude.rb
# Users then run: brew install DogukanK/tap/wrapped-for-claude && wrapped-for-claude
# The formula builds from the tagged source with the vendored modules, so it needs no prebuilt programs.
set -eu
tag="${1:?usage: formula.sh vX.Y.Z}"
repo="${REPO:-DogukanK/wrapped-for-claude-public}"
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
    system "go", "build", "-mod=vendor", *std_go_args(ldflags: "-s -w")
  end

  test do
    out = shell_output("#{bin}/wrapped-for-claude local --dry-run --claude-dir #{testpath} --app-dir #{testpath} --downloads #{testpath}")
    assert_match "Found on this machine", out
  end
end
EOF
