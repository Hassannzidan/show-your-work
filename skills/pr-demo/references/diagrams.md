# Drawing what no screen shows

Pick the scene by the question it answers. Every one needs `heading`, and `evidence`, which is printed under the drawing.

| Question | Scene |
|---|---|
| Where does it go, and where did it stop? Requests, webhooks, queues, functions, CI jobs, state changes, services | `flow` |
| Why did it go wrong? Two values that should agree, or a setting that was off | `contrast` |
| What does a call, command or event give back, before and after? | `replay` |
| How much faster, smaller or cheaper? | `bars` |
| Who did what at the same moment? Races, locks, retries, timeouts | `lanes` |
| Who may do what? Roles, plans, feature flags, supported cases | `matrix` |
| What does the data look like now? Tables, documents, event payloads | `schema` |

Work that fits none of these usually becomes a `flow` of the parts involved, or a `points` list of results.

## Evidence

- Steps: from the code path, a test, a log, or `gh run view <id>` for CI.
- Name what you actually have: "from the code" when you read it, the test when it ran, "PR test notes" when the author reports it. A failure you reasoned out but nobody observed is worded with "would".
- Numbers: measured, with the command that measured them. Run the benchmark or query on both versions if none exists. With no measurement, describe the change in a `flow` without numbers.
- Names in the drawing are what the reader calls the parts ("Payment provider"), and internal hosts, keys and customer names stay out.

A flow follows **one named example**: put it in `carry` ("order 512") so the viewer watches that order arrive or get stuck. In a fix, `problem` and `result` keep the same nodes in the same places, so the one difference stands out.

## Fields

Longest text that fits, in characters: `heading` 55, `caption` and `say` 75, node `label` 16, `note` 24 and `carry` 18, `replay` line 44. `--check` reports anything longer.

`flow`: up to 9 nodes and 10 steps. `col` 0-4 and `row` 0-2 place a node; without them nodes line up left to right. `result` is `ok`, `fail` or `skipped`. `carry` names what travels. `together` runs a step beside the one before it. A step whose `from` and `to` are the same node is work done inside it.

```json
{
  "type": "flow", "beat": "problem", "heading": "A slow webhook was handled twice",
  "evidence": "tests/webhook.test.ts, run on the old commit",
  "nodes": [
    { "id": "pay", "label": "Payment provider" },
    { "id": "api", "label": "Webhook API", "note": "waits for the work" },
    { "id": "db", "label": "Database" }
  ],
  "steps": [
    { "from": "pay", "to": "api", "carry": "payment 512", "say": "The provider reports payment 512" },
    { "from": "api", "to": "db", "carry": "payment 512", "say": "We save it, slowly", "result": "ok" },
    { "from": "pay", "to": "api", "carry": "payment 512", "say": "No answer in time, so the provider reports it again" },
    { "from": "api", "to": "db", "carry": "payment 512", "say": "Payment 512 is saved a second time", "result": "fail" }
  ]
}
```

`contrast`: two `sides`, each a `label`, a short `value` (12), a `note` (48) and a `tone`, then the `verdict` to remember.

```json
{ "type": "contrast", "beat": "cause", "heading": "We gave up before the bank answered", "evidence": "gateway.log, request 8f2c",
  "sides": [{ "label": "The bank needs", "value": "12 s", "note": "at busy hours" },
            { "label": "We waited", "value": "10 s", "note": "then marked it failed", "tone": "bad" }],
  "verdict": "The payment went through after we stopped waiting" }
```

`replay`: run the same `call` on the old and the new commit and paste what really came back, up to 9 lines a side. `mark` highlights the lines that matter. Replace secrets and personal data.

```json
{ "type": "replay", "beat": "result", "heading": "The same order, asked for twice", "call": "GET /orders/512", "evidence": "curl on both commits, local database",
  "before": { "status": "200 OK", "lines": ["{", { "text": "  \"total\": 0,", "mark": true }, "  \"items\": 3", "}"] },
  "after": { "status": "200 OK", "lines": ["{", { "text": "  \"total\": 450,", "mark": true }, "  \"items\": 3", "}"] },
  "caption": "The total now counts every item" }
```

`bars`: up to 4 items in one unit.

```json
{ "type": "bars", "heading": "The list loads faster", "unit": "ms", "evidence": "k6, 50 users, both commits",
  "items": [{ "label": "First page", "before": 1840, "after": 210 }], "caption": "One query instead of one per row" }
```

`lanes`: `at` and `to` are relative times. `tone` is `good` or `bad`.

```json
{ "type": "lanes", "beat": "problem", "heading": "Two people, one appointment", "evidence": "booking.race.test.ts",
  "lanes": [{ "id": "a", "label": "Reception" }, { "id": "b", "label": "Website" }],
  "events": [
    { "lane": "a", "at": 0, "to": 3, "label": "Reads slot: free", "say": "Reception sees a free slot" },
    { "lane": "b", "at": 1, "to": 4, "label": "Books it too", "say": "The website books the same slot", "tone": "bad" }
  ] }
```

`matrix`: a cell is `yes` (green tick), `no` (red cross) or short text; for a deliberate gap write "not sent" or "-"; a changed one is `{ "was": "yes", "now": "no" }`.

```json
{ "type": "matrix", "heading": "Who can export", "evidence": "permissions.ts", "columns": ["View", "Export"],
  "rows": [{ "label": "Reception", "cells": ["yes", { "was": "yes", "now": "no" }] }], "caption": "Export now follows the role" }
```

`schema`: up to 4 tables. `change` on a column is `added`, `removed` or `changed`; on a link, `added`.

```json
{ "type": "schema", "heading": "Tags get their own table", "evidence": "migrations/012_tags.sql",
  "tables": [{ "name": "contacts", "columns": [{ "name": "id", "type": "uuid" }, { "name": "tags", "type": "text", "change": "removed" }] },
             { "name": "tags", "columns": [{ "name": "name", "type": "text", "change": "added" }] }],
  "links": [{ "from": "contacts", "to": "tags", "change": "added" }] }
```

`points`: `heading` and up to 5 short `items`; needs no evidence. `title`: `heading` and `caption`.
