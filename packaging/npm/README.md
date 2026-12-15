# wrapped-for-claude

Your year with Claude and Claude Code as a tap-through story: what your tokens would cost on the API, active hours, streaks, top tools, badges, developer persona, and shareable cards.

```bash
npx wrapped-for-claude                  # scan locally in pure JS and open your story
npx wrapped-for-claude --dry-run        # print what the page would receive, open nothing
npx wrapped-for-claude --install-skill  # add /wrapped to Claude Code (~/.claude/skills/wrapped/SKILL.md)
npx wrapped-for-claude --keep-year      # set "cleanupPeriodDays": 365 in ~/.claude/settings.json
```

### Privacy & How it runs

- **Pure JavaScript, zero dependencies, zero binary downloads by default.** Reads `~/.claude` locally on your computer and passes aggregate totals in the browser URL fragment (`#cc=...`), which browsers never transmit to any server.
- Modes that need a local HTTP server (`--offline`, `-port`, summaries over 60 KB, or auto-importing an export ZIP from `~/Downloads`) download the checksum-verified prebuilt Go binary for your OS into a temporary folder and clean it up on exit.
- Also runs as a zero-dependency local MCP server (`claude mcp add -s user wrapped -- npx -y wrapped-for-claude --mcp`).

Source & full privacy details: https://github.com/DogukanK/wrapped-for-claude

Unofficial fan project, not affiliated with Anthropic or Spotify. MIT license.
