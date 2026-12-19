<p align="center"><img src="docs/icon.svg" width="104" alt=""></p>

<h1 align="center">Wrapped for Claude</h1>

<p align="center">Your year with Claude and Claude Code as a tap-through story:<br>API token value, hours, streaks, tools, badges, a level and a card to share.</p>

<p align="center">
  <a href="https://wrapped.kurnaz.dev"><img src="https://img.shields.io/badge/Get_your_Wrapped-wrapped.kurnaz.dev-D97757?style=for-the-badge&logo=claude&logoColor=white" alt="Get your Wrapped"></a>
  <a href="https://wrapped.kurnaz.dev/?demo"><img src="https://img.shields.io/badge/Watch_the_demo-121212?style=for-the-badge&logo=youtubeshorts&logoColor=d4ff3a" alt="Watch the demo"></a>
</p>

<p align="center">
  <a href="https://github.com/DogukanK/wrapped-for-claude/actions/workflows/ci.yml"><img src="https://github.com/DogukanK/wrapped-for-claude/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/DogukanK/wrapped-for-claude/releases/latest"><img src="https://img.shields.io/github/v/release/DogukanK/wrapped-for-claude?color=d4ff3a&labelColor=121212" alt="Latest release"></a>
  <a href="https://www.npmjs.com/package/wrapped-for-claude"><img src="https://img.shields.io/npm/v/wrapped-for-claude?logo=npm&color=d4ff3a&labelColor=121212" alt="npm"></a>
  <a href="https://www.npmjs.com/package/wrapped-for-claude"><img src="https://img.shields.io/npm/dm/wrapped-for-claude?color=d4ff3a&labelColor=121212" alt="npm downloads"></a>
  <a href="#install"><img src="https://img.shields.io/badge/Claude_Code-plugin-D97757?logo=claude&logoColor=white&labelColor=121212" alt="Claude Code plugin"></a>
  <a href="go.mod"><img src="https://img.shields.io/github/go-mod/go-version/DogukanK/wrapped-for-claude?logo=go&labelColor=121212" alt="Go version"></a>
  <a href="#what-leaves-your-machine"><img src="https://img.shields.io/badge/privacy-local--first-d4ff3a?labelColor=121212" alt="Local-first"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/DogukanK/wrapped-for-claude?color=d4ff3a&labelColor=121212" alt="MIT license"></a>
  <a href="https://github.com/DogukanK/wrapped-for-claude/stargazers"><img src="https://img.shields.io/github/stars/DogukanK/wrapped-for-claude?style=social" alt="GitHub stars"></a>
</p>

<p align="center">
  <img src="docs/terminal.gif" height="400" alt="The command in a terminal: it lists what it found, prints a few headline numbers and opens the story">
  &nbsp;
  <img src="docs/story.gif" height="400" alt="The story playing: hours, calendar, busiest day, tools, habits, chat topics, badges, class and the share card">
</p>
<p align="center"><sub>Sample data. Videos for sharing: <a href="docs/promo.mp4">16:9</a> · <a href="docs/story.mp4">9:16</a></sub></p>

<p align="center"><b>One command, nothing to sign up for:</b></p>

```bash
npx wrapped-for-claude
```

<p align="center"><sub>Pure local JS, zero dependencies, no binary download. <a href="#install">Homebrew, <code>/wrapped</code> skill, MCP, curl & PowerShell</a> work too. Like it? A ⭐ helps others find it.</sub></p>

> Unofficial fan project. Not affiliated with, endorsed by or sponsored by Anthropic or Spotify. "Claude" is a
> trademark of Anthropic.

## Install

With Node 18 or later, on macOS, Linux or Windows (runs locally in pure JavaScript, zero dependencies, no binary download):

    npx wrapped-for-claude

With Homebrew on macOS or Linux (prebuilt binary, no Go or Node needed):

    brew trust --formula dogukank/tap/wrapped-for-claude   # Homebrew 7 asks you to trust a tap first
    brew install dogukank/tap/wrapped-for-claude
    wrapped-for-claude

On macOS or Linux without Node or Homebrew:

    curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh

On Windows, in PowerShell:

    irm https://wrapped.kurnaz.dev/install.ps1 | iex

### Add `/wrapped` inside Claude Code (skill, slash command, MCP or plugin)

Pick whichever fits your workflow — all of them scan locally and keep usage numbers out of the chat transcript:

