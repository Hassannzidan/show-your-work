# Capturing the real app

## Run it

Start the app with `start` from `.show-your-work/config.json`, or reuse it if `url` already answers. Look at the screen you plan to film before you settle on the scenes: it has to hold the data they need. Use made-up data only; the video outlives the PR.

**The before side** needs the old code running next to the new:

1. `git worktree add --detach <temp-folder> <the "compare with" commit>`
2. Install packages there. If the lockfile did not change, link the existing `node_modules` instead.
3. Start it on another port and record with `--url`.
4. Afterwards stop it and remove that worktree. If you linked `node_modules`, remove the link first, so its target stays.

**A backend change** keeps the same screen on both sides and swaps only the backend, so the picture can differ for one reason. Tie a step to the real event with `waitFor` instead of guessing seconds.

When the old version cannot run, or the feature is new, record only the after side and say so to the user.

## Look first

```bash
node "<scripts>/record.js" --look tasks <work-folder>/look.png
```

Signs in, opens the page (written without its first slash), saves a picture and lists the buttons, links and fields by the names `text=` accepts. Add `--url` for another port. When a recording stops, it saves the screen as `<clip>.failed.png`; open that before changing the steps.

## Steps file

Write one per clip, in the work folder:

```json
{
  "steps": [
    { "goto": "/tasks", "say": "A task list" },
    { "click": "text=Delete", "say": "Delete the wrong task", "zoom": true },
    { "click": "text=Undo", "say": "Press Undo and it comes back", "check": "document.querySelectorAll('li').length === 3" }
  ]
}
```

| Field | Meaning |
|---|---|
| `goto` `click` `hover` `type` `key` `scroll` `js` | The action, one per step. `key` takes `j`, `Enter`, `Control+k`. `type` takes the text, with `into` naming the field |
| `say` | Caption, up to 75 characters. It stays until the next one. A `key` is drawn beside it as a keycap, so say what it does and leave out its name |
| `check` | JavaScript that is true only if the screen shows what `say` claims. At least one per file; on the before side it proves the bug is visible |
| `waitFor` | After the action, waits for CSS, `text=...` or a JavaScript expression |
| `zoom` | `true` or a number such as `1.4`: moves in on the pointer until the next step. Use it once or twice per clip, on small targets. Before a click that opens something elsewhere, put it on a `hover` step instead |
| `hold` | Milliseconds to stay; the default allows time to read |

A target is CSS or `text=` plus the visible text or label. `before` at the top level lists steps to run off camera. `"login": false` skips the project's sign-in. `viewport` sets another size, such as 390 by 844 for a phone.

## Record

```bash
node "<scripts>/record.js" <work-folder>/after.steps.json <work-folder>/after.mp4 --url http://localhost:3000
```

A `FAIL` line means the clip does not show what it says: fix the steps, or the product if the bug is real, and record again. A `note` line means the words were found inside something bigger: use the exact text or CSS if the pointer lands wrong. Then open the picture it names, one frame per caption: a check reads the page's text, and only the picture shows where the pointer was. Keep a clip when it prints `all checks passed` and each frame shows its caption.

## Scenes that use clips

- `clip`: `src`, `beat` or `tag` (`before` or `after`), and optional `from`, `to` (seconds) and `speed`. Captions come from the steps. `facts` pins up to 2 labels on the picture for a condition the screen does not show: `[{ "label": "This computer's clock", "value": "10 min slow", "tone": "bad" }]`.
- To cut a wait out, use the clip twice in the same beat with different `from` and `to`. On the after side, start where it begins to differ.
- `compare`: `heading`, `before: {"src"}`, `after: {"src"}`, `caption`. Both play side by side; best for one visual difference, since each is half size.
