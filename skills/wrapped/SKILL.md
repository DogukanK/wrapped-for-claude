---
name: wrapped
description: Opens Wrapped for Claude, a year-in-review story of the user's local Claude Code activity (hours, API token value, streaks, tools, badges, developer class, and shareable card), in their browser. Use when the user types /wrapped or asks for their Claude or Claude Code Wrapped, year in review, or usage recap.
---

Open the user's Wrapped for Claude story in their local browser by running one command with the Bash tool (ask for approval when required).

On macOS or Linux, run this exact command, which uses an installed `wrapped-for-claude` binary first, then the pure-JavaScript `npx` package (no binary download), and falls back to the checksum-verified installer only when neither is on `PATH`:

```bash
if command -v wrapped-for-claude >/dev/null 2>&1; then wrapped-for-claude --agent; elif command -v npx >/dev/null 2>&1; then npx --yes wrapped-for-claude --agent; else curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh -s -- --agent; fi
```

On Windows (`win32`, or `uname` reports `MINGW`, `MSYS`, or `CYGWIN`), run:

```powershell
if (Get-Command wrapped-for-claude -ErrorAction SilentlyContinue) { wrapped-for-claude --agent } elseif (Get-Command npx -ErrorAction SilentlyContinue) { npx --yes wrapped-for-claude --agent } else { powershell -NoProfile -Command "& ([ScriptBlock]::Create((irm https://wrapped.kurnaz.dev/install.ps1))) -Agent" }
```

How `--agent` mode works:
- All parsing runs locally on this computer (`~/.claude` and usage counters in `~/.claude.json`; never auth tokens, prompt text, project names, or file paths).
- Aggregate totals travel only after `#cc=` in the browser URL fragment, which browsers never send to any server.
- No usage numbers or personal story URLs are printed to stdout, so nothing sensitive enters this conversation transcript.

After running the command, reply in 2–3 short lines in the user's language:
- If it prints `Check your browser for Wrapped for Claude.`, tell them their story is open in the browser (with their API value, hours, streaks, badges, persona, and shareable cards) — never invent any numbers.
- Mention that they can optionally add their `claude.ai` chat history as a second chapter by requesting an export at https://claude.ai/settings/data-privacy-controls and dropping the ZIP or manifest JSON onto the same page.
- If it fails (for example, a remote/cloud session with no local browser or no local history), relay the exact reason and link to https://wrapped.kurnaz.dev/#setup-help.

Never inspect raw `~/.claude` log files yourself, never print a personal `#cc=` URL, and do not run the command twice.
