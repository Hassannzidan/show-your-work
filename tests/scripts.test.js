// node --test
const test = require('node:test')
const assert = require('node:assert')
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const script = (name) => path.join(__dirname, '../scripts', name)
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'syw-test-'))
const node = (args, options) => spawnSync(process.execPath, args, { encoding: 'utf8', ...options })
const summary = { change: 'c', benefit: 'b' }
const check = (story) => { const file = path.join(temp(), 'story.json'); fs.writeFileSync(file, JSON.stringify(story)); return node([script('render.js'), file, '--check']) }

test('every example in diagrams.md is a valid scene', () => {
  const text = fs.readFileSync(path.join(__dirname, '../skills/pr-demo/references/diagrams.md'), 'utf8')
  const examples = [...text.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1])).map(({ tag, beat, ...scene }) => scene) // alone, an example is not a whole story
  assert.equal(examples.length, 7)
  const r = check({ summary, scenes: examples })
  assert.equal(r.status, 0, r.stderr)
})

test('a drawing without evidence is refused', () => {
  const r = check({ summary, scenes: [{ type: 'bars', heading: 'Faster', unit: 'ms', items: [{ label: 'a', before: 2, after: 1 }] }] })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /"evidence" is required/)
})

test('all problems are listed at once', () => {
  const r = check({ scenes: [{ type: 'flow', heading: 'x'.repeat(80), evidence: 'e', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], steps: [{ from: 'a', to: 'z', say: 's' }] }] })
  for (const part of [/summary\.change/, /limit 55/, /nodes are a, b/]) assert.match(r.stderr, part)
})

test('steps that prove nothing are refused', () => {
  const file = path.join(temp(), 'steps.json')
  fs.writeFileSync(file, JSON.stringify({ steps: [{ goto: '/' }] }))
  assert.match(node([script('record.js'), file, 'x.mp4', '--url', 'http://localhost']).stderr, /needs a "check"/)
})

test('the hook offers once per pull request and stays quiet otherwise', () => {
  const home = temp(), env = { ...process.env, HOME: home, USERPROFILE: home, PATH: '' }
  const hook = (event) => node([script('offer.js')], { input: JSON.stringify({ cwd: home, ...event }), env }).stdout
  const created = { tool_input: { command: 'gh pr create --fill' }, tool_response: { stdout: 'https://github.com/o/r/pull/7\n' } }
  assert.match(hook(created), /additionalContext/)
  assert.equal(hook(created), '')
  assert.equal(hook({ ...created, tool_input: { command: 'gh pr view' } }), '')
  assert.equal(hook({ ...created, tool_response: 'error: no commits' }), '')
})

test('facts work from local git when there is no pull request', () => {
  const dir = temp(), git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir })
  git('init', '-b', 'main'); fs.writeFileSync(path.join(dir, 'a.js'), '1\n'); git('add', '.'); git('commit', '-m', 'one')
  git('checkout', '-b', 'fix/thing'); fs.writeFileSync(path.join(dir, 'a.js'), Array(20).fill('x').join('\n')); git('commit', '-am', 'fix: the thing')
  const r = node([script('facts.js')], { cwd: dir })
  assert.equal(r.status, 0, r.stderr)
  for (const part of [/fix: the thing/, /suggested form: diagram/, /NO SETUP/]) assert.match(r.stdout, part)
  assert.equal(git('status', '--short').stdout.toString(), '', 'the work folder must stay out of git')
})

