#!/usr/bin/env node
/**
 * Turns a story file into a video, and a contact sheet to look it over by.
 *   node render.js <story.json> --check          validate only, print the scene list
 *   node render.js <story.json> [--out demo.mp4] [--draft]
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const env = require('./lib/env')
const { scenes, LIMIT, fits } = require('./lib/scenes')
const opening = require('./lib/intro')

const FADE = 0.25
// Where the viewer is in the story, shown on screen. A story that uses one uses all four, in this order.
const BEATS = { problem: ['The problem', 'المشكلة'], cause: ['Why it happened', 'السبب'], fix: ['The fix', 'الحل'], result: ['Now', 'دلوقتي'] }
const LONGEST = 75 // seconds; reviewers stop watching, and GitHub's free upload limit is 10 MB
const options = env.flags(process.argv.slice(2))
const storyFile = options._[0]
if (!storyFile) env.fail('usage: node render.js <story.json> [--check] [--draft] [--out demo.mp4]')
const dir = path.dirname(path.resolve(storyFile))
let story
try { story = JSON.parse(fs.readFileSync(storyFile, 'utf8')) } catch (e) { env.fail(`${storyFile}: ${e.message}`) }

// ---- clips
const known = new Map()
function clip(ref) {
  const key = JSON.stringify([ref.src, ref.from, ref.to, ref.speed, ref.caption])
  if (known.has(key)) return known.get(key)
  const meta = JSON.parse(fs.readFileSync(path.join(dir, ref.src).replace(/\.mp4$/, '.json'), 'utf8'))
  const from = ref.from ?? 0, to = Math.min(ref.to ?? meta.seconds, meta.seconds), speed = ref.speed ?? 1
  const beats = meta.beats.filter((b, i) => b.at < to - 0.3 && (meta.beats[i + 1]?.at ?? to) > from).map((b) => ({ ...b, at: Math.max(0, b.at - from) / speed }))
  if (ref.caption) beats.forEach((b, i) => { b.say = i ? undefined : ref.caption; b.key = undefined }) // one line in place of the steps' own
  const made = { ...meta, from, to, speed, beats, seconds: (to - from) / speed }
  known.set(key, made)
  return made
}

// ---- validate
const problems = []
// A "what's new" story may only show work that period.js found, so nothing unreleased or unmerged slips in.
const period = story.for && fs.existsSync(path.join(dir, 'period.json')) && JSON.parse(fs.readFileSync(path.join(dir, 'period.json'), 'utf8'))
if (story.for && period?.for !== story.for) problems.push(`"for": "${story.for}" needs the period.json that period.js --for ${story.for} writes in ${dir}`)
const INTERNAL = /#\d+|\b(PRs?|pull requests?|commits?|back-?end|front-?end|endpoints?|refactor\w*|repo|merged?|staging)\b/i
if (!story.for) for (const key of ['change', 'benefit']) if (!story.summary?.[key]) problems.push(`summary.${key} is required: one sentence, ${key === 'change' ? 'what is different, for the team' : 'what a user gains, in their words'}`)
if (!Array.isArray(story.scenes) || !story.scenes.length) env.fail(`${storyFile}: "scenes" must be a non-empty list`)
story.scenes.forEach((s, i) => {
  const type = scenes[s.type], errors = []
  if (!type) { problems.push(`scenes[${i}]: unknown type "${s.type}"; use ${Object.keys(scenes).join(', ')}`); return }
  const allowed = ['type', 'beat', 'tag', 'seconds', 'evidence', ...type.fields], unknown = Object.keys(s).filter((k) => !allowed.includes(k))
  if (unknown.length) errors.push(`unknown field ${unknown.join(', ')}; allowed: ${allowed.join(', ')}`)
  fits(errors, 'heading', s.heading, LIMIT.heading); fits(errors, 'caption', s.caption, LIMIT.caption)
  if (story.for && s.type !== 'title') {
    if (!s.prs?.length) errors.push('"prs" is required: the work this scene shows, as period.js printed it')
    for (const id of s.prs ?? []) if (period && !period.work.includes(String(id))) errors.push(`${id} is not in this period's list`)
  }
  if (story.for === 'customers') for (const text of [s.heading, s.caption, s.label, ...(s.type === 'points' ? s.items ?? [] : [])]) if (INTERNAL.test(text ?? '')) errors.push(`"${text}" says "${text.match(INTERNAL)[0]}", which means nothing to a customer`)
  if (s.beat && !BEATS[s.beat]) errors.push(`"beat" must be ${Object.keys(BEATS).join(', ')}`)
  if (s.tag && !['before', 'after'].includes(s.tag)) errors.push('"tag" must be before or after')
  const drawn = !['title', 'points', 'clip', 'compare'].includes(s.type)
  if (drawn && !s.evidence) errors.push('"evidence" is required: the test, log, run or file this drawing comes from')
  type.check(s, errors)
  for (const ref of [s.type === 'clip' && s, s.type === 'compare' && s.before, s.type === 'compare' && s.after]) if (ref?.src) for (const file of [ref.src, ref.src.replace(/\.mp4$/, '.json')]) if (!fs.existsSync(path.join(dir, file))) errors.push(`${file} is not in ${dir}`)
  problems.push(...errors.map((e) => `scenes[${i}] (${s.type}): ${e}`))
})
const told = story.scenes.map((s) => s.beat).filter((b, i, all) => b && b !== all[i - 1])
if (told.length && told.join() !== Object.keys(BEATS).join()) problems.push(`beats run ${told.join(', ')}; a fix is told as ${Object.keys(BEATS).join(', ')}, each once and in that order`)
if (!told.length && story.scenes.some((s) => s.tag === 'before' && !['title', 'points', 'clip', 'compare'].includes(s.type))) problems.push('a fix that is drawn needs a "beat" on every scene but the title: problem, cause, fix, result')
// ---- the brand intro: the project's own, unless this story says "intro": false (none) or true (even where it is not the habit)
const settings = env.config(), brand = { accent: '#2f5bea', background: '#eef1f6', ink: '#17202c', ...settings.brand, ...story.brand }
const saved = settings.intro || null, habit = saved?.in?.includes(story.for ?? 'pr')
const intro = story.preview ? story.intro : story.intro === false || !(story.intro || habit) ? null : saved
const logoFile = path.join(env.projectRoot(), '.show-your-work', 'intro', 'logo.json')
if (story.intro && !story.preview && story.intro !== true) problems.push('"intro" is true or false; its look is chosen with intro.js')
if (story.intro && !intro) problems.push('"intro": this project has none yet; the intro skill makes one')
if (intro && !(opening.STYLES[intro.style] && fs.existsSync(logoFile))) problems.push('the saved intro is incomplete: make it again with the intro skill')
if (problems.length) env.fail(`${problems.length} problem(s) in ${storyFile}:\n- ${problems.join('\n- ')}`)

const introLogo = intro && JSON.parse(fs.readFileSync(logoFile, 'utf8')), introSeconds = intro ? opening.timing(intro, introLogo).seconds : 0
if (intro) console.log(`  0.0s  intro    ${intro.style}${intro.tagline ? `: ${intro.tagline}` : ''} (${introSeconds.toFixed(1)}s)`)
let clock = intro ? Math.round((introSeconds - opening.EXIT + 0.1) * 30) / 30 : 0 // the first scene is already there when the curtain goes up
const timed = story.scenes.map((s, i) => { const seconds = Math.ceil((s.seconds ?? scenes[s.type].seconds(s, { clip })) * 30) / 30, item = { s, id: `s${i}`, start: clock, seconds }; clock = Math.round((clock + seconds) * 1000) / 1000; return item })
const said = (s) => (s.type === 'clip' ? [s.label && `label: ${s.label}`, ...clip(s).beats.map((b) => b.say && (b.key ? `[${b.key}] ` : '') + b.say)] : [s.type !== 'title' && s.caption, s.verdict, ...(s.sides ?? []).map((v) => `${v.label}: ${v.value}`), s.call, ...(s.steps ?? s.events ?? []).map((t) => t.say), ...(s.type === 'points' ? s.items : [])]).filter(Boolean)
for (const { s, start, seconds } of timed) { console.log(`${start.toFixed(1).padStart(5)}s  ${s.type.padEnd(9)}${s.beat ? `(${s.beat}) ` : ''}${s.tag ? `[${s.tag}] ` : ''}${s.heading ?? s.src} (${seconds.toFixed(1)}s)${s.evidence ? `  <- ${s.evidence}` : ''}`); for (const line of said(s)) console.log(`          - ${line}`) }
console.log(`total ${clock.toFixed(1)}s${clock > 55 ? ' (over 55s: worth trimming)' : ''}`)
if (clock > LONGEST) env.fail(`longer than ${LONGEST}s: cut the scenes a reviewer could do without`)
if (options.check && story.for && settings.intro === undefined) console.log('NO INTRO: offer once, with the scene list, to make an animated opening from the brand (intro skill). On a no, run intro.js --decline')
if (options.check) process.exit(0)

// ---- build the page
const ffmpeg = env.fullPath(env.tool('ffmpeg')), ffprobe = env.fullPath(env.tool('ffprobe')), browser = env.chrome(), lib = env.modules()
if (!ffmpeg || !ffprobe || !browser || !fs.existsSync(path.join(lib, 'hyperframes'))) env.fail('something is missing: run doctor.js')
const build = path.join(dir, 'build')
fs.rmSync(build, { recursive: true, force: true }); fs.mkdirSync(build, { recursive: true })
const ff = (args) => { const r = spawnSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' }); if (r.status) env.fail(`ffmpeg: ${r.stderr}`) }
fs.copyFileSync(path.join(lib, 'gsap/dist/gsap.min.js'), path.join(build, 'gsap.min.js'))
for (const [family, file] of [['inter', 'inter-latin-wght-normal'], ['cairo', 'cairo-arabic-wght-normal']]) fs.copyFileSync(path.join(lib, `@fontsource-variable/${family}/files/${file}.woff2`), path.join(build, `${family}.woff2`))

if (brand.font && intro) fs.copyFileSync(path.resolve(env.projectRoot(), brand.font), path.join(build, `brand${path.extname(brand.font)}`))
let logo = null
if (brand.logo && !intro) { const from = path.resolve(env.projectRoot(), brand.logo); if (!fs.existsSync(from)) env.fail(`brand.logo: ${from} does not exist`); logo = `logo${path.extname(from)}`; fs.copyFileSync(from, path.join(build, logo)) }

function videoFor(scene) {
  return (id, ref) => {
    const c = clip(ref), file = `${id}.mp4`, still = Math.max(0, scene.seconds - c.seconds)
    // Hold the last picture for the rest of the scene: a video that ends early would vanish.
    ff(['-ss', String(c.from), '-to', String(c.to), '-i', path.join(dir, ref.src), '-vf', `setpts=PTS/${c.speed},tpad=stop_mode=clone:stop_duration=${(still + 0.2).toFixed(2)},fps=30`, '-t', String(scene.seconds), '-an', '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-g', '30', path.join(build, file)])
    return `<video id="${id}-v" src="${file}" muted playsinline data-start="${scene.start}" data-duration="${scene.seconds}" data-track-index="0"></video>`
  }
}

const tweens = [], moments = []
const body = timed.map((t) => {
  const { html, tweens: own } = scenes[t.s.type].draw(t.id, t.s, { clip, video: videoFor(t), logo })
  tweens.push([`#${t.id}-in`, { opacity: 0 }, { opacity: 1, duration: FADE }, t.start], ...own.map(([target, from, to, at]) => [target, from, to, Math.round((t.start + at) * 1000) / 1000]))
  // One look per caption, just before it gives way to the next; a scene without captions gets its settled end.
  const starts = own.filter(([target, , to]) => /-c\d+$/.test(target) && to.opacity === 1).map(([, , , at]) => at)
  const beats = t.s.type === 'clip' ? clip(t.s).beats : []
  if (t.s.type === 'clip' && t.s.caption) moments.push(t.start + t.seconds - 0.3)
  else if (beats.length) moments.push(...beats.flatMap((b, i) => (b.say ? [t.start + (beats[i + 1]?.at ?? t.seconds) - 0.25] : []))) // before the next step, captioned or not
  else moments.push(...[...starts.slice(1).map((at) => at - 0.25), t.seconds - 0.3].map((at) => t.start + at))
  return `<section id="${t.id}" class="clip t-${t.s.type}" data-start="${t.start}" data-duration="${t.seconds}" data-track-index="1"><div class="in${t.s.beat ? ' told' : ''}" id="${t.id}-in">${t.s.beat ? `<p class="beat" dir="auto"><b>${Object.keys(BEATS).indexOf(t.s.beat) + 1}</b>${BEATS[t.s.beat][story.lang === 'ar' ? 1 : 0]}</p>` : ''}${html}${t.s.evidence ? `<p class="source" dir="auto">Source: ${String(t.s.evidence).slice(0, 110).replace(/[&<]/g, (c) => (c === '&' ? '&amp;' : '&lt;'))}</p>` : ''}</div></section>`
}).join('\n')
let introHtml = ''
if (intro) {
  const drawn = opening.draw('intro', intro, introLogo, brand)
  tweens.push(...drawn.tweens)
  moments.unshift(...(story.preview ? drawn.moments : drawn.moments.slice(-1)))
  if (story.preview) moments.splice(3)
  introHtml = `<section id="intro" class="clip t-intro" data-start="0" data-duration="${introSeconds}" data-track-index="2">${drawn.html}</section>`
}

fs.writeFileSync(path.join(build, 'index.html'), `<!doctype html>
<html lang="${story.lang ?? 'en'}">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=1920, height=1080">
<script src="gsap.min.js"></script>
<style>
@font-face { font-family: Inter; src: url(inter.woff2); font-weight: 100 900 }
@font-face { font-family: Cairo; src: url(cairo.woff2); font-weight: 200 1000; unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFC }
${brand.font && intro ? `@font-face { font-family: Brand; src: url(brand${path.extname(brand.font)}) }` : ''}
:root { --accent: ${brand.accent}; --bg: ${brand.background}; --ink: ${brand.ink}; --card: #fff; --line: #c3ccd9; --muted: #6b7788; --old: #9aa5b5; --good: #15803d; --bad: #c62f3b }
* { box-sizing: border-box; margin: 0 }
body { font-family: Cairo, Inter, sans-serif; color: var(--ink) }
#root { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: var(--bg) }
.clip, .in { position: absolute; inset: 0 }
.cover { position: absolute; inset: 0; padding: 0 200px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; border-inline-start: 28px solid var(--accent) }
.logo { height: 90px; margin-bottom: 48px }
h1 { font-size: 104px; line-height: 1.08; letter-spacing: -.025em; font-weight: 750; max-width: 1450px; width: 100% }
.lead { font-size: 46px; line-height: 1.4; color: var(--muted); margin-top: 34px; max-width: 1350px; width: 100% }
h2 { position: absolute; left: 100px; right: 320px; top: 62px; font-size: 58px; line-height: 1.2; font-weight: 700; letter-spacing: -.015em }
h2.flow { position: static; margin-bottom: 44px; font-size: 72px; width: 100% }
.points { list-style: none; padding: 0; width: 100% } .points li { font-size: 48px; line-height: 1.3; padding: 18px 0; padding-inline-start: 58px; position: relative }
.points li::before { content: ""; position: absolute; inset-inline-start: 0; top: 40px; width: 26px; height: 26px; border-radius: 7px; background: var(--accent) }
.tag { position: absolute; right: 100px; top: 66px; color: #fff; font-size: 34px; font-weight: 700; padding: 10px 26px; border-radius: 12px; z-index: 3 }
.tag.good, figcaption.good { background: var(--good) } .tag.bad, figcaption.bad { background: var(--bad) }
.board { position: absolute; left: 0; top: 176px; width: 1920px; height: 700px; overflow: visible }
.strip { position: absolute; left: 100px; right: 100px; bottom: 62px; height: 76px }
.say { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; gap: 22px; font-size: 42px; font-weight: 600 } .say.bad { color: var(--bad) }
.say kbd { font: 700 36px Inter; background: #fff; border: 2px solid var(--line); border-bottom-width: 6px; border-radius: 12px; padding: 6px 22px }
.source { position: absolute; left: 100px; right: 100px; bottom: 18px; text-align: center; font-size: 26px; color: var(--muted) }
.window { position: absolute; left: 160px; top: 32px; overflow: hidden; border-radius: 16px; background: #fff; box-shadow: 0 0 0 2px var(--line), 0 18px 40px rgba(23, 32, 44, .16) }
.zoom { transform-origin: 0 0; width: 100% } .window video { display: block; width: 100% }
.t-clip .tag { right: 184px; top: 56px }
.pair { position: absolute; left: 60px; right: 60px; top: 200px; display: flex; gap: 40px } figure { flex: 1 } figcaption { display: inline-block; color: #fff; font-size: 32px; font-weight: 700; padding: 8px 24px; border-radius: 10px; margin-bottom: 20px } .pair .window { position: relative; left: 0; top: 0 }
.beat { position: absolute; left: 100px; top: 34px; display: flex; align-items: center; gap: 16px; font-size: 32px; font-weight: 650; color: var(--accent); z-index: 4 } .beat b { width: 46px; height: 46px; border-radius: 50%; background: var(--accent); color: #fff; display: grid; place-items: center; font-size: 27px }
.told h2 { top: 96px } .told .board { top: 200px } .window.named { left: 230px; top: 100px } .t-clip .beat { left: 230px; right: 230px; top: 32px; height: 46px; font-size: 36px }
.facts { position: absolute; right: 184px; bottom: 172px; display: flex; gap: 16px; z-index: 3 } .facts div { background: var(--ink); color: #fff; border-radius: 14px; padding: 12px 24px } .facts span { display: block; font-size: 23px; opacity: .8 } .facts b { font-size: 36px } .facts .bad { background: var(--bad) } .facts .good { background: var(--good) }
.sides { position: absolute; left: 100px; right: 100px; top: 270px; display: flex; gap: 60px } .sides div { flex: 1; background: var(--card); border: 4px solid var(--line); border-radius: 24px; padding: 54px 40px; text-align: center } .sides .bad { border-color: var(--bad) } .sides .good { border-color: var(--good) }
.sides span { display: block; font-size: 40px; font-weight: 600 } .sides b { display: block; font-size: 150px; line-height: 1.25; letter-spacing: -.03em } .sides .bad b { color: var(--bad) } .sides .good b { color: var(--good) } .sides em { display: block; font-style: normal; font-size: 34px; color: var(--muted); min-height: 48px }
code { font-family: Consolas, Menlo, "DejaVu Sans Mono", monospace } .call { position: absolute; left: 100px; right: 100px; top: 178px; font-size: 32px; background: var(--ink); color: #fff; border-radius: 14px; padding: 16px 28px } .panes { position: absolute; left: 100px; right: 100px; top: 280px; display: flex; gap: 40px } .pane { flex: 1; background: var(--card); border: 3px solid var(--line); border-radius: 18px; overflow: hidden; height: 610px }
.pane header { display: flex; align-items: center; gap: 20px; padding: 18px 26px; border-bottom: 3px solid var(--line); font-size: 32px } .pane header span { color: #fff; border-radius: 9px; padding: 4px 18px; font-weight: 700 } .pane .bad { background: var(--bad) } .pane .good { background: var(--good) } .pane ul { list-style: none; padding: 16px 0 } .pane li { position: relative; padding: 5px 28px; font-size: 32px; line-height: 1.45; white-space: pre } .pane li i { position: absolute; inset: 0 8px; border-radius: 8px } .pane li i.good { background: #15803d2e } .pane li i.bad { background: #c62f3b2e } .pane li code { position: relative }
.told .call { top: 196px } svg text { fill: var(--ink); font-size: 30px } text.node { font-size: 31px; font-weight: 650; text-anchor: middle } text.note { font-size: 23px; fill: var(--muted); text-anchor: middle }
text.side { font-size: 32px; font-weight: 600; text-anchor: end } text.value { font-size: 34px; font-weight: 700 } text.inside { fill: #fff; font-weight: 600; font-size: 27px; text-anchor: middle; fill: #fff } text.above { font-weight: 600; font-size: 27px; text-anchor: middle }
text.col { font-size: 29px; font-weight: 600; fill: var(--muted); text-anchor: middle } text.rowname { font-size: 34px; font-weight: 600 } text.cell { font-size: 36px; font-weight: 700; text-anchor: middle }
text.table { font-size: 32px; font-weight: 700 } text.field { font-size: 28px } text.type { font-size: 24px; fill: var(--muted); text-anchor: end }
${intro ? opening.CSS : ''}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${clock}" data-width="1920" data-height="1080" data-fps="30">
${body}
${introHtml}
</div>
<script>
const tl = gsap.timeline({ paused: true })
for (const [target, from, to, at] of ${JSON.stringify(tweens).replace(/</g, '\\u003c')}) from ? tl.fromTo(target, from, to, at) : tl.to(target, to, at)
window.__timelines = window.__timelines || {}
window.__timelines.main = tl
</script>
</body>
</html>`)

// ---- render
const out = path.resolve(options.out ?? path.join(dir, options.draft ? 'draft.mp4' : 'demo.mp4'))
const result = spawnSync(process.execPath, [path.join(lib, 'hyperframes', JSON.parse(fs.readFileSync(path.join(lib, 'hyperframes/package.json'))).bin.hyperframes), 'render', build, '--output', out, '--quality', options.draft ? 'draft' : 'delivery', '--video-frame-format', 'png', '--quiet'], {
  encoding: 'utf8',
  env: { ...process.env, HYPERFRAMES_FFMPEG_PATH: ffmpeg, HYPERFRAMES_FFPROBE_PATH: ffprobe, HYPERFRAMES_BROWSER_PATH: browser, HYPERFRAMES_NO_TELEMETRY: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1', HYPERFRAMES_SKIP_SKILLS: '1', HYPERFRAMES_AGENT: '1' },
})
if (result.status || !fs.existsSync(out)) env.fail(`the renderer stopped:\n${(result.stderr + result.stdout).slice(-3000)}`)
if (options.verbose) console.log(result.stdout, result.stderr)

// ---- contact sheet: every caption with its picture, in one image. Kept small: pictures are most of what a run costs to read.
const shots = path.join(build, 'sheet'); fs.mkdirSync(shots)
moments.forEach((at, i) => ff(['-ss', String(Math.max(0, at)), '-i', out, '-frames:v', '1', '-vf', `scale=${moments.length > 12 ? 420 : moments.length > 6 ? 500 : 640}:-1`, path.join(shots, `${String(i).padStart(2, '0')}.png`)]))
const across = moments.length < 4 && (story.preview || moments.length < 3) ? moments.length : moments.length < 7 ? 2 : moments.length < 13 ? 3 : 4
const sheet = path.join(dir, 'sheet.png')
ff(['-i', path.join(shots, '%02d.png'), '-vf', `tile=${across}x${Math.ceil(moments.length / across)}:padding=10`, '-frames:v', '1', sheet])
if (!options.keep) fs.rmSync(build, { recursive: true, force: true })
const mb = fs.statSync(out).size / 1e6
console.log(`video ${out} (${mb.toFixed(1)} MB)\nsheet ${sheet}`)
if (mb > 10) console.log('over 10 MB: GitHub refuses it on a free plan. Shorten the clips.')
