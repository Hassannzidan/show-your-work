#!/usr/bin/env bash
# Makes a whole video of the example app, with an intro, in .show-your-work/example. CI runs it on every change.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=.show-your-work/example
mkdir -p "$work"
[ -f .show-your-work/config.json ] || echo '{ "brand": { "accent": "#2f5bea" } }' > .show-your-work/config.json
cp examples/todo-app/story.json "$work/story.json"
node examples/todo-app/serve.js &
trap 'kill %1' EXIT
sleep 2
node scripts/record.js examples/todo-app/before.json "$work/before.mp4" --url http://localhost:4173
node scripts/record.js examples/todo-app/after.json "$work/after.mp4" --url http://localhost:4173
node scripts/intro.js --try --name "show your work" --tagline "Demos made from the real thing" --style assemble
node scripts/intro.js --keep assemble --in pr
node scripts/render.js "$work/story.json"
