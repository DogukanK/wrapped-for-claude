---
description: Makes the user's Wrapped for Claude, a year-in-review story of their Claude Code use, and opens it in their browser. Only when the user types /wrapped:wrapped.
disable-model-invocation: true
allowed-tools: Bash(curl -fsSL https://wrapped.kurnaz.dev/install.sh *)
---

Run this command with the Bash tool, exactly as written. Claude Code asks the user once to allow the `sh` step.

```
curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh
```

On Windows (the platform is win32, or `uname` says MINGW, MSYS or CYGWIN), `install.sh` refuses to run, so
run this instead, also exactly as written:

```
powershell -NoProfile -Command "& ([ScriptBlock]::Create((irm https://wrapped.kurnaz.dev/install.ps1))) -Agent"
```

It downloads the `wrapped` program into a temporary folder, checks it against the published checksums, reads
the Claude Code data on this computer, opens the story in the browser and exits. Inside Claude Code it
deliberately prints no usage numbers, so none of them reach this conversation, and it uploads nothing: the
numbers travel in the part of the link after `#`, which browsers do not send to any server.

Then reply in a few short lines, in the user's language:

- If the output says "Check your browser for Wrapped for Claude.", tell them the story is open in their
  browser, with their numbers, class, level, badges and a card to share. Don't make up any numbers.
- If the output tells them to run the command in their own terminal (no browser, or a history too large for a
  link), give them `curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh` to run there, or
  `curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh -s -- --phone` for a short link and QR code.
- That their claude.ai chats add a chapter: they request the export at
  https://claude.ai/settings/data-privacy-controls, and when the email arrives they drop the zip on the same
  page, which remembers the rest.

If the output says there is no Claude Code history, say so and point them to https://wrapped.kurnaz.dev for
the chats-only path. Don't open, read or summarize any file yourself, and don't run the command a second time.