- **With the `skills` CLI** (gives you `/wrapped` in every project):

      npx skills add DogukanK/wrapped-for-claude

- **With `npx` or Homebrew** (writes `~/.claude/skills/wrapped/SKILL.md`):

      npx wrapped-for-claude --install-skill

- **Plain Markdown via `curl`** (inspectable 40-line `SKILL.md`, zero binaries):

      mkdir -p ~/.claude/skills/wrapped && curl -fsSL https://wrapped.kurnaz.dev/skill.md -o ~/.claude/skills/wrapped/SKILL.md

- **Local MCP server** (works in both Claude Code and Claude Desktop):

      claude mcp add -s user wrapped -- npx -y wrapped-for-claude --mcp

- **Claude Code plugin marketplace** (adds `/wrapped:wrapped`):

      /plugin marketplace add DogukanK/wrapped-for-claude
      /plugin install wrapped@kurnaz-dev

The `install.sh` and `install.ps1` scripts download the prebuilt `wrapped` program for your system into a temporary folder, check it against
the published `SHA256SUMS`, run `wrapped local`, and remove the folder when it stops. Pass flags through with
`sh -s --`, for example `curl -fsSL .../install.sh | sh -s -- --dry-run`. `npx wrapped-for-claude` runs the scan directly in Node.js and downloads the Go binary only for local-server modes (`--offline`, `-port`, summaries over 60 KB, or auto-importing an export ZIP from `~/Downloads`). Or build from source (below) and run
`./wrapped` (no arguments means `wrapped local`).

