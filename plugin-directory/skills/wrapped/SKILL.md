---
description: Opens Wrapped for Claude, a year-in-review story of the user's Claude Code use, in their browser. Use when the user types /wrapped:wrapped or asks for their Claude or Claude Code year in review, "wrapped", or a shareable recap of their usage.
---

Call the `open_wrapped` tool from this plugin's `wrapped` MCP server. It reads the Claude Code history on this
computer, adds it up here and opens the story in the user's browser. It returns no numbers, and you never see any.

When it succeeds, say in one or two short lines, in the user's language, that their story is open in the browser:
they tap through it there and can share a card at the end. Add that their claude.ai chats can make a second
chapter: they request the export at https://claude.ai/settings/data-privacy-controls and add the file on the same
page when the email arrives.

When it fails, pass on its message in plain words. If the tool isn't available, it is usually because Node.js is
not installed: they can install Node.js 18 or later and restart Claude Code, or open https://wrapped.kurnaz.dev and
run the command under "Run in your terminal" in their own terminal.

Don't read the user's files yourself, don't run any command, and don't make up any of their numbers.
