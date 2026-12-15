---
description: Opens Wrapped for Claude, a year-in-review story of the user's local Claude Code activity (hours, API token value, streaks, tools, badges, developer class, and shareable card), in their browser. Use when the user types /wrapped:wrapped or asks for their Claude or Claude Code Wrapped, year in review, or usage recap.
---

Run one command with the Bash tool to open the user's story in their browser. Claude Code asks the user to allow it first.

On macOS or Linux, run this exact command (prefers an installed `wrapped-for-claude` binary or the pure-JavaScript `npx` package with zero binary download, and falls back to `install.sh` only when neither is on `PATH`):

```
if command -v wrapped-for-claude >/dev/null 2>&1; then wrapped-for-claude --agent; elif command -v npx >/dev/null 2>&1; then npx --yes wrapped-for-claude --agent; else curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh -s -- --agent; fi
```

On Windows (the platform is win32, or `uname` says MINGW, MSYS or CYGWIN), run this instead, exactly as written:

```
powershell -NoProfile -Command "if (Get-Command wrapped-for-claude -ErrorAction SilentlyContinue) { wrapped-for-claude --agent } elseif (Get-Command npx -ErrorAction SilentlyContinue) { npx --yes wrapped-for-claude --agent } else { & ([ScriptBlock]::Create((irm https://wrapped.kurnaz.dev/install.ps1))) -Agent }"
```

Inside Claude Code, `--agent` reads the local Claude Code data on this computer, opens the story in the browser and exits. It deliberately prints no usage numbers or personal URLs, so none of them reach this conversation, and it uploads nothing: the totals travel in the part of the link after `#`, which browsers do not send to any server.

Then reply in a few short lines, in the user's language:

- If the output says "Check your browser for Wrapped for Claude.", tell them the story is open in their browser, with their API token value, hours, streaks, class, level, badges and cards to share. Don't make up any numbers.
- If the output tells them to run the command in their own terminal (no browser, or a history too large for a link), give them `npx wrapped-for-claude` (or `curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh`) to run there, or add `--phone` for a short link and QR code.
- That their claude.ai chats add a chapter: they request the export at https://claude.ai/settings/data-privacy-controls, and when the email arrives they drop the ZIP or manifest JSON on the same page, which remembers the rest.

If the output says there is no Claude Code history, say so and point them to https://wrapped.kurnaz.dev for the chats-only path. Don't open, read or summarize any file yourself, and don't run the command a second time.