From a local Claude Code chat, use [Copy for Claude Code](https://wrapped.kurnaz.dev), paste the request,
and approve the command. The request works without installing a plugin. If the browser does not open,
see [setup help](https://wrapped.kurnaz.dev/#setup-help).
Agent mode opens a browser on the same computer and keeps the totals and personal link out of
command output. Use a regular terminal for phone links and other explicit modes.

### What happens

1. It scans your Claude Code data and prints what it found, then a few headline numbers: hours, sessions,
   prompts, your longest streak, your busiest hours and top tools. They are counted the way the story counts.
2. It opens the story in your browser, straight at the first slide. The totals travel to the public site in
   the address after `#cc=`, the part of a link browsers never send to a server; the page reads them, removes
   them from the address bar and keeps them in this browser.
3. The last slide offers to add your claude.ai chats. Open the export email and add the conversation ZIP files
   or manifest JSON on the same site. The site remembers your Claude Code chapter in that browser.

In a terminal it then waits for a key: Enter opens the story again, `p` prints a short link and a QR code for
your phone or another computer, `q` quits. The short link (`/o/<id>#k=<key>`) is the one thing that uploads
anything: the program encrypts the summary with a fresh AES-256-GCM key, uploads only the encrypted bytes,
and puts the key in the link after `#`. The server cannot read them and deletes them after 24 hours.
`--phone` does the same without asking. Without a terminal (inside Claude Code, a script) it prints and exits.

Over SSH or without a screen it opens nothing and prints the link (or offers `p`) for your own computer.

It serves the page from this computer instead, on 127.0.0.1 with a random port, a launch code, and Host and
Origin checks, when you pass `--offline`, when your claude.ai export is already in `~/Downloads` (a page cannot
read your Downloads, so the local server hands it over), or when your history is too big for a link. The
browser opens with a one-time launch code; the link printed in the terminal works as often as needed while the
program runs. A tab opened without either code explains how to get in, and Enter in the terminal opens a new
tab. It watches Downloads for a single-file ZIP export. For exports split into parts, select the conversation
ZIP files together in the browser. The local server stops when you close the tab, or after `-max-life` (2h).

Flags: `-claude-dir` (default `$CLAUDE_CONFIG_DIR` or `~/.claude`), `-app-dir` (the Claude desktop app's data folder), `-downloads`, `-public`, `-phone`, `-offline`, `-no-open`, `-dry-run`, `--install-skill`, `--uninstall-skill`, `--keep-year`; with `npx` also `--mcp` and `--binary`; with the local page also `-port` and `-max-life`.

## What leaves your machine

- **Nothing, until you choose a link-sharing action.** All parsing and analysis run on your machine: the scan in
  `wrapped local`, the rest in your browser. The export zip and Claude Code logs are never uploaded. By default
  the story page comes from the public site and gets your totals in the address after `#`, which the browser
  keeps to itself; so you trust that site's page code, as with the hosted version. `--offline` serves the page
  from your computer too.
- **A phone link** (`p` or `--phone`) uploads the summary encrypted with a key that only the link holds; the
  server stores bytes it cannot read for 24 hours.
- **Link sharing** sends the standard card with the optional display name and aggregate numbers (counts, hours, streaks, level,
  class, badge ids). No chat titles, message text, prompts, file paths, tool arguments or project names. The
  server checks and trims the card again before storing it.
- In local mode the card goes through the local server to `-public` (default https://wrapped.kurnaz.dev),
  which re-checks it the same way. The page itself never talks to another origin.
- **Every link has a delete token**, kept in your browser, that removes the card from the server. After publishing from the local app, open “Keep access to delete this link” so the public site can remember the token in the same browser.
- Share buttons open X, LinkedIn, Reddit, Threads, Bluesky, WhatsApp or Telegram only when you click one; the
  link is created at that moment. Saving or copying the card image uploads nothing. Fonts and the zip reader are
  served from this binary.
- **Analytics on the public site only.** wrapped.kurnaz.dev counts page views with Vercel Web Analytics, Speed
  Insights, Google Analytics and PostHog. PostHog also counts setup and story progress, share actions and fixed
  error categories. They get the page address without the part after `#`, so they never get
  your totals or tokens. There is no autocapture and no session recording. Phone-link pages (`/o/…`) and the page
  `wrapped local` serves load no analytics, and a self-hosted server loads none unless you set the `WRAPPED_*`
  analytics variables.

The full [privacy policy](https://wrapped.kurnaz.dev/privacy.html) covers the site, the program and the plugin.

The browser bundles JSZip and pako. Their notices are included with the [third-party licenses](web/licenses/).

## Data sources

| Source | Where it comes from | What is used |
| --- | --- | --- |
| claude.ai chats | Settings → Privacy → Export data; the email links to a ZIP or a manifest | `conversations.json`: dates, message counts, word counts, keyword topics |
| Claude Code daily totals | `~/.claude/stats-cache.json` | messages, sessions and tool calls per day |
| Claude Code prompts | `~/.claude/history.jsonl` | prompt times, grouped into sessions |
| Claude Code transcripts | `~/.claude/projects/*/*.jsonl` | session length, tool and subagent counts, models, tokens, plan mode, interrupts, compactions, working and thinking time, effort, lines added and removed, new files, pull requests, images, web searches; commands reduced to a known program name |
| Claude Code counters | `~/.claude.json` | launch count, first use, queued prompts, skill and plugin use counts, your buddy's name. Nothing else in the file is read |
| Routines | `~/.claude/scheduled-tasks/` | how many there are |
| Claude app: Code sessions | `<app data>/Claude/claude-code-sessions/` | which sessions ran in the desktop app, turns, side chats |
| Claude app: Cowork tasks | `<app data>/Claude/local-agent-mode-sessions/` | task count and the same transcript numbers as above |
| Claude Code on the web | not covered | its sessions live on Anthropic's servers |

Claude Code deletes transcripts after 30 days by default (`cleanupPeriodDays`), while prompt history and daily
totals are kept. So sessions, prompts, streaks and active days cover the whole year, but the numbers that only
transcripts hold (tokens, models, API value, lines changed, pull requests, commands, subagents) cover the last
month or so, and hours for older months are estimated from prompt times. The terminal and the page say when
this happened. To keep a full year from today onward, run `npx wrapped-for-claude --keep-year` (sets `"cleanupPeriodDays": 365` in `~/.claude/settings.json`); it can't bring
back transcripts that are already gone.

Claude Code data comes in one way: the command, which reads these files itself (`scan.go`). The claude.ai
export adds chat activity. Open the link in the email. If Claude gives you a manifest JSON, add it on the page
to find the conversation downloads, then select all those ZIPs together. You can also add unpacked
`conversations.json` files.

## Check before you share: `--dry-run`

    ./wrapped local --dry-run

Prints the coverage table and the exact aggregate JSON the page would get, then exits. No server, no browser,
no network. That JSON is everything the story learns about your Claude Code use, and the share card is a
subset of it.

## Build from source

Go 1.24 or newer. Standard library plus vendored `golang.org/x/image` and `rsc.io/qr`; no network needed to build.

    go build -mod=vendor -o wrapped .
    go vet -mod=vendor ./... && go test -mod=vendor -race ./...

## Running the site

For maintainers: the same program with flags is the server behind wrapped.kurnaz.dev (the page, share links,
card images, phone links, the install scripts and the programs they fetch).

    ./wrapped -addr 127.0.0.1:8787 -base-url http://127.0.0.1:8787 -data ./data -dl ./dl

If you serve the site behind a reverse proxy, set `-base-url` to the site's public HTTPS origin.

Flags: `-addr`, `-data` (one small JSON file per share, and `blobs/` for phone links), `-base-url` (public
origin, needed for correct share links behind a proxy), optional `-legacy-url` (preserves old card links and
installers while redirecting the old homepage), `-trust-proxy` (default true: X-Forwarded-For only from
loopback or private peers), `-dl` (a folder with `wrapped-darwin-arm64`, `wrapped-darwin-amd64`,
`wrapped-linux-amd64`, `wrapped-linux-arm64`, `wrapped-windows-amd64.exe` and their `SHA256SUMS`, made with
`shasum -a 256 wrapped-* > SHA256SUMS`), `-ip-header` (headers your host sets to the client address, such as
`CF-Connecting-IP,X-Real-IP`; with `WRAPPED_PROXY_SECRET` set, all but the last are trusted only on requests
whose `X-Wrapped-Proxy` header carries that secret, which your CDN adds). A `Dockerfile` is included. Deploy the server before new programs: a new program
writes links only the new page reads.

wrapped.kurnaz.dev runs on Vercel as a Go function built by `scripts/vercel-build.sh`, which bakes in the server
flags and embeds the programs for `/dl` (`-tags embeddl`). With
`KV_REST_API_URL` and `KV_REST_API_TOKEN` set (Upstash Redis), cards and phone links are kept in Redis instead
of `-data`.

`packaging/npm` contains the Node launcher behind `npx wrapped-for-claude`, `packaging/homebrew/formula.sh vX.Y.Z`
generates a formula for a tagged release, `plugin/` contains the Claude Code plugin that adds `/wrapped:wrapped`, and `plugin-directory/` the
edition submitted to the Claude plugin directory, which does the same scan in JavaScript (`plugin-directory/mcp/scan.mjs`,
kept in step with `scan.go` by `test/plugin-scan.test.mjs`) from a local MCP server that needs only Node.js.

`testdata/scan.golden.json` pins the aggregate schema shared by the Go scanner and the page
(`normalizeCode` in `web/app.js`); `go test ./... -update` rewrites it after an intended change.

## Limits worth knowing

- Share creation is rate limited to 10 per hour per IP, phone links to 30.
- Summaries longer than 60,000 characters as a link use the local page instead.
- "More active than X%" shows only once 50 wraps are published, and compares only against published wraps.
- Topic categories and the manners counters are keyword guesses made in the browser.
- The claude.ai export parser was written against the documented export shape and tested with synthetic files.

## Share yours

Post your card with **#ClaudeWrapped**, or drop it in [Show and tell](https://github.com/DogukanK/wrapped-for-claude/discussions/categories/show-and-tell).

**On your GitHub profile.** After you create a share link, press “Copy for GitHub README” and paste the result
into your profile README. It looks like this, with your card:

```markdown
[![My year with Claude](https://wrapped.kurnaz.dev/og/<id>.png)](https://wrapped.kurnaz.dev/w/<id>)
```

Or add the badge to any README:

[![Wrapped for Claude](https://img.shields.io/badge/Wrapped_for-Claude-D97757?logo=claude&logoColor=white)](https://wrapped.kurnaz.dev)

```markdown
[![Wrapped for Claude](https://img.shields.io/badge/Wrapped_for-Claude-D97757?logo=claude&logoColor=white)](https://wrapped.kurnaz.dev)
```

## Contributing

Translations, new badges, classes and card designs are the easiest way in. See [CONTRIBUTING.md](CONTRIBUTING.md)
and the [open issues](https://github.com/DogukanK/wrapped-for-claude/issues).

<a href="https://star-history.com/#DogukanK/wrapped-for-claude&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=DogukanK/wrapped-for-claude&type=Date&theme=dark">
    <img alt="Star history" src="https://api.star-history.com/svg?repos=DogukanK/wrapped-for-claude&type=Date" width="600">
  </picture>
</a>

## Security and license

Report vulnerabilities privately: see [SECURITY.md](SECURITY.md). MIT licensed: see [LICENSE](LICENSE).
