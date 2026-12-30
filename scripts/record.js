#!/usr/bin/env node
/**
 * Plays a steps file in headless Chrome and saves clip.mp4 plus clip.json (what happened when, and where).
 *   node record.js <steps.json> <clip.mp4> [--url http://localhost:3000]
 *   node record.js --look page/path <picture.png>    sign in, open the page, save a picture and list what can be clicked
 * Exits 1 when a step's check is false, so a clip that shows the wrong thing never passes silently.
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const env = require('./lib/env')
const { start, attach, sleep } = require('./lib/browser')

const KEYS = { Enter: [13, '\r'], Escape: [27], Tab: [9], Backspace: [8], Delete: [46], ArrowLeft: [37], ArrowUp: [38], ArrowRight: [39], ArrowDown: [40], Space: [32, ' '] }
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 }
const ACTIONS = ['goto', 'click', 'hover', 'type', 'key', 'scroll', 'js']
const FIELDS = [...ACTIONS, 'say', 'into', 'waitFor', 'check', 'hold', 'zoom']
const WAIT_MS = 30_000 // a cold dev server can take this long to compile its first page

function validate(script) {
  const errors = []
  if (!Array.isArray(script.steps) || !script.steps.length) errors.push('"steps" must be a non-empty list')
  for (const [group, list] of [['before', script.before ?? []], ['steps', script.steps ?? []]]) list.forEach((step, i) => {
    const unknown = Object.keys(step).filter((k) => !FIELDS.includes(k))
    if (unknown.length) errors.push(`${group}[${i}]: unknown field ${unknown.join(', ')}. Allowed: ${FIELDS.join(', ')}`)
    if (ACTIONS.filter((a) => a in step).length > 1) errors.push(`${group}[${i}]: one action per step (${ACTIONS.join(', ')})`)
  })
  if (script.steps?.length && !script.steps.some((s) => s.check)) errors.push('at least one step needs a "check": a JavaScript expression that is true only when the clip shows what it claims')
  return errors
}

// Runs in the page: finds what a person would point at, by CSS or by its visible text or label.
const FIND = `(target) => {
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' }
  if (!target.startsWith('text=')) return [...document.querySelectorAll(target)].find(seen)
  const want = target.slice(5).trim().toLowerCase()
  const name = (e) => (e.getAttribute('aria-label') || e.placeholder || e.innerText || e.value || '').toString().trim().toLowerCase()
  const controls = [...document.querySelectorAll('button,a,input,textarea,select,summary,label,[role]')].filter(seen)
  const all = [...document.querySelectorAll('body *')].filter(seen), exact = (e) => name(e) === want
  // The tightest match wins: a card that merely contains the words must not beat the words themselves.
  const tightest = (list) => list.sort((a, b) => name(a).length - name(b).length)[0]
  return controls.find(exact) || all.filter(exact).pop() || tightest(controls.filter((e) => name(e).includes(want) || (e.innerText || '').toLowerCase().includes(want))) || all.filter((e) => name(e).includes(want)).pop()
}`

// A visible pointer: headless Chrome draws none, and a viewer needs to see what was clicked.
const POINTER = `addEventListener('DOMContentLoaded', () => {
  const p = document.createElement('div')
  p.setAttribute('aria-hidden', 'true')
  p.style.cssText = 'position:fixed;left:-60px;top:-60px;width:26px;height:26px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))'
  p.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 11.5-6.6 1L9 21z" fill="#111" stroke="#fff" stroke-width="1.6"/></svg>'
  document.documentElement.append(p)
  addEventListener('mousemove', (e) => { p.style.left = e.clientX - 4 + 'px'; p.style.top = e.clientY - 2 + 'px' }, true)
  addEventListener('mousedown', (e) => {
    const r = document.createElement('div')
    r.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;border:3px solid #2f7cf6;width:44px;height:44px;left:' + (e.clientX - 25) + 'px;top:' + (e.clientY - 25) + 'px'
    document.documentElement.append(r)
    r.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.3)', opacity: 0 }], 550).onfinish = () => r.remove()
  }, true)
})`

async function main() {
  const options = env.flags(process.argv.slice(2))
  const looking = typeof options.look === 'string'
  const [stepsFile, out] = looking ? [null, options._[0]] : options._
  if ((!stepsFile && !looking) || !out) env.fail('usage: node record.js <steps.json> <clip.mp4> [--url http://localhost:3000]')
  if (looking && /^[a-z]:[\\/]/i.test(options.look)) env.fail(`Git Bash turned the page into a file path (${options.look}): write it without the first slash, as in --look tasks`)
  const settings = env.config(), secret = env.secrets()
  const script = looking ? { steps: [{ goto: options.look }] } : JSON.parse(fs.readFileSync(stepsFile, 'utf8'))
  const errors = looking ? [] : validate(script)
  if (errors.length) env.fail(`${stepsFile}:\n- ${errors.join('\n- ')}`)
  const base = options.url || script.url || settings.url
  if (!base) env.fail('no address: pass --url, or set "url" in .show-your-work/config.json')
  const ffmpeg = env.tool('ffmpeg'), browser = env.chrome()
  if (!ffmpeg || !browser) env.fail('ffmpeg or Chrome is missing: run doctor.js')
  const { width, height } = script.viewport ?? settings.viewport ?? { width: 1440, height: 810 }

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'syw-'))
  let picture = async () => {}
  const proc = start(browser, profile, width, height)
  try {
    const page = await attach(profile)
    await page.send('Page.enable')
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: POINTER })
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })

    picture = async (file) => fs.writeFileSync(file, Buffer.from((await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: Math.min(1, 960 / width) } })).data, 'base64'))
    const until = async (expression, what) => {
      let why = ''
      for (const end = Date.now() + WAIT_MS; Date.now() < end; await sleep(150)) if (await page.js(expression).catch((e) => { why = ` (${e.message.split('\n')[0]})` })) return
      throw Error(`waited ${WAIT_MS / 1000}s for ${what}${why}`)
    }
    const find = (target) => `(${FIND})(${JSON.stringify(target)})`
    let pointer = { x: width / 2, y: height / 2 }
    const point = async (target) => {
      await until(`!!${find(target)}`, target)
      const box = await page.js(`(() => { const e = ${find(target)}, hit = (e.getAttribute('aria-label') || e.placeholder || e.innerText || '').trim().replace(/\\s+/g, ' '); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, hit } })()`)
      const { hit } = box; delete box.hit
      if (target.startsWith('text=') && hit.toLowerCase() !== target.slice(5).trim().toLowerCase()) console.log(`note  ${target} is inside "${hit.slice(0, 70)}"`)
      for (let i = 1; i <= 14; i++) { // eased travel, so the eye can follow the pointer
        const k = 1 - (1 - i / 14) ** 3
        await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pointer.x + (box.x - pointer.x) * k, y: pointer.y + (box.y - pointer.y) * k })
        await sleep(22)
      }
      return (pointer = box)
    }
    const click = async (target) => {
      const at = await point(target)
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 })
      return at
    }
    const key = async (combo) => {
      const parts = combo.length > 1 ? combo.split('+') : [combo], name = parts.pop()
      const modifiers = parts.reduce((sum, m) => sum | (MODIFIERS[m] ?? env.fail(`unknown modifier "${m}" in "${combo}"; use ${Object.keys(MODIFIERS).join(', ')}`)), 0)
      const [vk, text] = KEYS[name] ?? [name.length === 1 ? name.toUpperCase().charCodeAt(0) : 0, name.length === 1 && !(modifiers & 7) ? name : undefined]
      const event = { key: name === 'Space' ? ' ' : name, code: /^[a-z]$/i.test(name) ? `Key${name.toUpperCase()}` : name, windowsVirtualKeyCode: vk, modifiers }
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...event, ...(text ? { text } : {}) })
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
    }
    const act = async (step, quick) => {
      let at
      if (step.goto !== undefined) {
        await page.send('Page.navigate', { url: new URL(secret(step.goto), base).href })
        await until(`document.readyState === 'complete' && location.href !== 'about:blank'`, `${step.goto} to load`)
      }
      if (step.click) at = await click(step.click)
      if (step.hover) at = await point(step.hover)
      if (step.type !== undefined) {
        if (step.into) at = await click(step.into)
        if (quick) {
          // A page that is still starting up can wipe a field it did not expect to be filled, so look again and retry.
          for (let tries = 0; tries < 4; tries++) {
            await page.send('Input.insertText', { text: secret(step.type) })
            await sleep(400)
            if (!step.into || await page.js(`(${find(step.into)})?.value === ${JSON.stringify(secret(step.type))}`)) break
            await page.js(`(${find(step.into)})?.select?.()`); await click(step.into)
          }
        }
        else for (const ch of secret(step.type)) { await page.send('Input.insertText', { text: ch }); await sleep(45) }
      }
      if (step.key) await key(step.key)
      if (step.scroll) await page.js(`scrollBy({ top: ${Number(step.scroll)}, behavior: 'smooth' })`)
      if (step.js) await page.js(step.js)
      if (step.waitFor) await until(`(() => { try { if (${find(step.waitFor)}) return true } catch {} ${step.waitFor.startsWith('text=') ? '' : `try { return !!eval(${JSON.stringify(step.waitFor)}) } catch {}`} })()`, step.waitFor) // a target or an expression: whichever holds
      return at
    }

    // Sign-in and set-up happen off camera.
    for (const step of [...(script.login === false ? [] : settings.login ?? []), ...(script.before ?? [])]) { await act(step, true); if (step.hold) await sleep(step.hold) }
    if (script.steps[0].goto !== undefined) { await act(script.steps[0]); await sleep(600) }
    if (looking) {
      // Settled: something to click is there, and the page's text has stopped changing.
      for (let i = 0, last = '', same = 0; i < 40 && same < 3; i++) {
        const text = await page.js(`document.querySelector('button,a,input') && !document.querySelector('[aria-busy=true],[role=progressbar],[class*=spin],[class*=skeleton],[class*=pulse]') && !/\\bloading\\b/i.test(document.body.innerText) ? document.body.innerText : ''`).catch(() => '')
        same = text && text === last ? same + 1 : 0; last = text
        await sleep(500)
      }
      await picture(out)
      const names = await page.js(`[...new Set([...document.querySelectorAll('button,a,input,textarea,select,summary,[role=button],[role=tab],[role=menuitem]')].filter((e) => e.getBoundingClientRect().width && getComputedStyle(e).visibility !== 'hidden').map((e) => e.tagName.toLowerCase() + ': ' + (e.getAttribute('aria-label') || e.placeholder || e.innerText || e.name || '').trim().replace(/\\s+/g, ' ').slice(0, 60)))].slice(0, 60).join('\\n')`)
      console.log(`picture ${out}\n${names}`)
      return
    }

    const frames = path.join(profile, 'frames'); fs.mkdirSync(frames)
    const shots = []
    page.on['Page.screencastFrame'] = (f) => {
      const file = path.join(frames, `${shots.length}.jpg`)
      shots.push({ t: Date.now(), file }); fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
      page.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    }
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: width, maxHeight: height })
    for (let i = 0; i < 40 && !shots.length; i++) await sleep(50)
    if (!shots.length) throw Error('Chrome sent no picture')

    const start = Date.now(), beats = []
    let failed = 0
    for (const [i, step] of script.steps.entries()) {
      const beat = { at: (Date.now() - start) / 1000, say: step.say, key: step.key }
      beats.push(beat)
      if (step.key) await sleep(450) // the caption names the key before it is pressed
      const at = i === 0 && step.goto !== undefined ? undefined : await act(step)
      if (at) Object.assign(beat, { x: at.x / width, y: at.y / height })
      if (step.zoom) beat.zoom = step.zoom === true ? 1.6 : step.zoom
      await sleep(step.hold ?? Math.max(1200, (step.say?.length ?? 0) * 55)) // about 18 characters read per second
      if (!step.check) continue
      const ok = await page.js(step.check).catch((e) => { console.log('      ', e.message.split('\n')[0]); return false })
      console.log(ok ? 'ok   ' : 'FAIL ', step.say ?? `step ${i + 1}`, ok ? '' : `(${step.check})`)
      if (!ok) failed++
    }
    const end = Date.now()
    await page.send('Page.stopScreencast')

    let first = 0
    shots.forEach((s, i) => { if (s.t <= start) first = i })
    const used = shots.slice(first)
    const list = used.map((s, i) => `file '${s.file.replace(/\\/g, '/')}'\nduration ${Math.max(0.001, ((used[i + 1]?.t ?? end) - Math.max(s.t, start)) / 1000)}`)
    fs.writeFileSync(path.join(profile, 'list.txt'), [...list, `file '${used.at(-1).file.replace(/\\/g, '/')}'`].join('\n'))
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
    const encoded = spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(profile, 'list.txt'), '-vf', `fps=30,scale=${width}:${height}:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', out], { encoding: 'utf8' })
    if (encoded.status) throw Error(`ffmpeg: ${encoded.stderr}`)
    fs.writeFileSync(out.replace(/\.mp4$/, '.json'), JSON.stringify({ seconds: (end - start) / 1000, width, height, beats }, null, 1))
    // One picture per caption, taken as it ends: a check reads the page's text, only a look shows where the pointer was.
    const ends = beats.flatMap((b, i) => (b.say ? [(beats[i + 1]?.at ?? (end - start) / 1000) - 0.2] : [])), looks = ends.length ? ends : [(end - start) / 1000 - 0.2]
    looks.forEach((at, i) => spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, at)), '-i', out, '-frames:v', '1', '-vf', 'scale=480:-1', path.join(profile, `look${i}.png`)]))
    const across = Math.min(looks.length, 3)
    spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', path.join(profile, 'look%d.png'), '-vf', `tile=${across}x${Math.ceil(looks.length / across)}:padding=8`, '-frames:v', '1', out.replace(/\.mp4$/, '.png')])
    console.log(`${out}: ${((end - start) / 1000).toFixed(1)}s, ${failed ? `${failed} check(s) FAILED` : 'all checks passed'}; look at ${out.replace(/\.mp4$/, '.png')}`)
    process.exitCode = failed ? 1 : 0
  } catch (e) {
    const file = out.replace(/\.\w+$/, '.failed.png')
    await picture(file).then(() => { e.message += `\nthe screen at that moment: ${file}` }).catch(() => {})
    throw e
  } finally {
    proc.kill(); await sleep(500)
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 }) } catch {} // Chrome may still hold a lock; the temp folder is harmless
  }
}
main().then(() => process.exit(), (e) => { console.error(`recording stopped: ${e.message}`); process.exit(1) })
