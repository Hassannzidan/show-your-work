---
name: whats-new-team
description: Makes a short "what's new" video and list of the work a person finished in a period, the last 7 days by default, for their own team. Use for a weekly update, sprint review, stand-up or "what did I ship". For customers or marketing, use whats-new-customer.
argument-hint: "[period]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/period.js" *) Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/record.js" *) Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/render.js" *)
---

# What's new, for the team

Teammates want to know what works differently now and whether it touches them. The user asked for: $ARGUMENTS

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/period.js" --for team
```

Add `--since` and `--until` (`7d` or `YYYY-MM-DD`) for another period, and `--author <login>` or `all` for other people.

- **Highlights**: what teammates will notice or must do differently.
- **Words**: plain and factual; product and feature names are fine.
- **Still open**: one line in the list, never in the video as done.

Then read [whats-new.md](references/whats-new.md) and follow it. Its `<scripts>` folder is `${CLAUDE_PLUGIN_ROOT}/scripts`, and `<for>` is `team`.
