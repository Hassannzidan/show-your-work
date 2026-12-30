#!/usr/bin/env node
/**
 * What one person (or everyone) finished in a period, short enough to choose from without opening each pull request.
 *   node period.js --for team|customers [--since 7d|2026-01-31] [--until 2026-02-07] [--author @me|name|all] [--production branch]
 * For the team: what was merged. For customers: what reached the production branch in the period, whenever it was merged.
 */
const fs = require('fs')
const path = require('path')
const env = require('./lib/env')

const DAY = 86400000, SHOWN = 14
const options = env.flags(process.argv.slice(2))
const audience = options.for
if (!['team', 'customers'].includes(audience)) env.fail('usage: node period.js --for team|customers [--since 7d|YYYY-MM-DD] [--until YYYY-MM-DD] [--author @me|name|all]')
const iso = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
function day(value, fallback) {
  if (value === undefined) return fallback
  const back = String(value).match(/^(\d+)d$/), date = back ? new Date(Date.now() - back[1] * DAY) : new Date(`${value}T00:00:00`)
  return isNaN(date) ? env.fail(`"${value}" is not a date: use YYYY-MM-DD, or 7d for the last 7 days`) : date
}
const since = day(iso(day(options.since, new Date(Date.now() - 7 * DAY))))
const until = new Date(day(options.until, day(iso(new Date()))).getTime() + DAY - 1000) // the last day counts whole
if (since > until) env.fail('--since is after --until')
const author = options.author ?? '@me'

