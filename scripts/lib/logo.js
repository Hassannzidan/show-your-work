/**
 * Reads logos the way an eye does: draws each one in Chrome, then cuts it where the shapes do not touch.
 * Working from pixels makes a PNG, a one-path SVG and a name set in a font all come apart the same way.
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { pathToFileURL } = require('url')
const env = require('./env')
const { start, attach, sleep } = require('./browser')

const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' }
const dataUrl = (file) => `data:${MIME[path.extname(file).toLowerCase()] ?? env.fail(`${file}: use ${Object.keys(MIME).join(', ')}`)};base64,${fs.readFileSync(file).toString('base64')}`

/** Opens the page, waits for its `done` promise, and returns that value, or a picture of the page. */
async function chrome(html, [width, height], picture) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syw-logo-')), file = path.join(dir, 'page.html')
  fs.writeFileSync(file, html)
  const proc = start(env.chrome() ?? env.fail('something is missing: run doctor.js'), dir, width, height)
  try {
    const page = await attach(dir)
    await page.send('Page.enable')
    const loaded = new Promise((ok) => { page.on['Page.loadEventFired'] = ok })
    await page.send('Page.navigate', { url: pathToFileURL(file).href })
    await loaded
    const value = await page.js('done')
    if (picture) fs.writeFileSync(picture, Buffer.from((await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } })).data, 'base64'))
    return value
  } finally {
    proc.kill(); await sleep(300)
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} // Windows may hold the profile a moment longer
  }
}

