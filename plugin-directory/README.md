# Wrapped for Claude

Your year with Claude Code as a tap-through story: hours, streaks, your busiest day, top tools and models, badges,
a level and a card to share. Type `/wrapped:wrapped` in Claude Code, or ask Claude for your year in review, and
the story opens in your browser.

Needs Node.js 18 or later, which runs the plugin's small local server.

## What it runs, reads and sends

The plugin has one skill and one local MCP server, `mcp/server.mjs`, with one tool, `open_wrapped`. The server
uses only Node.js's own modules: no packages are downloaded or installed.

When the tool runs, `mcp/scan.mjs`:

- reads, on your computer only, what Claude Code keeps in `~/.claude` (or `CLAUDE_CONFIG_DIR`): `history.jsonl`,
  the session transcripts under `projects/`, `stats-cache.json` and the `scheduled-tasks` folder; a few usage
  counters in `~/.claude.json` (launches, queued prompts, skill and plugin use, your buddy's name), never its
  tokens or account fields; and the Claude desktop app's session index and Cowork tasks, if you have the app;
- adds them up into counts, dates and short labels such as tool and model names. Prompt text, file names, project
  names and full commands never leave the scan;
- writes a small page to your temporary folder, readable only by you, that forwards your browser to
  `https://wrapped.kurnaz.dev/#cc=...` with the totals after the `#`, and deletes it 8 seconds later.

The server itself sends nothing over the network, and the tool returns no numbers to the conversation. Browsers
don't send the part of a link after `#` to the site, so your totals stay in your browser. The story page at
wrapped.kurnaz.dev loads analytics (Vercel Web Analytics and Speed Insights, Google Analytics, PostHog EU), which
see page views without the `#` part. If you choose to share a card, the site stores that card until you delete it.
The [privacy policy](https://wrapped.kurnaz.dev/privacy.html) has the details.

## Without Node.js

Open [wrapped.kurnaz.dev](https://wrapped.kurnaz.dev) and run the command under "Run in your terminal" for your
system. It does the same scan with a single program.

Source: [github.com/DogukanK/wrapped-for-claude](https://github.com/DogukanK/wrapped-for-claude). Unofficial fan
project, not affiliated with Anthropic. MIT license.
