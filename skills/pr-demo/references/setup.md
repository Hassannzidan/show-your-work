# Demo setup

Once per project. Find each answer in the repo first, then ask the user to confirm them all in one message.

## 1. Tools

```bash
node "<scripts>/doctor.js"
```

For each `MISSING` line, tell the user what it is and offer to install it; install on their yes. The video packages come with the same command plus `--install`. Done when only optional lines are missing.

## 2. Settings

Write `.show-your-work/config.json` in the main checkout. The folder ignores itself in git, and every worktree shares it.

```json
{
  "start": "pnpm dev",
  "url": "http://localhost:3000",
  "viewport": { "width": 1440, "height": 810 },
  "login": [
    { "goto": "/login" },
    { "type": "{env:DEMO_EMAIL}", "into": "input[type=email]" },
    { "type": "{env:DEMO_PASSWORD}", "into": "input[type=password]" },
    { "click": "text=Sign in", "waitFor": "text=Dashboard" }
  ],
  "brand": { "accent": "#2f5bea", "background": "#eef1f6", "ink": "#17202c", "logo": "public/logo.svg" },
  "production": { "branch": "main", "why": "deploy.yml deploys main to the production environment" },
  "repos": ["../shop-api"],
  "offer": true
}
```

Leave out what does not apply; a backend-only project needs only `brand` and `production`.

- **start, url**: from the package scripts, README or compose file.
- **login**: a demo account with made-up data. Ask the user to put its values in `.show-your-work/.env` themselves, so they stay out of this chat.
- **brand**: from the theme file or CSS variables. The `intro` skill can turn it into an animated opening.
- **production**: what customers actually have. Look at the deploy workflows, `gh release list`, `gh api repos/{owner}/{repo}/environments` and branch names. Branch names alone mislead, so state the evidence in `why`, and have the user confirm.
- **repos**: other checkouts of the same product, so "what's new" covers them too. Each keeps its own `production` in its own settings.
- **offer**: `false` stops the suggestion after a new PR.
- **tools**: full paths for `ffmpeg`, `ffprobe` or `chrome` when they are not found on their own.

Done when `doctor.js` is clean, the user has confirmed the settings, and, for a project with a screen, the app answers at `url`.
