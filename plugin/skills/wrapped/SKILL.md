---
description: Makes the user's Wrapped for Claude, a year-in-review story of their Claude Code use, and opens it in their browser. Only when the user types /wrapped.
disable-model-invocation: true
allowed-tools: Bash(curl -fsSL https://wrapped.kurnaz.dev/install.sh *)
---

Run this command with the Bash tool, exactly as written:

```
curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh
```

It downloads the `wrapped` program into a temporary folder, checks it against the published checksums, reads
the Claude Code data on this computer, opens the story in the browser and exits. It uploads nothing: the
numbers travel in the part of the link after `#`, which browsers do not send to any server.

Then reply in a few short lines, in the user's language:

- The headline numbers from the "Your <year> with Claude Code" lines of the output, as they are. Don't add
  numbers of your own.
- That the story is open in their browser, with their class, level, badges and a card to share. If the output
  says no browser was opened (an SSH session or no screen), give them the link it printed instead. If the link
  is too long to print, tell them to run `curl -fsSL https://wrapped.kurnaz.dev/install.sh | sh -s -- --phone`
  in their own terminal for a short link and QR code.
- That their claude.ai chats add a chapter: they request the export at
  https://claude.ai/settings/data-privacy-controls, and when the email arrives they drop the zip on the same
  page, which remembers the rest.

If the output says there is no Claude Code history, say so and point them to https://wrapped.kurnaz.dev for
the chats-only path. Don't open, read or summarize any file yourself, and don't run the command a second time.
