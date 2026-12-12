# Wrapped for Claude

Your year with Claude and Claude Code as a tap-through story: hours, streaks, tools, badges, a level and a
card to share. Type `/wrapped:wrapped` in Claude Code.

    /plugin marketplace add DogukanK/wrapped-for-claude
    /plugin install wrapped@kurnaz-dev

## What it runs, reads and sends

`/wrapped:wrapped` runs one command, `curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh`. The script downloads the
prebuilt `wrapped` program for your system from `https://wrapped.kurnaz.dev/dl/` into a temporary folder,
checks it against the published `SHA256SUMS`, runs it, and removes the folder when it stops.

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
