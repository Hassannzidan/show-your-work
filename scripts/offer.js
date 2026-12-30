/**
 * Hook: after a pull request opens, reminds Claude to offer a demo. Once per pull request, never for a tiny one.
 * Any surprise ends in silence: a reminder must not get in the way of the work.
 */
const fs = require('fs')
const path = require('path')
const env = require('./lib/env')

try {
  const event = JSON.parse(fs.readFileSync(0, 'utf8'))
  if (!/\bgh\s+pr\s+create\b/.test(event.tool_input?.command ?? '')) process.exit(0)
  const url = JSON.stringify(event.tool_response ?? '').match(/https:\/\/[^\s"\\]+\/pull\/(\d+)/)
  if (!url || env.config(event.cwd).offer === false) process.exit(0)

  const file = path.join(env.dataDir(), 'offered.json')
  const offered = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
  if (offered.includes(url[0])) process.exit(0)
  const size = JSON.parse(env.attempt('gh', ['pr', 'view', url[0], '--json', 'additions,deletions'], { cwd: event.cwd, timeout: 8000 }) ?? '{"additions":99,"deletions":0}')
  if (size.additions + size.deletions < 10) process.exit(0)
  fs.mkdirSync(env.dataDir(), { recursive: true })
  fs.writeFileSync(file, JSON.stringify([...offered, url[0]].slice(-500)))

  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `Pull request ${url[1]} is open. If its change can be shown (a screen, a flow, a speed-up, a fixed failure), end your reply by offering a short demo video for it in one sentence, in the user's language. On a yes, use the show-your-work:pr-demo skill.` } }))
} catch {}