const clean = (text = '') => text.replace(/<!--[\s\S]*?-->/g, '').replace(/!\[[^\]]*\]\([^)]*\)|<(img|video)[^>]*>/g, '')
/** The first sentences of the summary, without headings and list marks. */
function gist(body, max = 240) {
  const text = clean(body), summary = text.match(/^#+\s*(?:summary|what|description)[^\n]*\n([\s\S]*?)(?=\n#|$(?![\s\S]))/im)?.[1] ?? text
  const flat = summary.replace(/^(#+|\s*[-*]?\s*(closes|fixes|resolves|part of|depends on|none\b)|\|).*$/gim, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/^\s*[-*]\s+/gm, '').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max).replace(/\s\S*$/, '')}...` : flat
}
const typeOf = (title) => title.match(/^(\w+)(\([^)]*\))?!?:/)?.[1].toLowerCase() ?? 'other'
const INSIDE = ['chore', 'ci', 'build', 'test', 'tests', 'docs', 'style', 'refactor']

const notes = []
function collect(root, name, several) {
  const at = { cwd: root }, git = (...args) => env.attempt('git', args, at), gh = (...args) => JSON.parse(env.attempt('gh', args, { ...at, timeout: 40000 }) ?? 'null')
  const production = options.production ?? env.config(root).production?.branch
  let shipped = null
  if (audience === 'customers') {
    if (!production) { notes.push(`NO PRODUCTION: ${name} has no production branch in its settings`); return { done: [], open: [] } }
    if (env.attempt('git', ['fetch', '-q', 'origin', production], { ...at, timeout: 30000 }) === null) notes.push(`could not fetch ${name}: releases after ${git('log', '-1', '--format=%cs', `origin/${production}`)} may be missing`)
    const tip = (when) => git('rev-list', '-1', '--first-parent', `--before=${when.toISOString()}`, `origin/${production}`)
    const from = tip(since), to = tip(until)
    const range = !to ? null : from ? `${from}..${to}` : to
    shipped = { range, commits: new Set(range ? git('rev-list', range).split('\n') : []), text: range && from !== to ? git('log', '--format=%B', range) : '' }
  }
  const query = ['pr', 'list', '--limit', '200', ...(author === 'all' ? [] : ['--author', author])]
  // A release can carry work merged long before it, so look further back for customers.
  const merged = gh(...query, '--state', 'merged', '--search', `merged:>=${iso(shipped ? new Date(since - 120 * DAY) : since)}`, '--json', 'number,title,body,mergedAt,mergeCommit,headRefName,baseRefName,additions,deletions')
  if (!merged) { // no GitHub: commits instead
    notes.push(`${name}: read from local git, GitHub did not answer`)
    const who = author === '@me' ? git('config', 'user.email') : author, branch = ['origin/HEAD', 'origin/main', 'origin/master', 'HEAD'].find((b) => git('rev-parse', '--verify', '-q', b))
    const log = shipped && !shipped.range ? '' : git('log', '--no-merges', ...(author === 'all' ? [] : [`--author=${who}`]), ...(shipped ? [shipped.range] : [`--since=${since.toISOString()}`, `--until=${until.toISOString()}`, branch]), '--format=%h%x1f%s%x1f%b%x1f%cs%x1e')
    return { done: (log ?? '').split('\x1e').map((c) => c.trim().split('\x1f')).filter((c) => c[1]).map(([id, title, body, date]) => ({ id: several ? `${name}#${id}` : id, title, body, date, size: 0 })), open: [] }
  }
  const lanes = new Set(merged.map((p) => p.baseRefName)) // a pull request from one long-lived branch to another is a release, not work
  const work = merged.filter((p) => !lanes.has(p.headRefName) && (shipped ? shipped.commits.has(p.mergeCommit?.oid) || new RegExp(`#${p.number}\\b`).test(shipped.text) : new Date(p.mergedAt) <= until))
  if (shipped && merged.length === 200) notes.push(`${name}: only the latest 200 pull requests were checked; narrow the period or the author`)
  const open = shipped ? [] : gh(...query, '--state', 'open', '--search', `created:>=${iso(since)}`, '--json', 'number,title') ?? []
  const label = (n) => (several ? `${name}#${n}` : String(n))
  return { done: work.map((p) => ({ id: label(p.number), number: p.number, root, title: p.title, body: p.body, date: p.mergedAt.slice(0, 10), size: p.additions + p.deletions })), open: open.map((p) => `${label(p.number)} ${p.title}`) }
}

const main = env.projectRoot()
const roots = [main, ...(env.config().repos ?? []).map((r) => path.resolve(main, r))]
for (const root of roots) if (!env.attempt('git', ['rev-parse', 'HEAD'], { cwd: root })) env.fail(`${root} is not a git repository with commits`)
const found = roots.map((root) => collect(root, path.basename(root), roots.length > 1))
let done = found.flatMap((f) => f.done)
const undone = done.map((p) => p.title.match(/^revert:?\s+"?(.+?)"?$/i)?.[1]).filter(Boolean)
if (undone.length) { notes.push(`left out as reverted: ${undone.join('; ')}`); done = done.filter((p) => !/^revert\b/i.test(p.title) && !undone.includes(p.title)) }

const dir = path.join(env.home(), 'news', `${iso(since)}-to-${iso(until)}-${audience}`)
fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(path.join(dir, 'period.json'), JSON.stringify({ for: audience, since: iso(since), until: iso(until), work: done.map((p) => p.id) }))

/** What a demo of this pull request already gives: its two sentences and its clips. */
function demo(p) {
  const from = p.number && path.join(env.home(p.root), 'prs', String(p.number))
  if (!from || !fs.existsSync(path.join(from, 'story.json'))) return null
  try {
    const story = JSON.parse(fs.readFileSync(path.join(from, 'story.json'), 'utf8'))
    const old = new Set(story.scenes.filter((s) => s.tag === 'before' || s.beat === 'problem').map((s) => s.src))
    const clips = [...new Set(story.scenes.map((s) => s.src))].filter((src) => src && !old.has(src) && fs.existsSync(path.join(from, src)))
    return { text: `${story.summary.change} ${story.summary.benefit}`, clips: clips.map((src) => { const meta = JSON.parse(fs.readFileSync(path.join(from, src.replace(/\.mp4$/, '.json')), 'utf8')); return `  clip ${path.relative(dir, path.join(from, src)).replace(/\\/g, '/')} (${meta.seconds}s): ${meta.beats.filter((b) => b.say).map((b) => `${b.at.toFixed(1)} ${b.say}`).join(' | ')}` }) }
  } catch { return null }
}
const rank = (p) => ({ feat: 0, perf: 1, fix: 1 })[typeOf(p.title)] ?? 2
const seen = done.filter((p) => !INSIDE.includes(typeOf(p.title))).map((p) => ({ ...p, demo: demo(p) })).sort((a, b) => rank(a) - rank(b) || !!b.demo - !!a.demo || b.size - a.size)
const inside = done.filter((p) => INSIDE.includes(typeOf(p.title)))
const out = [`${audience === 'team' ? 'MERGED' : 'REACHED PRODUCTION'} ${iso(since)} to ${iso(until)}, ${author === 'all' ? 'everyone' : author}: ${done.length}`]
for (const p of seen.slice(0, SHOWN)) {
  // Work behind a switch is merged, and still not there for the customer.
  const flag = `${p.title} ${p.body}`.match(/(?:behind|feature[- ]?flag|gated by|flag)\s+(?:the\s+)?[`"']?([a-z][\w.-]*[_.-][\w.-]+)/i)?.[1]
  out.push('', `${p.id} ${p.title}${flag ? `  [BEHIND ${flag}]` : ''}`, `  ${p.demo?.text ?? (gist(p.body) || '(no description)')}`, ...(p.demo?.clips ?? []))
}
if (seen.length > SHOWN) out.push('', 'ALSO', ...seen.slice(SHOWN).map((p) => `${p.id} ${p.title}`))
if (inside.length) out.push('', `inside work, no user sees it: ${inside.length} (${inside.slice(0, 6).map((p) => p.id).join(', ')}${inside.length > 6 ? ', ...' : ''})`)
const open = found.flatMap((f) => f.open)
if (open.length) out.push('', 'STILL OPEN', ...open.slice(0, 10), ...(open.length > 10 ? [`and ${open.length - 10} more`] : []))
if (notes.length) out.push('', ...notes)
out.push('', `work folder: ${dir.replace(/\\/g, '/')}${fs.existsSync(path.join(dir, 'demo.mp4')) ? ' (already has a video)' : ''}`)
if (!fs.existsSync(path.join(env.home(), 'config.json'))) out.push('NO SETUP: this project has no .show-your-work/config.json')
console.log(out.join('\n'))
