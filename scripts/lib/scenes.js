/**
 * One entry per scene type: the fields it takes, what makes it invalid, how long it needs, and how it draws.
 * draw() returns html plus tweens [selector, fromVars, toVars, at], where `at` counts from the scene's start.
 */
const W = 1920
const LIMIT = { heading: 55, caption: 75, label: 16, note: 24, say: 75, cell: 22, row: 24, block: 26 } // longest text that still fits its box at this size
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
/** Arabic and Hebrew text sets the side a cover starts from. */
const side = (text) => (/^[^A-Za-z]*[\u0590-\u08ff]/.test(text) ? 'rtl' : 'ltr')
const reading = (text, least = 1.5) => Math.max(least, String(text ?? '').length / 17) // about 17 characters read per second
const round = (n) => Math.round(n * 1000) / 1000
const rise = (selector, at, y = 26) => [selector, { opacity: 0, y }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }, at]
const shade = (tone) => (tone === 'bad' ? 'var(--bad)' : tone === 'good' ? 'var(--good)' : 'var(--accent)')

function listOf(errors, scene, field, max, min = 1) {
  const list = scene[field]
  if (!Array.isArray(list) || list.length < min) { errors.push(`"${field}" must be a list of ${min} or more`); return [] }
  if (list.length > max) errors.push(`"${field}" has ${list.length} items; ${max} is the most a viewer can follow, so split the scene or drop the least important`)
  return list
}
function fits(errors, where, text, limit) {
  if (text !== undefined && String(text).length > limit) errors.push(`${where} is ${String(text).length} characters, limit ${limit}: "${text}"`)
}

