#!/usr/bin/env node
/**
 * The short version of a pull request (or of the current branch, without GitHub): enough to plan a demo without reading the diff.
 *   node facts.js [pr-number]
 */
const fs = require('fs')
const path = require('path')
const env = require('./lib/env')

const KINDS = [ // first match wins
  ['ci', /^\.github\/|^\.gitlab-ci|(^|\/)(Jenkinsfile|Dockerfile|docker-compose[^/]*|azure-pipelines[^/]*)$|^\.circleci\//i],
  ['tests', /(^|\/)(__tests__|tests?|e2e|cypress|playwright)\/|\.(test|spec|cy|stories)\.\w+$|_test\.\w+$/i],
  ['docs', /\.(md|mdx|txt|rst)$|^docs\//i],
  ['generated', /(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|\.lock|\.snap|\.min\.\w+|\.map)$/i],
  ['data', /(^|\/)(migrations?|prisma|seeds?)\/|\.sql$|\.prisma$/i],
  ['ui', /\.(tsx|jsx|vue|svelte|astro|css|scss|sass|less|html|dart|xaml|storyboard)$/i],
  ['code', /\.\w+$/],
]
const kindOf = (file) => KINDS.find(([, rule]) => rule.test(file))?.[0] ?? 'other'
const clean = (text = '') => text.replace(/<!--[\s\S]*?-->/g, '').replace(/!\[[^\]]*\]\([^)]*\)|<(img|video)[^>]*>/g, '').replace(/\n{3,}/g, '\n\n').trim()
const cut = (text, max) => (text.length > max ? `${text.slice(0, max)}... (${text.length - max} more characters)` : text)
const git = (...args) => env.attempt('git', args)

const number = process.argv[2]
const fields = 'number,title,body,url,state,isDraft,baseRefName,headRefName,headRefOid,files,commits,closingIssuesReferences'
const pr = JSON.parse(env.attempt('gh', ['pr', 'view', ...(number ? [number] : []), '--json', fields]) ?? 'null')
if (!git('rev-parse', 'HEAD')) env.fail('not a git repository with commits')
if (number && !pr) env.fail(`could not read pull request ${number}: check the number and "gh auth status"`)

const out = []
let files, id, sha, base
if (pr) {
  ;({ files, headRefOid: sha } = pr); id = pr.number; base = `origin/${pr.baseRefName}`
  out.push(`PR ${pr.number}: ${pr.title}`, `${pr.url} (${pr.isDraft ? 'draft' : pr.state.toLowerCase()}), ${pr.headRefName} into ${pr.baseRefName}`)
  for (const issue of pr.closingIssuesReferences ?? []) out.push(`closes: ${issue.title ?? issue.url}`)
  out.push('', 'DESCRIPTION', cut(clean(pr.body), 2500) || '(empty)', '', 'COMMITS', ...pr.commits.slice(-15).map((c) => `- ${c.messageHeadline}`))
} else {
  const branch = git('branch', '--show-current') || 'detached'
  base = [git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD'), 'origin/main', 'origin/master', 'main', 'master'].find((b) => b && git('rev-parse', '--verify', '-q', b))
  if (!base) env.fail('no pull request, and no main or master branch to compare with')
  id = branch; sha = git('rev-parse', 'HEAD')
  files = (git('diff', '--numstat', `${base}...HEAD`) || '').split('\n').filter(Boolean).map((l) => { const [a, d, p] = l.split('\t'); return { path: p, additions: +a || 0, deletions: +d || 0 } })
  out.push(`branch ${branch} compared with ${base} (no pull request found)`, '', 'COMMITS', git('log', '--format=- %s', '-15', `${base}..HEAD`) || '(none)')
}

const groups = {}
for (const f of files) (groups[kindOf(f.path)] ??= []).push(f)
out.push('', 'FILES')
for (const [kind, list] of Object.entries(groups)) out.push(`${kind} (${list.length})`, ...list.sort((a, b) => b.additions + b.deletions - a.additions - a.deletions).slice(0, 12).map((f) => `  ${f.path} +${f.additions} -${f.deletions}`), ...(list.length > 12 ? [`  and ${list.length - 12} more`] : []))

if (pr && groups.ci) {
  const runs = JSON.parse(env.attempt('gh', ['run', 'list', '--branch', pr.headRefName, '--limit', '20', '--json', 'databaseId,workflowName,conclusion,createdAt']) ?? '[]')
  out.push('', 'RUNS ON THIS BRANCH (gh run view <id> lists the jobs)', ...runs.slice(0, 8).map((r) => `- ${r.databaseId} ${r.workflowName}: ${r.conclusion || 'running'}`))
}

const lines = (kinds) => kinds.flatMap((k) => groups[k] ?? []).reduce((n, f) => n + f.additions + f.deletions, 0)
const screen = lines(['ui']), behind = lines(['code', 'data', 'ci'])
const form = screen + behind < 10 ? 'none: too small to need a demo' : screen && behind > screen * 3 ? 'mostly code behind the screen: capture what a user can see, draw what they cannot' : screen ? 'capture' : 'diagram'
const dir = env.workDir(id), published = path.join(dir, 'demo.json')
fs.mkdirSync(dir, { recursive: true })
const done = fs.existsSync(published) && JSON.parse(fs.readFileSync(published, 'utf8'))
if (pr && !done && /user-attachments\/assets|\.(mp4|webm|mov)\b/.test(pr.body)) out.push('', 'The description already has media that this plugin did not make.')
out.push('', `suggested form: ${form}`, `compare with: ${git('merge-base', base, sha) ?? `fetch first, then git merge-base ${base} ${sha}`}`, `diff: ${pr ? `gh pr diff ${pr.number}` : `git diff ${base}...HEAD`} (head ${sha.slice(0, 12)})`, `work folder: ${dir.replace(/\\/g, '/')}`)
if (done) out.push(done.sha === sha ? `ALREADY DEMOED at this commit: ${dir.replace(/\\/g, '/')}/demo.mp4` : `demoed before at ${done.sha.slice(0, 9)}; reuse its story.json and clips where they still hold`)
if (!fs.existsSync(path.join(env.home(), 'config.json'))) out.push('NO SETUP: this project has no .show-your-work/config.json')
console.log(out.join('\n'))