/** Runs in the page. */
async function cut(item, most) {
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
  let canvas, ctx
  if (item.src) {
    const img = new Image()
    img.src = item.src
    await img.decode()
    const k = Math.min(1400 / img.naturalWidth, 900 / img.naturalHeight)
    canvas = make(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k)); ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  } else {
    const font = '800 220px Cairo, Brand, Inter, sans-serif'
    await Promise.all([...document.fonts].map((f) => f.load()))
    ctx = make(1, 1).getContext('2d'); ctx.font = font
    canvas = make(Math.ceil(ctx.measureText(item.text).width) + 80, 420); ctx = canvas.getContext('2d')
    Object.assign(ctx, { font, fillStyle: item.colour, textBaseline: 'middle', textAlign: 'center' }); ctx.fillText(item.text, canvas.width / 2, 210)
  }
  const { width: W, height: H } = canvas, image = ctx.getImageData(0, 0, W, H), d = image.data
  // A logo saved on a plain background: that colour is not part of it.
  const corner = [0, W - 1, (H - 1) * W, H * W - 1].map((i) => [...d.slice(i * 4, i * 4 + 4)])
  const plain = corner.every((c) => c[3] > 250 && Math.hypot(...[0, 1, 2].map((k) => c[k] - corner[0][k])) < 12)
  if (plain) for (let i = 0; i < d.length; i += 4) { const far = Math.hypot(d[i] - corner[0][0], d[i + 1] - corner[0][1], d[i + 2] - corner[0][2]); d[i + 3] = Math.min(255, Math.max(0, (far - 24) * 5)) }

  const label = new Int32Array(W * H), stack = new Int32Array(W * H)
  let found = []
  for (let start = 0; start < W * H; start++) {
    if (label[start] || d[start * 4 + 3] < 10) continue
    const n = found.length + 1, box = { ids: [n], area: 0, x: W, y: H, r: 0, b: 0 }
    let top = 0; stack[top++] = start; label[start] = n
    while (top) {
      const p = stack[--top], x = p % W, y = (p - x) / W
      box.area++; box.x = Math.min(box.x, x); box.y = Math.min(box.y, y); box.r = Math.max(box.r, x); box.b = Math.max(box.b, y)
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
        const nx = x + dx, ny = y + dy, q = ny * W + nx
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && !label[q] && d[q * 4 + 3] >= 10) { label[q] = n; stack[top++] = q }
      }
    }
    found.push(box)
  }
  found = found.filter((f) => f.area > 12)
  if (!found.length) return { error: 'nothing visible in it' }
  const join = (a, b) => { a.ids.push(...b.ids); a.area += b.area; a.x = Math.min(a.x, b.x); a.y = Math.min(a.y, b.y); a.r = Math.max(a.r, b.r); a.b = Math.max(a.b, b.b); found.splice(found.indexOf(b), 1) }
  const gap = (a, b) => Math.hypot(Math.max(0, a.x - b.r, b.x - a.r), Math.max(0, a.y - b.b, b.y - a.b)) + Math.abs(a.x + a.r - b.x - b.r) / 1000
  // Dots, accents and small print travel with the shape they belong to.
  const biggest = Math.max(...found.map((f) => f.area))
  for (;;) {
    const small = found.reduce((a, b) => (b.area < a.area ? b : a))
    if (found.length < 2 || (small.area > biggest * 0.04 && found.length <= most)) break
    const others = found.filter((f) => f !== small)
    join(others.reduce((a, b) => (gap(small, b) < gap(small, a) ? b : a)), small)
  }
  for (const inner of [...found].sort((a, b) => a.area - b.area)) { const outer = found.find((f) => f !== inner && f.x <= inner.x && f.y <= inner.y && f.r >= inner.r && f.b >= inner.b); if (outer) join(outer, inner) }
  found.sort((a, b) => a.x - b.x || a.y - b.y)
  if (/[\u0590-\u08ff]/.test(item.text ?? '')) found.reverse() // the pieces arrive in reading order

  const left = Math.min(...found.map((f) => f.x)), up = Math.min(...found.map((f) => f.y))
  const pieces = found.map((f) => {
    const w = f.r - f.x + 1, h = f.b - f.y + 1, c = make(w, h), out = new ImageData(w, h), mine = new Set(f.ids)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y + f.y) * W + x + f.x; if (mine.has(label[p])) out.data.set(d.subarray(p * 4, p * 4 + 4), (y * w + x) * 4) }
    c.getContext('2d').putImageData(out, 0, 0)
    return { x: f.x - left, y: f.y - up, w, h, src: c.toDataURL() }
  })
  const seen = new Map()
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const k = (d[i] >> 5) + '.' + (d[i + 1] >> 5) + '.' + (d[i + 2] >> 5), s = seen.get(k) ?? [0, 0, 0, 0]; s[0]++; s[1] += d[i]; s[2] += d[i + 1]; s[3] += d[i + 2]; seen.set(k, s) }
  const total = [...seen.values()].reduce((n, s) => n + s[0], 0), colours = []
  for (const s of [...seen.values()].sort((a, b) => b[0] - a[0])) {
    const c = s.slice(1).map((v) => Math.round(v / s[0]))
    if (s[0] > total * 0.04 && colours.length < 3 && colours.every((o) => Math.hypot(...o.map((v, i) => v - c[i])) > 60)) colours.push(c)
  }
  return { width: Math.max(...found.map((f) => f.r)) - left + 1, height: Math.max(...found.map((f) => f.b)) - up + 1, colours: colours.map((c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')), pieces }
}

const face = (name, file, range = '') => (file ? `@font-face { font-family: ${name}; src: url(${dataUrl(file)}); font-weight: 100 1000;${range} }` : '')
/** items: {file} or {text, colour}. Returns each one's size, main colours and pieces, or {error}. */
async function read(items, { font, most = 14 } = {}) {
  const fonts = items.some((i) => i.text) ? face('Brand', font) + face('Cairo', path.join(env.modules(), '@fontsource-variable/cairo/files/cairo-arabic-wght-normal.woff2'), ' unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFC;') + face('Inter', path.join(env.modules(), '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')) : ''
  const list = JSON.stringify(items.map((i) => (i.file ? { src: dataUrl(i.file) } : i))).replace(/</g, '\\u003c')
  return chrome(`<!doctype html><meta charset="utf-8"><style>${fonts}</style><script>${cut}
const done = (async () => { const all = []; for (const item of ${list}) all.push(await cut(item, ${most}).catch((e) => ({ error: String(e.message ?? e) }))); return all })()</script>`, [800, 600])
}

/** One picture of every candidate, on light and on dark, so choosing costs one look. */
function sheet(files, out) {
  const cell = (i, dark) => `<div style="background:${dark ? '#17202c' : '#fff'}"><img src="${i}"></div>`
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:600 17px sans-serif;background:#dfe4ec}section{display:flex;align-items:center;height:110px;margin:6px}b{width:36px;text-align:center}section div{width:290px;height:110px;display:grid;place-items:center}img{max-width:250px;max-height:90px}</style>${files.map(dataUrl).map((i, n) => `<section><b>${n + 1}</b>${cell(i, 0)}${cell(i, 1)}</section>`).join('')}<script>const done = Promise.all([...document.images].map((i) => i.decode().catch(() => {}))).then(() => 1)</script>`
  return chrome(html, [640, files.length * 116 + 12], out)
}

module.exports = { read, sheet, dataUrl }