/** A key as it is printed on a keyboard. */
const keycap = (key) => key.split(/\+(?=.)/).map((k) => ({ Escape: 'Esc', Control: 'Ctrl', Meta: 'Cmd', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' })[k] ?? (k.length === 1 ? k.toUpperCase() : k)).join(' + ')

/** Heading, drawing area, then a caption strip that changes with the story. */
function diagram(id, scene, svg, captions, tweens) {
  const lines = captions.map((c, i) => `<p id="${id}-c${i}" class="say${c.tone ? ' ' + c.tone : ''}" dir="auto">${esc(c.text)}</p>`).join('')
  captions.forEach((c, i) => {
    tweens.push([`#${id}-c${i}`, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.3 }, c.at])
    if (captions[i + 1]) tweens.push([`#${id}-c${i}`, null, { opacity: 0, duration: 0.18 }, captions[i + 1].at - 0.18])
  })
  return { html: `${tag(scene)}<h2 id="${id}-h" dir="auto">${esc(scene.heading)}</h2><svg viewBox="0 0 ${W} 700" class="board">${svg}</svg><div class="strip">${lines}</div>`, tweens: [rise(`#${id}-h`, 0.1), ...tweens] }
}
/** Enlarges a small drawing, whose middle is the board's middle, until it uses the room it has. */
const fill = (svg, width, height) => { const k = round(Math.min(1.4, 1740 / width, 640 / height)); return `<g transform="translate(${round(960 - 960 * k)} ${round(350 - 350 * k)}) scale(${k})">${svg}</g>` }
const tag = (scene) => (scene.tag ? `<span class="tag ${scene.tag === 'before' ? 'bad' : 'good'}">${scene.tag === 'before' ? 'Before' : 'After'}</span>` : '')

const scenes = {
  title: {
    fields: ['heading', 'caption'],
    check(s, e) { if (!s.heading) e.push('"heading" is required') },
    seconds: (s) => Math.min(4, 1 + reading(`${s.heading} ${s.caption ?? ''}`, 1.5)),
    draw: (id, s, ctx) => ({
      html: `<div class="cover" dir="${side(s.heading)}">${ctx.logo ? `<img id="${id}-l" class="logo" src="${ctx.logo}">` : ''}<h1 id="${id}-h" dir="auto">${esc(s.heading)}</h1>${s.caption ? `<p id="${id}-c" class="lead" dir="auto">${esc(s.caption)}</p>` : ''}</div>`,
      tweens: [...(ctx.logo ? [rise(`#${id}-l`, 0.05)] : []), rise(`#${id}-h`, 0.15, 44), ...(s.caption ? [rise(`#${id}-c`, 0.45)] : [])],
    }),
  },

  points: {
    fields: ['heading', 'items', 'prs'],
    check(s, e) { if (!s.heading) e.push('"heading" is required'); listOf(e, s, 'items', 5).forEach((t, i) => fits(e, `items[${i}]`, t, 70)) },
    seconds: (s) => 1 + s.items.reduce((sum, t) => sum + reading(t, 1.1), 0.8),
    draw(id, s) {
      let at = 0.6
      const tweens = [rise(`#${id}-h`, 0.1)]
      const items = s.items.map((t, i) => { tweens.push(rise(`#${id}-i${i}`, at)); at += reading(t, 1.1); return `<li id="${id}-i${i}" dir="auto">${esc(t)}</li>` })
      return { html: `<div class="cover" dir="${side(s.heading)}"><h2 id="${id}-h" class="flow" dir="auto">${esc(s.heading)}</h2><ul class="points">${items.join('')}</ul></div>`, tweens }
    },
  },

  clip: {
    fields: ['src', 'from', 'to', 'speed', 'facts', 'label', 'caption', 'prs'],
    evidence: false,
    check(s, e) { if (!s.src) e.push('"src" is required: a clip made by record.js'); if (s.facts) listOf(e, s, 'facts', 2).forEach((f, i) => { fits(e, `facts[${i}].label`, f.label, 22); fits(e, `facts[${i}].value`, f.value, 18) }); fits(e, 'label', s.label, 30); if (s.label && s.beat) e.push('"label" and "beat" share one place: keep one') },
    seconds: (s, ctx) => ctx.clip(s).seconds,
    draw(id, s, ctx) {
      const clip = ctx.clip(s), tweens = [], named = s.label || s.beat, width = named ? 1460 : 1600, // a named clip leaves room above for its name
        height = Math.round((width * clip.height) / clip.width)
      const says = clip.beats.filter((b) => b.say)
      clip.beats.forEach((b, i) => {
        if (!b.zoom || b.x === undefined) return
        const next = clip.beats[i + 1]?.at ?? clip.seconds
        // Pan so the clicked point moves to the middle, without showing past the picture's edge.
        const shift = (p, size) => -Math.min(Math.max(p * size * b.zoom - size / 2, 0), size * (b.zoom - 1))
        tweens.push([`#${id}-z`, null, { scale: b.zoom, x: shift(b.x, width), y: shift(b.y, height), duration: 0.6, ease: 'power2.inOut' }, b.at + 0.1])
        tweens.push([`#${id}-z`, null, { scale: 1, x: 0, y: 0, duration: 0.5, ease: 'power2.inOut' }, Math.max(b.at + 0.8, next - 0.55)])
      })
      says.forEach((b, i) => {
        tweens.push([`#${id}-c${i}`, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.25 }, b.at])
        if (says[i + 1]) tweens.push([`#${id}-c${i}`, null, { opacity: 0, duration: 0.15 }, says[i + 1].at - 0.15])
      })
      return {
        html: `<div class="window${named ? ' named' : ''}" style="width:${width}px;height:${Math.min(height, 900)}px"><div id="${id}-z" class="zoom">${ctx.video(id, s, 0)}</div></div>${tag(s)}${s.label ? `<p class="beat" dir="auto">${esc(s.label)}</p>` : ''}${s.facts ? `<div class="facts">${s.facts.map((f) => `<div class="${f.tone ?? ''}"><span>${esc(f.label)}</span><b>${esc(f.value)}</b></div>`).join('')}</div>` : ''}<div class="strip">${says.map((b, i) => `<p id="${id}-c${i}" class="say" dir="auto">${b.key ? `<kbd>${esc(keycap(b.key))}</kbd>` : ''}${esc(b.say)}</p>`).join('')}</div>`,
        tweens,
      }
    },
  },

  compare: {
    fields: ['heading', 'before', 'after', 'caption'],
    evidence: false,
    check(s, e) { for (const side of ['before', 'after']) if (!s[side]?.src) e.push(`"${side}" must be {"src": "clip.mp4"}`); if (!s.heading) e.push('"heading" is required') },
    seconds: (s, ctx) => Math.max(ctx.clip(s.before).seconds, ctx.clip(s.after).seconds) + 0.8,
    draw(id, s, ctx) {
      const side = (key, n) => `<figure><figcaption class="${n ? 'good' : 'bad'}">${n ? 'After' : 'Before'}</figcaption><div class="window">${ctx.video(`${id}-${key}`, s[key], n)}</div></figure>`
      return { html: `<h2 id="${id}-h" dir="auto">${esc(s.heading)}</h2><div class="pair" id="${id}-p">${side('before', 0)}${side('after', 1)}</div><div class="strip"><p class="say" dir="auto">${esc(s.caption)}</p></div>`, tweens: [rise(`#${id}-h`, 0.1)] }
    },
  },

  // Two values that should agree, or a value that changed: the cause of most bugs, in one look.
  contrast: {
    fields: ['heading', 'sides', 'verdict'],
    check(s, e) {
      if (!s.heading) e.push('"heading" is required')
      if (s.sides?.length !== 2) e.push('"sides" must be two values to hold against each other')
      s.sides?.forEach((v, i) => { fits(e, `sides[${i}].label`, v.label, 30); fits(e, `sides[${i}].value`, v.value, 12); fits(e, `sides[${i}].note`, v.note, 48) })
      if (!s.verdict) e.push('"verdict" is required: the one sentence the viewer should remember'); fits(e, 'verdict', s.verdict, LIMIT.caption)
    },
    seconds: (s) => 2.6 + s.sides.reduce((n, v) => n + reading(`${v.label} ${v.note ?? ''}`, 1.2), 0) + reading(s.verdict),
    draw(id, s) {
      const tweens = [rise(`#${id}-h`, 0.1)]
      let at = 0.6
      const sides = s.sides.map((v, i) => { tweens.push(rise(`#${id}-s${i}`, at)); at += reading(`${v.label} ${v.note ?? ''}`, 1.2); return `<div id="${id}-s${i}" class="${v.tone ?? ''}"><span dir="auto">${esc(v.label)}</span><b dir="auto">${esc(v.value)}</b><em dir="auto">${esc(v.note)}</em></div>` })
      tweens.push([`#${id}-c0`, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.3 }, at + 0.2])
      return { html: `${tag(s)}<h2 id="${id}-h" dir="auto">${esc(s.heading)}</h2><div class="sides">${sides.join('')}</div><div class="strip"><p id="${id}-c0" class="say ${s.sides.some((v) => v.tone === 'bad') ? 'bad' : ''}" dir="auto">${esc(s.verdict)}</p></div>`, tweens }
    },
  },

  // The same real call on the old and the new code: a screenshot for work that has no screen.
  replay: {
    fields: ['heading', 'call', 'before', 'after', 'caption'],
    check(s, e) {
      if (!s.heading) e.push('"heading" is required')
      if (!s.call) e.push('"call" is required: the request, command or event that was run'); fits(e, 'call', s.call, 80)
      for (const side of ['before', 'after']) {
        if (!s[side]) { e.push(`"${side}" must be {"lines": [...]}`); continue }
        fits(e, `${side}.status`, s[side].status, 30)
        listOf(e, s[side], 'lines', 9).forEach((l, i) => fits(e, `${side}.lines[${i}]`, l?.text ?? l, 44))
      }
    },
    seconds: (s) => 3 + (s.before.lines.length + s.after.lines.length) * 0.45 + reading(s.caption, 0),
    draw(id, s) {
      const tweens = [rise(`#${id}-h`, 0.1), rise(`#${id}-q`, 0.4)]
      let at = 1.1
      const panes = ['before', 'after'].map((side, n) => {
        tweens.push(rise(`#${id}-p${n}`, at)); at += 0.5
        const lines = s[side].lines.map((l, i) => { if (l?.mark) tweens.push([`#${id}-m${n}${i}`, { opacity: 0 }, { opacity: 1, duration: 0.35 }, at + i * 0.2 + 0.6]); return `<li>${l?.mark ? `<i id="${id}-m${n}${i}" class="${n ? 'good' : 'bad'}"></i>` : ''}<code>${esc(l?.text ?? l)}</code></li>` })
        at += s[side].lines.length * 0.45
        return `<div id="${id}-p${n}" class="pane"><header><span class="${n ? 'good' : 'bad'}">${n ? 'After' : 'Before'}</span><b>${esc(s[side].status)}</b></header><ul>${lines.join('')}</ul></div>`
      })
      return { html: `<h2 id="${id}-h" dir="auto">${esc(s.heading)}</h2><p id="${id}-q" class="call"><code>${esc(s.call)}</code></p><div class="panes">${panes.join('')}</div><div class="strip"><p class="say" dir="auto">${esc(s.caption)}</p></div>`, tweens }
    },
  },

  flow: {
    fields: ['heading', 'nodes', 'steps'],
    check(s, e) {
      if (!s.heading) e.push('"heading" is required')
      const nodes = listOf(e, s, 'nodes', 9, 2), ids = nodes.map((n) => n.id), taken = new Map()
      place(nodes).forEach((n) => {
        fits(e, `node ${n.id} label`, n.label, LIMIT.label); fits(e, `node ${n.id} note`, n.note, LIMIT.note)
        if (n.col > 4 || n.row > 2 || n.col < 0 || n.row < 0) e.push(`node ${n.id} is at col ${n.col}, row ${n.row}; the board has cols 0-4 and rows 0-2`)
        const spot = `${n.col},${n.row}`; if (taken.has(spot)) e.push(`nodes ${taken.get(spot)} and ${n.id} share col ${n.col}, row ${n.row}`); taken.set(spot, n.id)
      })
      listOf(e, s, 'steps', 10).forEach((t, i) => {
        for (const end of ['from', 'to']) if (!ids.includes(t[end])) e.push(`steps[${i}].${end} is "${t[end]}"; nodes are ${ids.join(', ')}`)
        fits(e, `steps[${i}].say`, t.say, LIMIT.say); fits(e, `steps[${i}].carry`, t.carry, 18)
        if (t.result && !['ok', 'fail', 'skipped'].includes(t.result)) e.push(`steps[${i}].result must be ok, fail or skipped`)
        if (!t.say && !t.together) e.push(`steps[${i}] needs "say" (or "together": true to run beside the step before it)`)
      })
    },
    seconds: (s) => schedule(s.steps).end + 1.4,
    draw(id, s) {
      const nodes = place(s.nodes), at = Object.fromEntries(nodes.map((n) => [n.id, n])), tweens = [], captions = []
      const cols = Math.max(...nodes.map((n) => n.col)) + 1, rows = Math.max(...nodes.map((n) => n.row)) + 1
      const w = 300, h = 124, gx = cols > 1 ? Math.min(430, (W - 160 - w) / (cols - 1)) : 0, gy = rows > 1 ? Math.min(250, (700 - h - 40) / (rows - 1)) : 0
      const x0 = (W - gx * (cols - 1)) / 2, y0 = (700 - gy * (rows - 1)) / 2
      nodes.forEach((n) => { n.x = x0 + n.col * gx; n.y = y0 + n.row * gy })
      const paths = new Map()
      const route = (a, b) => {
        const key = `${a.id}>${b.id}`
        if (paths.has(key)) return paths.get(key)
        const between = nodes.some((n) => n !== a && n !== b && (a.row === b.row ? n.row === a.row && (n.col - a.col) * (n.col - b.col) < 0 : a.col === b.col && n.col === a.col && (n.row - a.row) * (n.row - b.row) < 0))
        const back = paths.has(`${b.id}>${a.id}`)
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1
        const bend = between ? 210 : back ? 90 : 0 // go around a node in the way, and keep a reply apart from its request
        const mid = { x: (a.x + b.x) / 2 + (dy / len) * bend, y: (a.y + b.y) / 2 - (dx / len) * bend }
        const edge = (n, toward) => { const vx = toward.x - n.x, vy = toward.y - n.y, k = Math.min((w / 2 + 8) / Math.abs(vx || 1e-6), (h / 2 + 8) / Math.abs(vy || 1e-6)); return { x: n.x + vx * k, y: n.y + vy * k } }
        const p = edge(a, mid), q = edge(b, mid)
        const dots = Array.from({ length: 13 }, (_, i) => { const t = i / 12, u = 1 - t; return { x: round(u * u * p.x + 2 * u * t * mid.x + t * t * q.x), y: round(u * u * p.y + 2 * u * t * mid.y + t * t * q.y) } })
        const made = { n: paths.size, d: `M${round(p.x)} ${round(p.y)} Q${round(mid.x)} ${round(mid.y)} ${round(q.x)} ${round(q.y)}`, dots }
        paths.set(key, made)
        return made
      }
      let tokens = '', marks = ''
      const plan = schedule(s.steps)
      s.steps.forEach((t, i) => {
        const { start, travel } = plan.times[i], b = at[t.to], self = t.from === t.to
        const tone = t.result === 'fail' ? 'bad' : t.result === 'skipped' ? 'dim' : t.result === 'ok' ? 'good' : 'plain'
        const color = tone === 'dim' ? 'var(--muted)' : shade(tone)
        if (t.say) captions.push({ text: t.say, at: start, tone: tone === 'bad' ? 'bad' : '' })
        if (!self) {
          const path = route(at[t.from], b)
          // A named parcel is easier to follow than a dot: the viewer sees the same order, event or job move on.
          const wide = t.carry ? String(t.carry).length * 15 + 36 : 0
          tokens += `<g id="${id}-t${i}" opacity="0">${t.carry ? `<rect x="${-wide / 2}" y="-26" width="${wide}" height="52" rx="26" fill="${color}"/><text y="9" class="inside">${esc(t.carry)}</text>` : `<circle r="13" fill="${color}"/>`}</g>`
          tweens.push([`#${id}-e${path.n}`, null, { stroke: color, duration: 0.2 }, start])
          tweens.push([`#${id}-t${i}`, null, { opacity: 1, duration: 0.05 }, start])
          tweens.push([`#${id}-t${i}`, { x: path.dots[0].x, y: path.dots[0].y }, { keyframes: path.dots.slice(1).map((d) => ({ x: d.x, y: d.y, duration: travel / 12, ease: 'none' })) }, start])
          tweens.push([`#${id}-t${i}`, null, { opacity: 0, duration: 0.15 }, start + travel])
        }
        const land = start + (self ? 0.2 : travel)
        tweens.push([`#${id}-n${t.to}`, null, { stroke: color, attr: { 'stroke-width': tone === 'plain' ? 3 : 6 }, duration: 0.2 }, land])
        if (tone !== 'plain') {
          // The newest result covers an older one on the same node.
          marks += `<g id="${id}-m${i}" opacity="0"><circle cx="${b.x + w / 2 - 6}" cy="${b.y - h / 2 + 6}" r="25" fill="${color}"/><path d="${{ good: 'M-10 1l7 7 13-15', bad: 'M-9-9l18 18M9-9l-18 18', dim: 'M-10 0h20' }[tone]}" transform="translate(${b.x + w / 2 - 6} ${b.y - h / 2 + 6})" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`
          tweens.push([`#${id}-m${i}`, null, { opacity: 1, duration: 0.2 }, land])
        }
      })
      const lines = [...paths.values()].map((p) => `<path id="${id}-e${p.n}" d="${p.d}" fill="none" stroke="var(--line)" stroke-width="4" marker-end="url(#${id}-arrow)"/>`).join('')
      const boxes = nodes.map((n) => `<g><rect id="${id}-n${n.id}" x="${n.x - w / 2}" y="${n.y - h / 2}" width="${w}" height="${h}" rx="16" fill="var(--card)" stroke="var(--line)" stroke-width="3"/><text x="${n.x}" y="${n.y + (n.note ? -8 : 10)}" class="node">${esc(n.label)}</text>${n.note ? `<text x="${n.x}" y="${n.y + 32}" class="note">${esc(n.note)}</text>` : ''}</g>`).join('')
      const arrow = `<marker id="${id}-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker>`
      return diagram(id, s, arrow + fill(lines + boxes + tokens + marks, gx * (cols - 1) + w, gy * (rows - 1) + h), captions, tweens)
    },
  },

  bars: {
    fields: ['heading', 'unit', 'items', 'caption'],
    check(s, e) {
      if (!s.heading) e.push('"heading" is required')
      listOf(e, s, 'items', 4).forEach((b, i) => { fits(e, `items[${i}].label`, b.label, 34); for (const k of ['before', 'after']) if (typeof b[k] !== 'number') e.push(`items[${i}].${k} must be a measured number`) })
      if (s.unit === undefined) e.push('"unit" is required, such as "ms"')
    },
    seconds: (s) => 2.2 + s.items.length * 1.7 + reading(s.caption, 0),
    draw(id, s) {
      const top = Math.max(...s.items.flatMap((b) => [b.before, b.after])) || 1, row = Math.min(200, 660 / s.items.length), y0 = (700 - row * s.items.length) / 2, tweens = []
      const svg = s.items.map((b, i) => {
        const y = y0 + i * row, start = 0.7 + i * 1.7
        return `<text x="560" y="${y + row / 2 + 10}" class="side">${esc(b.label)}</text>` + ['before', 'after'].map((k, n) => {
          const w = Math.max(6, (b[k] / top) * 960), by = y + row / 2 - 58 + n * 62
          tweens.push([`#${id}-b${i}${n}`, { attr: { width: 0 } }, { attr: { width: round(w) }, duration: 0.8, ease: 'power2.out' }, start + n * 0.6], [`#${id}-v${i}${n}`, { opacity: 0 }, { opacity: 1, duration: 0.25 }, start + n * 0.6 + 0.6])
          return `<rect id="${id}-b${i}${n}" x="600" y="${by}" width="${round(w)}" height="54" rx="8" fill="${n ? 'var(--good)' : 'var(--old)'}"/><text id="${id}-v${i}${n}" x="${620 + w}" y="${by + 38}" class="value">${b[k].toLocaleString('en-US')} ${esc(s.unit)}</text>`
        }).join('')
      }).join('') + `<g class="key"><rect x="600" y="4" width="26" height="26" rx="5" fill="var(--old)"/><text x="638" y="27">Before</text><rect x="770" y="4" width="26" height="26" rx="5" fill="var(--good)"/><text x="808" y="27">After</text></g>`
      return diagram(id, s, svg, s.caption ? [{ text: s.caption, at: 1.2 + s.items.length * 1.7 }] : [], tweens)
    },
  },

  lanes: {
    fields: ['heading', 'lanes', 'events'],
    check(s, e) {
      if (!s.heading) e.push('"heading" is required')
      const ids = listOf(e, s, 'lanes', 4).map((l) => l.id)
      listOf(e, s, 'events', 8).forEach((v, i) => {
        if (!ids.includes(v.lane)) e.push(`events[${i}].lane is "${v.lane}"; lanes are ${ids.join(', ')}`)
        if (typeof v.at !== 'number' || typeof v.to !== 'number' || v.to <= v.at) e.push(`events[${i}] needs numbers "at" < "to"`)
        fits(e, `events[${i}].label`, v.label, LIMIT.block); fits(e, `events[${i}].say`, v.say, LIMIT.say)
      })
    },
    seconds: (s) => lanePlan(s).end + 1.6,
    draw(id, s) {
      const plan = lanePlan(s), last = Math.max(...s.events.map((v) => v.to)), x = (t) => 330 + (t / last) * 1500, row = Math.min(190, 620 / s.lanes.length), y0 = (700 - row * s.lanes.length) / 2, tweens = [], captions = []
      const rails = s.lanes.map((l, i) => `<text x="290" y="${y0 + row * (i + 0.5) + 10}" class="side">${esc(l.label)}</text><line x1="330" x2="1830" y1="${y0 + row * (i + 0.5)}" y2="${y0 + row * (i + 0.5)}" stroke="var(--line)" stroke-width="3"/>`).join('')
      const blocks = plan.order.map(({ v, start, long }, i) => {
        const y = y0 + row * (s.lanes.findIndex((l) => l.id === v.lane) + 0.5), w = x(v.to) - x(v.at), inside = String(v.label ?? '').length * 15 < w - 16
        tweens.push([`#${id}-b${i}`, { attr: { width: 0 } }, { attr: { width: round(w) }, duration: long, ease: 'none' }, start], [`#${id}-l${i}`, { opacity: 0 }, { opacity: 1, duration: 0.2 }, start + 0.1])
        if (v.say) captions.push({ text: v.say, at: start, tone: v.tone === 'bad' ? 'bad' : '' })
        return `<rect id="${id}-b${i}" x="${round(x(v.at))}" y="${y - 38}" width="${round(w)}" height="76" rx="10" fill="${shade(v.tone)}"/><text id="${id}-l${i}" x="${round(inside ? x(v.at) + w / 2 : Math.min(x(v.at) + w / 2, 1780))}" y="${inside ? y + 9 : y - 52}" class="${inside ? 'inside' : 'above'}">${esc(v.label)}</text>`
      }).join('')
      return diagram(id, s, rails + blocks, captions, tweens)
    },
  },

  matrix: {
    fields: ['heading', 'columns', 'rows', 'caption'],
    check(s, e) {
      if (!s.heading) e.push('"heading" is required')
      const cols = listOf(e, s, 'columns', 5); cols.forEach((c, i) => fits(e, `columns[${i}]`, c, LIMIT.cell))
      listOf(e, s, 'rows', 6).forEach((r, i) => {
        fits(e, `rows[${i}].label`, r.label, LIMIT.row)
        if (r.cells?.length !== cols.length) e.push(`rows[${i}].cells needs ${cols.length} values, one per column`)
        r.cells?.forEach((c, j) => fits(e, `rows[${i}].cells[${j}]`, c?.now ?? c, LIMIT.cell))
      })
    },
    seconds: (s) => 3 + s.rows.flatMap((r) => r.cells).filter((c) => c?.was !== undefined).length * 0.9 + reading(s.caption, 0),
    draw(id, s) {
      const cw = 1340 / s.columns.length, rh = Math.min(104, 610 / s.rows.length), y0 = (700 - rh * s.rows.length - 60) / 2 + 60, tweens = []
      let at = 1.6
      const show = (v, x, y, key, hidden) => { const t = String(v), yes = /^(yes|no)$/i.test(t); return `<text id="${key}" x="${x}" y="${y}" class="cell" style="fill:${/^yes$/i.test(t) ? 'var(--good)' : /^no$/i.test(t) ? 'var(--bad)' : 'var(--ink)'}"${hidden ? ' opacity="0"' : ''}>${yes ? (t.toLowerCase() === 'yes' ? '✓' : '✕') : esc(t)}</text>` }
      const head = s.columns.map((c, j) => `<text x="${480 + cw * (j + 0.5)}" y="${y0 - 24}" class="col">${esc(c)}</text>`).join('')
      const body = s.rows.map((r, i) => {
        const y = y0 + rh * i
        return `<line x1="100" x2="1820" y1="${y}" y2="${y}" stroke="var(--line)" stroke-width="2"/><text x="100" y="${y + rh / 2 + 11}" class="rowname">${esc(r.label)}</text>` + r.cells.map((c, j) => {
          const x = 480 + cw * (j + 0.5), ty = y + rh / 2 + 12, key = `${id}-r${i}${j}`
          if (c?.was === undefined) return show(c?.now ?? c, x, ty, key)
          tweens.push([`#${key}h`, null, { attr: { 'fill-opacity': 0.16 }, duration: 0.3 }, at], [`#${key}w`, null, { opacity: 0, duration: 0.2 }, at + 0.25], [`#${key}n`, null, { opacity: 1, duration: 0.3 }, at + 0.45]); at += 0.9
          return `<rect id="${key}h" x="${480 + cw * j + 8}" y="${y + 8}" width="${cw - 16}" height="${rh - 16}" rx="10" fill="var(--accent)" fill-opacity="0"/>` + show(c.was, x, ty, `${key}w`) + show(c.now, x, ty, `${key}n`, true)
        }).join('')
      }).join('')
      return diagram(id, s, head + body, s.caption ? [{ text: s.caption, at: 0.8 }] : [], tweens)
    },
  },

  schema: {
    fields: ['heading', 'tables', 'links', 'caption'],
    check(s, e) {
      if (!s.heading) e.push('"heading" is required')
      const names = listOf(e, s, 'tables', 4).map((t, i) => { fits(e, `tables[${i}].name`, t.name, 24); listOf(e, t, 'columns', 7).forEach((c) => { fits(e, `${t.name}.${c.name}`, `${c.name} ${c.type ?? ''}`, 28); if (c.change && !['added', 'removed', 'changed'].includes(c.change)) e.push(`${t.name}.${c.name} change must be added, removed or changed`) }); return t.name })
      for (const [i, l] of (s.links ?? []).entries()) for (const k of ['from', 'to']) if (!names.includes(l[k])) e.push(`links[${i}].${k} is "${l[k]}"; tables are ${names.join(', ')}`)
    },
    seconds: (s) => 3 + s.tables.flatMap((t) => t.columns).filter((c) => c.change).length * 0.8 + reading(s.caption, 0),
    draw(id, s) {
      const w = 390, gap = s.tables.length > 1 ? Math.min(150, (1720 - w * s.tables.length) / (s.tables.length - 1)) : 0, x0 = (W - w * s.tables.length - gap * (s.tables.length - 1)) / 2, tweens = []
      let at = 1.2
      const box = s.tables.map((t, i) => ({ t, x: x0 + i * (w + gap), h: 78 + t.columns.length * 62 })); box.forEach((b) => { b.y = (700 - b.h) / 2 })
      const links = (s.links ?? []).map((l, i) => {
        const [a, b] = [box.find((k) => k.t.name === l.from), box.find((k) => k.t.name === l.to)].sort((p, q) => p.x - q.x), lift = box.indexOf(b) - box.indexOf(a) > 1
        if (l.change) tweens.push([`#${id}-k${i}`, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 1])
        const d = lift ? `M${a.x + w / 2} ${a.y} C${a.x + w / 2} ${Math.min(a.y, b.y) - 90} ${b.x + w / 2} ${Math.min(a.y, b.y) - 90} ${b.x + w / 2} ${b.y}` : `M${a.x + w} ${a.y + 39} L${b.x} ${b.y + 39}`
        return `<path id="${id}-k${i}" d="${d}" fill="none" stroke="${l.change ? 'var(--good)' : 'var(--line)'}" stroke-width="5"/>`
      }).join('')
      const tables = box.map(({ t, x, y, h }, i) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="var(--card)" stroke="var(--line)" stroke-width="3"/><text x="${x + 24}" y="${y + 50}" class="table">${esc(t.name)}</text><line x1="${x}" x2="${x + w}" y1="${y + 74}" y2="${y + 74}" stroke="var(--line)" stroke-width="3"/>` + t.columns.map((c, j) => {
        const cy = y + 78 + j * 62, key = `${id}-c${i}${j}x`, color = c.change === 'removed' ? 'var(--bad)' : c.change === 'added' ? 'var(--good)' : 'var(--accent)'
        if (c.change) { tweens.push([`#${key}`, { attr: { 'fill-opacity': 0 } }, { attr: { 'fill-opacity': 0.17 }, duration: 0.35 }, at]); if (c.change === 'added') tweens.push([`#${key}t`, { opacity: 0 }, { opacity: 1, duration: 0.35 }, at]); if (c.change === 'removed') tweens.push([`#${key}s`, { attr: { x2: x + 24 } }, { attr: { x2: x + w - 24 }, duration: 0.4 }, at]); at += 0.8 }
        return (c.change ? `<rect id="${key}" x="${x + 6}" y="${cy + 3}" width="${w - 12}" height="54" rx="8" fill="${color}" fill-opacity="0"/>` : '') + `<g id="${key}t"><text x="${x + 24}" y="${cy + 41}" class="field">${esc(c.name)}</text><text x="${x + w - 24}" y="${cy + 41}" class="type">${esc(c.type)}</text></g>` + (c.change === 'removed' ? `<line id="${key}s" x1="${x + 24}" x2="${x + w - 24}" y1="${cy + 31}" y2="${cy + 31}" stroke="var(--bad)" stroke-width="4"/>` : '')
      }).join('')).join('')
      return diagram(id, s, fill(links + tables, w * s.tables.length + gap * (s.tables.length - 1), Math.max(...box.map((b) => b.h))), s.caption ? [{ text: s.caption, at: 0.8 }] : [], tweens)
    },
  },
}

/** Nodes without a position line up left to right. */
const place = (nodes) => nodes.map((n, i) => ({ ...n, col: n.col ?? i, row: n.row ?? 0 }))

function schedule(steps) {
  const times = [], travel = steps.some((t) => t.carry) ? 1.1 : 0.7 // a name needs longer to read on the move
  let start = 0.7, next = 0.7
  steps.forEach((t) => {
    if (!t.together) start = next
    times.push({ start, travel })
    next = Math.max(next, start + travel + reading(t.say, 0.6) - 0.3)
  })
  return { times, end: next }
}

/** Events play in time order, each given long enough to read. */
function lanePlan(s) {
  let start = 0.7
  const order = [...s.events].sort((a, b) => a.at - b.at).map((v) => { const long = Math.max(0.5, Math.min(1.4, reading(v.say ?? v.label, 0.5) * 0.6)), item = { v, start: round(start), long }; start += Math.max(long, reading(v.say ?? v.label, 0.9)); return item })
  return { order, end: start }
}

module.exports = { scenes, LIMIT, fits }