test('reference files do not use path variables, which only SKILL.md gets filled in', () => {
  const dir = path.join(__dirname, '../skills/pr-demo/references')
  for (const file of fs.readdirSync(dir)) assert.doesNotMatch(fs.readFileSync(path.join(dir, file), 'utf8'), /\$\{CLAUDE_/, file)
})

test('a fix is told in four beats, in order', () => {
  const scene = (beat) => ({ type: 'contrast', beat, heading: 'h', evidence: 'e', verdict: 'v', sides: [{ label: 'a', value: '1' }, { label: 'b', value: '2' }] })
  const story = (...beats) => check({ summary, scenes: beats.map(scene) })
  assert.equal(story('problem', 'problem', 'cause', 'fix', 'result').status, 0)
  assert.match(story('problem', 'fix', 'result').stderr, /a fix is told as problem, cause, fix, result/)
})

test("a what's-new story shows only work from its period, in words its reader knows", () => {
  const dir = temp(), file = path.join(dir, 'story.json')
  const run = (audience, scene) => { fs.writeFileSync(file, JSON.stringify({ for: audience, scenes: [{ type: 'points', heading: 'New', items: ['Undo a delete'], ...scene }] })); return node([script('render.js'), file, '--check']) }
  assert.match(run('team', { prs: ['7'] }).stderr, /needs the period\.json/)
  fs.writeFileSync(path.join(dir, 'period.json'), JSON.stringify({ for: 'customers', work: ['7'] }))
  assert.equal(run('customers', { prs: ['7'] }).status, 0)
  assert.match(run('customers', {}).stderr, /"prs" is required/)
  assert.match(run('customers', { prs: ['8'] }).stderr, /8 is not in this period/)
  assert.match(run('customers', { prs: ['7'], items: ['New backend for search'] }).stderr, /means nothing to a customer/)
})

test('period.js lists for customers only what reached production', () => {
  const dir = temp(), git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' })
  const commit = (name) => { fs.writeFileSync(path.join(dir, name), name); git('add', '.'); git('commit', '-m', `feat: ${name}`) }
  git('init', '-b', 'main'); git('config', 'user.email', 't@t'); commit('released'); git('update-ref', 'refs/remotes/origin/main', 'HEAD'); commit('waiting')
  const run = (...a) => node([script('period.js'), ...a], { cwd: dir }).stdout
  const customers = run('--for', 'customers', '--production', 'main')
  assert.match(customers, /feat: released/); assert.doesNotMatch(customers, /feat: waiting/)
  assert.match(run('--for', 'customers'), /NO PRODUCTION/)
  git('update-ref', '-d', 'refs/remotes/origin/main')
  assert.match(run('--for', 'team'), /feat: waiting/)
})

test('the plugin files are valid JSON, and every linked file exists', () => {
  const root = path.join(__dirname, '..')
  for (const file of ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', 'hooks/hooks.json']) JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  for (const file of fs.readdirSync(path.join(root, 'skills'), { recursive: true }).filter((f) => f.endsWith('.md'))) {
    const at = path.join(root, 'skills', file)
    for (const [, link] of fs.readFileSync(at, 'utf8').matchAll(/\]\((?!http)([^)#]+\.md)\)/g)) assert.ok(fs.existsSync(path.resolve(path.dirname(at), link)), `${file} links to ${link}`)
  }
})

test('the intro opens only the videos the user chose it for, and a story can leave it out', () => {
  const dir = temp(), home = path.join(dir, '.show-your-work'), news = path.join(home, 'news')
  fs.mkdirSync(news, { recursive: true }); fs.mkdirSync(path.join(home, 'intro'))
  const settings = (intro) => fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ intro }))
  fs.writeFileSync(path.join(news, 'period.json'), JSON.stringify({ for: 'team', work: ['7'] }))
  const run = (extra) => { fs.writeFileSync(path.join(news, 'story.json'), JSON.stringify({ summary, scenes: [{ type: 'points', prs: ['7'], heading: 'New', items: ['Undo'] }], ...extra })); return node([script('render.js'), path.join(news, 'story.json'), '--check'], { cwd: dir }) }
  settings(undefined)
  assert.match(run({ for: 'team' }).stdout, /NO INTRO/)
  assert.match(run({ for: 'team', intro: true }).stderr, /has none yet/)
  settings(false)
  assert.doesNotMatch(run({ for: 'team' }).stdout, /intro/i)
  settings({ style: 'drop', on: 'light', tagline: 'Work, shown', in: ['team'] })
  assert.match(run({ for: 'team' }).stderr, /incomplete/)
  fs.writeFileSync(path.join(home, 'intro', 'logo.json'), JSON.stringify({ width: 200, height: 100, colours: ['#112233'], pieces: [{ x: 0, y: 0, w: 90, h: 100, src: '' }, { x: 110, y: 0, w: 90, h: 100, src: '' }] }))
  assert.match(run({ for: 'team' }).stdout, /0\.0s  intro    drop: Work, shown/)
  assert.doesNotMatch(run({ for: 'team', intro: false }).stdout, /intro/i)
  assert.doesNotMatch(run({}).stdout, /intro/i)
  assert.match(run({ intro: true }).stdout, /intro    drop/)
})

test('nothing is saved as the intro before it was tried and its videos were named', () => {
  const dir = temp(), home = path.join(dir, '.show-your-work'), file = path.join(home, 'config.json')
  const run = (...a) => node([script('intro.js'), ...a], { cwd: dir })
  assert.match(run('--brand').stderr, /NO SETUP/)
  fs.writeFileSync(file, '{"url":"http://localhost:1"}')
  assert.match(run('--keep', 'drop', '--in', 'team').stderr, /was not tried/)
  fs.mkdirSync(path.join(home, 'intro/drop'), { recursive: true })
  fs.writeFileSync(path.join(home, 'intro/drop/story.json'), JSON.stringify({ intro: { style: 'drop', on: 'dark' } }))
  assert.match(run('--keep', 'drop').stderr, /--in takes/)
  assert.equal(run('--keep', 'drop', '--in', 'team').status, 0)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { url: 'http://localhost:1', intro: { style: 'drop', on: 'dark', in: ['team'] } })
  assert.equal(run('--decline').status, 0)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).intro, false)
})
