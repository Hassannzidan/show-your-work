---
name: whats-new-customer
description: Makes a short promotional "what's new" video and announcement for customers, in their words, from work that really reached production in a period, the last 7 days by default. Use for a release announcement, changelog post or social update. For teammates, use whats-new-team.
argument-hint: "[period]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/period.js" *) Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/record.js" *) Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/render.js" *)
---

# What's new, for customers

A customer asks one thing: what can I do now that I could not do before? The user asked for: $ARGUMENTS

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/period.js" --for customers
```

Add `--since` and `--until` (`7d` or `YYYY-MM-DD`) for another period, and `--author all` when the announcement is for the whole product.

- `NO PRODUCTION`: read the **production** line of [setup.md](../pr-demo/references/setup.md), show the user the evidence, save their answer in the settings, and run it again.
- `BEHIND <flag>`: ask the user whether customers have it switched on. Leave it out until they say yes.
- **Highlights**: a new ability first, then a daily annoyance that is gone. Leave out security fixes, admin-only work and anything that tells customers their data was at risk.
- **Words**: speak to "you", one gain per line, in words the product's own screens use. Promise only what the clip shows.

Then read [whats-new.md](../whats-new-team/references/whats-new.md) and follow it. Its `<scripts>` folder is `${CLAUDE_PLUGIN_ROOT}/scripts`, and `<for>` is `customers`.
