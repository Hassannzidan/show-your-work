/** Paths, settings and tools shared by every script. */
const { execFileSync, spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

// Exact versions: a looser install would change the video engine under a finished story.
const PACKAGES = require('../../package.json').dependencies

const fail = (message) => { console.error(message); process.exit(1) }
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...options }).trim()
const attempt = (cmd, args, options) => { try { return run(cmd, args, options) } catch { return null } }

/** The main checkout, so every worktree of a project shares one setup. */
function projectRoot(cwd = process.cwd()) {
  const common = attempt('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd })
  return common && path.basename(common) === '.git' ? path.dirname(common) : cwd
}

function home(cwd) {
  const dir = path.join(projectRoot(cwd), '.show-your-work')
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, '.gitignore'), '*\n') // the folder ignores itself: captures and logins stay out of commits
  }
  return dir
}

function config(cwd) {
  const file = path.join(projectRoot(cwd), '.show-your-work', 'config.json')
  if (!fs.existsSync(file)) return {}
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { return fail(`${file} is not valid JSON: ${e.message}`) }
}

/** Replaces {env:NAME} from the environment, then from .show-your-work/.env, so no secret sits in a steps file. */
function secrets(cwd) {
  const file = path.join(projectRoot(cwd), '.show-your-work', '.env')
  const saved = {}
  if (fs.existsSync(file)) for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i)
    if (m) saved[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2')
  }
  return (text) => text.replace(/\{env:(\w+)\}/g, (_, name) => process.env[name] ?? saved[name] ?? fail(`{env:${name}} has no value: add ${name}=... to ${file}`))
}

/** One place for hooks, skills and terminals alike: CLAUDE_PLUGIN_DATA is not set for commands Claude runs. */
const dataDir = () => path.join(os.homedir(), '.cache', 'show-your-work')
const modules = () => path.join(dataDir(), 'node_modules')
/** Packages that are absent, or not the version this plugin was tested with. */
const stale = () => Object.keys(PACKAGES).filter((name) => { try { return JSON.parse(fs.readFileSync(path.join(modules(), name, 'package.json'), 'utf8')).version !== PACKAGES[name] } catch { return true } })

function tool(name, cwd) {
  const candidates = [process.env[`${name.toUpperCase()}_PATH`], config(cwd).tools?.[name], name]
  return candidates.find((c) => c && spawnSync(c, ['-version'], { stdio: 'ignore' }).status === 0) ?? null
}

/** A bare name becomes a full path: HyperFrames accepts only full paths. */
function fullPath(cmd) {
  if (!cmd || path.isAbsolute(cmd)) return cmd
  const found = attempt(process.platform === 'win32' ? 'where' : 'which', [cmd])
  return found ? found.split(/\r?\n/)[0] : cmd
}

function chrome(cwd) {
  const local = process.env.LOCALAPPDATA ?? ''
  const candidates = [process.env.CHROME_PATH, config(cwd).tools?.chrome,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', `${local}/Google/Chrome/Application/chrome.exe`,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  return candidates.find((c) => c && fs.existsSync(c)) ?? null
}

/** Where one piece of work keeps its story, clips and video. */
const workDir = (id, cwd) => path.join(home(cwd), 'prs', String(id).replace(/[^\w.-]+/g, '-'))

function flags(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { out._.push(argv[i]); continue }
    const next = argv[i + 1]
    out[argv[i].slice(2)] = next !== undefined && !next.startsWith('--') ? argv[++i] : true
  }
  return out
}

module.exports = { PACKAGES, fail, run, attempt, projectRoot, home, config, secrets, dataDir, modules, stale, workDir, tool, fullPath, chrome, flags }
