#!/usr/bin/env node
/** Reports what this machine is missing. --install adds the video packages to ~/.cache/show-your-work. */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const env = require('./lib/env')

const options = env.flags(process.argv.slice(2))
if (options.install) {
  fs.mkdirSync(env.dataDir(), { recursive: true })
  for (const file of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(__dirname, '..', file), path.join(env.dataDir(), file))
  const done = spawnSync('npm ci --no-fund --no-audit --ignore-scripts', { cwd: env.dataDir(), stdio: 'inherit', shell: true })
  if (done.status) env.fail('npm could not install the video packages; its message is above.')
}

const [major, minor] = process.versions.node.split('.').map(Number)
const gh = env.attempt('gh', ['auth', 'status']) !== null
const attach = gh && /--attach/.test(env.attempt('gh', ['pr', 'edit', '--help']) ?? '')
const report = [
  ['node', major > 22 || (major === 22 && minor >= 19), `v${process.versions.node}`, 'needs Node 22.19 or newer: https://nodejs.org'],
  ['ffmpeg', env.fullPath(env.tool('ffmpeg')), null, 'install it (winget install Gyan.FFmpeg / brew install ffmpeg / apt install ffmpeg), or set tools.ffmpeg in config.json to its full path'],
  ['ffprobe', env.fullPath(env.tool('ffprobe')), null, 'comes with ffmpeg; or set tools.ffprobe in config.json'],
  ['chrome', env.chrome(), null, 'install Google Chrome, or set tools.chrome in config.json'],
  ['video packages', !env.stale().length && env.modules(), null, `${env.stale().join(', ')}: run this script again with --install (about 130 MB, once per version)`],
  ['gh (optional)', gh, attach ? 'signed in, can upload media' : 'signed in, too old to upload media: update gh', 'without it, work comes from local git and videos stay on disk'],
]
let missing = 0
for (const [name, ok, detail, fix] of report) {
  if (!ok && !name.includes('optional')) missing++
  console.log(`${ok ? 'ok     ' : 'MISSING'} ${name}: ${ok ? detail ?? ok : fix}`)
}
process.exit(missing ? 1 : 0)
