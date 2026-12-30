# Contributing

```bash
node --test                             # fast checks, nothing to install
node scripts/doctor.js --install        # the video packages, about 130 MB
bash examples/todo-app/make-demo.sh     # a whole video of the example app
claude --plugin-dir .                   # Claude Code with your copy of the plugin
```

Skills are read by a model on every use, so keep them short and say each thing once. A rule that a script can check belongs in the script.

## Releasing

1. Raise `version` in `.claude-plugin/plugin.json`. Users get an update only when it changes.
2. Add `## <version>` with its notes at the top of `CHANGELOG.md`.
3. Merge to `main`. When CI passes it creates the tag and the GitHub release.

Merging a Dependabot update reaches users only with the next version.
