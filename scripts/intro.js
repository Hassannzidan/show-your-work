#!/usr/bin/env node
/**
 * The brand intro: made once for a project, then every video that uses it costs nothing more.
 *   node intro.js --brand                                what the project says about its brand, and a picture of its logos
 *   node intro.js --try --logo <file> [--tagline "..."] [--on light|accent|dark] [--style <one>]
 *   node intro.js --try --name "Acme" [...]              for a brand with no logo file: its name, set in the brand's font
 *   node intro.js --keep <style> --in pr,team,customers  only after the user picked it
 *   node intro.js --decline                              the user wants none: stop offering
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const env = require('./lib/env')
const { STYLES, TAGLINE, stages } = require('./lib/intro')
const { read, sheet } = require('./lib/logo')

const KINDS = ['pr', 'team', 'customers']
const options = env.flags(process.argv.slice(2))
const root = env.projectRoot(), dir = path.join(env.home(), 'intro'), settingsFile = path.join(env.home(), 'config.json')
if (!fs.existsSync(settingsFile)) env.fail(`NO SETUP: ${settingsFile} does not exist`)
fs.mkdirSync(dir, { recursive: true })
const settings = env.config(), brand = { accent: '#2f5bea', background: '#eef1f6', ink: '#17202c', ...settings.brand }
const save = (intro) => fs.writeFileSync(settingsFile, JSON.stringify({ ...settings, intro }, null, 2) + '\n')
const text = (file) => { try { return fs.readFileSync(path.join(root, file), 'utf8') } catch { return '' } }

async function main() {
  if (options.brand) {
    const files = (env.attempt('git', ['ls-files'], { cwd: root }) ?? '').split('\n').filter((f) => !/(^|\/)(node_modules|dist|vendor|tests?|examples?)\//.test(f))
    const said = new Set()
    const say = (label, value, from) => { const line = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 160); if (line && !said.has(label + line)) { said.add(label + line); console.log(`${label}: ${line}  <- ${from}`) } }
    for (const f of files.filter((f) => /(^|\/)(index\.html|package\.json|manifest\.json|[\w.-]+\.webmanifest)$/.test(f)).sort((a, b) => a.split('/').length - b.split('/').length).slice(0, 3)) {
      if (f.endsWith('.html')) { say('name', text(f).match(/<title>([^<{]*)</i)?.[1], f); say('tagline', text(f).match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/i)?.[1], f); continue }
      try { const j = JSON.parse(text(f)); say('name', j.productName ?? j.short_name ?? j.name, f); say('tagline', j.description, f) } catch {}
    }
    say('tagline', text('README.md').split(/\r?\n/).find((l) => /^[A-Za-z\u0600-\u06ff]/.test(l)), 'README.md')
    console.log(`colours in use: ${JSON.stringify(settings.brand ?? 'none set')}`)
    const css = files.filter((f) => /\.(css|scss)$/.test(f)).slice(0, 80)
    for (const [f, line] of css.flatMap((f) => [...text(f).matchAll(/--[\w-]*(?:primary|brand|accent)[\w-]*:\s*[^;{}]+/g)].map((m) => [f, m[0]])).slice(0, 14)) console.log(`  ${line}  <- ${f}`)
    const fonts = files.filter((f) => /\.(woff2?|ttf|otf)$/.test(f))
    if (fonts.length) console.log(`font files: ${fonts.slice(0, 10).join(', ')}`)

    const rank = (f) => (/logo/i.test(path.basename(f)) ? 0 : 2) + (/(mark|word|full|black|dark)/i.test(f) ? 0 : 0.5) + f.split('/').length / 20
    const logos = files.filter((f) => /\.(svg|png|jpe?g|webp)$/i.test(f) && /(logo|brand|favicon|app-?icon|wordmark)/i.test(path.basename(f)) && fs.existsSync(path.join(root, f)) && fs.statSync(path.join(root, f)).size < 3e6).sort((a, b) => rank(a) - rank(b)).slice(0, 8)
    if (!logos.length) { console.log('NO LOGO: ask the user for the file, or use --name'); return }
    const seen = await read(logos.map((f) => ({ file: path.join(root, f) })))
    seen.forEach((l, i) => console.log(`logo ${i + 1}: ${logos[i]}  ${l.error ?? `${l.pieces.length} piece(s), ${l.width}x${l.height}, ${l.colours.join(' ')}`}`))
    const out = path.join(dir, 'logos.png')
    await sheet(logos.map((f) => path.join(root, f)), out)
    console.log(`picture ${out}`)
  } else if (options.try) {
    const problems = []
    if (!options.logo === !options.name) problems.push('give --logo <file> or --name "..."')
    const file = typeof options.logo === 'string' && path.resolve(root, options.logo)
    if (file && !fs.existsSync(file)) problems.push(`${file} does not exist`)
    const font = brand.font && path.resolve(root, brand.font)
    if (font && !fs.existsSync(font)) problems.push(`brand.font: ${font} does not exist`)
    if (options.tagline?.length > TAGLINE) problems.push(`the tagline is ${options.tagline.length} characters, limit ${TAGLINE}: an intro is read in a second`)
    if (options.style && !STYLES[options.style]) problems.push(`--style must be ${Object.keys(STYLES).join(', ')}`)
    if (options.on && !['light', 'accent', 'dark'].includes(options.on)) problems.push('--on must be light, accent or dark')
    if (problems.length) env.fail(problems.join('\n'))

    const [logo] = await read([file ? { file } : { text: options.name, colour: brand.accent }], { font })
    if (logo.error) env.fail(`${options.logo ?? options.name}: ${logo.error}`)
    fs.writeFileSync(path.join(dir, 'logo.json'), JSON.stringify(logo))
    const best = stages(logo, brand), on = options.on ?? best[0].on, chosen = best.find((s) => s.on === on)
    console.log(`logo: ${logo.pieces.length} piece(s), ${logo.colours.join(' ')}; stage: ${on}`)
    if (chosen.contrast < 2) console.log(`WEAK CONTRAST: part of the logo is hard to see on ${on} (${chosen.contrast.toFixed(1)}:1). ${best[0].on === on ? 'Look for a version of the logo made for a light or dark background' : `${best[0].on} is better (${best[0].contrast.toFixed(1)}:1)`}`)

    const styles = options.style ? [options.style] : Object.keys(STYLES), tried = styles.map((style) => path.join(dir, style, 'sheet.png'))
    for (const style of styles) { // one at a time: the renderer already fills the processor
      const work = path.join(dir, style), story = path.join(work, 'story.json')
      fs.mkdirSync(work, { recursive: true })
      const intro = { style, on, ...(typeof options.tagline === 'string' && { tagline: options.tagline }) }
      // A short title after it, because the way out of the intro is part of the look.
      fs.writeFileSync(story, JSON.stringify({ intro, preview: true, summary: { change: '-', benefit: '-' }, scenes: [{ type: 'title', heading: options.heading ?? 'Then your video starts', seconds: 1.4 }] }))
      const out = path.join(dir, `${style}.mp4`)
      const r = spawnSync(process.execPath, [path.join(__dirname, 'render.js'), story, '--out', out], { encoding: 'utf8' })
      if (r.status) env.fail(`${style}: ${r.stderr}`)
      console.log(`${style}: ${out}  (${STYLES[style].mood})`)
    }
    const all = path.join(dir, 'sheet.png')
    const r = spawnSync(env.tool('ffmpeg'), ['-y', '-loglevel', 'error', ...tried.flatMap((s) => ['-i', s]), ...(tried.length > 1 ? ['-filter_complex', `vstack=inputs=${tried.length}`] : []), '-frames:v', '1', all], { encoding: 'utf8' })
    if (r.status) env.fail(`ffmpeg: ${r.stderr}`)
    console.log(`sheet ${all} (one row per style, in that order)`)
  } else if (options.keep) {
    const story = path.join(dir, String(options.keep), 'story.json')
    if (!STYLES[options.keep] || !fs.existsSync(story)) env.fail(`"${options.keep}" was not tried: run --try first`)
    const use = String(options.in ?? '').split(',').filter(Boolean)
    if (!use.length || use.some((k) => !KINDS.includes(k))) env.fail(`--in takes the videos that open with it: ${KINDS.join(',')}`)
    save({ ...JSON.parse(fs.readFileSync(story, 'utf8')).intro, in: use })
    for (const style of Object.keys(STYLES)) { fs.rmSync(path.join(dir, style), { recursive: true, force: true }); if (style !== options.keep) fs.rmSync(path.join(dir, `${style}.mp4`), { force: true }) }
    console.log(`saved: ${options.keep}, opens ${use.join(', ')}`)
  } else if (options.decline) {
    save(false)
    console.log('saved: no intro, and no more offers')
  } else env.fail('usage: node intro.js --brand | --try | --keep <style> --in <videos> | --decline')
}
main().catch((e) => env.fail(e.message))
