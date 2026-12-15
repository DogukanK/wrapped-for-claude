# Wrapped for Claude

Your year with Claude and Claude Code as a tap-through story: hours, streaks, tools, badges, a level and a
card to share. Type `/wrapped:wrapped` in Claude Code.

    /plugin marketplace add DogukanK/wrapped-for-claude
    /plugin install wrapped@kurnaz-dev

## What it runs, reads and sends

`/wrapped:wrapped` runs `wrapped-for-claude --agent` when installed (for example via Homebrew), otherwise runs
the pure-JavaScript `npx --yes wrapped-for-claude --agent` package (zero dependencies, no binary download), and
falls back to `curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh -s -- --agent` (checksum-verified prebuilt
binary) only when neither is on `PATH`.

The program reads Claude Code's history on this computer (`~/.claude` and a few usage counters in `~/.claude.json`; never its tokens or account fields), adds it
up into totals, and opens the story in your browser. It uploads nothing: the totals travel in the part of the
link after `#`, which browsers do not send to any server. Nothing is sent unless you choose to share a card.

The story page comes from `https://wrapped.kurnaz.dev`, which counts page views with Vercel Web Analytics,
Google Analytics and PostHog. They get the page address without the `#` part, so never your totals. If you
choose to create a share link, the site stores your card (optional display name and aggregate numbers) until
you delete it. Details: [privacy policy](https://wrapped.kurnaz.dev/privacy.html).

Source, build steps and the full list of files read:
[github.com/DogukanK/wrapped-for-claude](https://github.com/DogukanK/wrapped-for-claude).

Unofficial fan project, not affiliated with Anthropic. MIT license.
