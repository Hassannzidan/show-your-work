#!/usr/bin/env node
/**
 * Puts demo.mp4 at the top of the pull request's description. Running it again replaces the old demo and nothing else.
 *   node publish.js <work-folder> --pr 12 [--dry]
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const env = require('./lib/env')

const START = '<!-- show-your-work -->', END = '<!-- /show-your-work -->'
const options = env.flags(process.argv.slice(2))
const [dir] = options._
if (!dir || !options.pr) env.fail('usage: node publish.js <work-folder> --pr <number> [--dry]')
if (!fs.existsSync(path.join(dir, 'demo.mp4'))) env.fail(`${dir} has no demo.mp4: run render.js without --draft first`)
const story = JSON.parse(fs.readFileSync(path.join(dir, 'story.json'), 'utf8'))
const view = () => JSON.parse(env.attempt('gh', ['pr', 'view', options.pr, '--json', 'body,headRefOid,url,title']) ?? env.fail(`could not read pull request ${options.pr}`))

const pr = view(), a = pr.body.indexOf(START), b = pr.body.indexOf(END)
const rest = (a >= 0 && b > a ? pr.body.slice(0, a) + pr.body.slice(b + END.length) : pr.body).trim()
const block = `${START}\n${story.summary.benefit}\n\n![Demo](./demo.mp4)\n${END}`
const file = path.join(dir, 'body.md')
fs.writeFileSync(file, `${block}\n\n${rest}\n`)
if (options.dry) { console.log(fs.readFileSync(file, 'utf8')); process.exit(0) }

const sent = spawnSync('gh', ['pr', 'edit', options.pr, '--repo', new URL(pr.url).pathname.split('/').slice(1, 3).join('/'), '--body-file', 'body.md', '--attach', './demo.mp4'], { cwd: dir, encoding: 'utf8' })
if (sent.status) env.fail(`gh could not update the pull request:\n${sent.stderr}\nThe video is at ${path.resolve(dir, 'demo.mp4')}: drag it into the description by hand.`)
const now = view().body
if (!now.includes(START) || now.includes('./demo.mp4')) env.fail('the description changed but the video is not in it: open the pull request and check')
fs.writeFileSync(path.join(dir, 'demo.json'), JSON.stringify({ pr: Number(options.pr), url: pr.url, title: pr.title, sha: pr.headRefOid, summary: story.summary, at: new Date().toISOString() }, null, 1))
console.log(`published: ${pr.url}`)
