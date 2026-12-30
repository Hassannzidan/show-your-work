/**
 * The brand intro: a logo cut into its own pieces, set moving in one of a few styles, then a curtain up on the first scene.
 * draw() returns html plus tweens [selector, fromVars, toVars, at], like the scenes do.
 */
const W = 1920, H = 1080
const EXIT = 0.6 // the curtain; the first scene starts under it
const TAGLINE = 40
const round = (n) => Math.round(n * 1000) / 1000
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
/** The same spread on every render: a renderer that draws frames out of order cannot use random numbers. */
const spread = (i, salt = 0) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x) }

/** Each style moves the pieces in and says when the logo is whole. */
const STYLES = {
  assemble: {
    mood: 'pieces fly in from every side and click together: energetic, technical',
    move(id, pieces, colours) {
      const tweens = [], each = Math.min(0.1, 0.5 / pieces.length), landed = round(0.1 + each * (pieces.length - 1) + 0.85)
      pieces.forEach((p, i) => {
        const angle = i * 2.4 + 0.6, at = round(0.1 + i * each)
        tweens.push([`#${id}-p${i}`, { x: round(Math.cos(angle) * 1150), y: round(Math.sin(angle) * 750), rotation: i % 2 ? 160 : -160, scale: 0.4, opacity: 0 }, { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, duration: 0.85, ease: 'back.out(1.25)' }, at])
      })
      const hit = round(landed - 0.2)
      tweens.push([`#${id}-logo`, null, { scale: 1.07, duration: 0.12, ease: 'power2.out' }, hit], [`#${id}-logo`, null, { scale: 1, duration: 0.45, ease: 'elastic.out(1, 0.5)' }, round(hit + 0.12)])
      tweens.push([`#${id}-ring`, { scale: 0.2, opacity: 0 }, { opacity: 0.9, duration: 0.04 }, hit], [`#${id}-ring`, null, { scale: 1, opacity: 0, duration: 0.76, ease: 'power2.out' }, round(hit + 0.04)]) // hidden until the pieces meet
      return { tweens, landed, hit, extra: `<i id="${id}-ring" class="ring" style="border-color:${colours[0]}"></i>`, sparks: 18 }
    },
  },
  drop: {
    mood: 'pieces fall in one by one and bounce: playful, friendly',
    move(id, pieces, colours) {
      const tweens = [], each = Math.min(0.13, 0.7 / pieces.length), landed = round(0.1 + each * (pieces.length - 1) + 0.95)
      pieces.forEach((p, i) => {
        const at = round(0.1 + i * each), touch = round(at + 0.95 / 2.75) // where bounce.out first meets the floor
        tweens.push([`#${id}-p${i}`, { y: -900, rotation: (spread(i) - 0.5) * 50, opacity: 1 }, { y: 0, rotation: 0, duration: 0.95, ease: 'bounce.out' }, at])
        tweens.push([`#${id}-q${i}`, { scaleX: 1, scaleY: 1 }, { scaleX: 1.12, scaleY: 0.78, duration: 0.07, ease: 'power1.out' }, touch], [`#${id}-q${i}`, null, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.45)' }, round(touch + 0.07)])
      })
      return { tweens, landed, hit: round(0.1 + each * (pieces.length - 1) + 0.35), extra: '', sparks: 14 }
    },
  },
  sweep: {
    mood: 'bands of the brand colours wipe the logo into view: calm, polished',
    move(id, pieces, colours, box) {
      const tweens = [], bands = [0, 1, 2].map((i) => `<i id="${id}-b${i}" class="band" style="background:${colours[i % colours.length]}"></i>`)
      const from = -850, to = 2200, over = { duration: 1.15, ease: 'power2.inOut' }
      bands.forEach((_, i) => tweens.push([`#${id}-b${i}`, { x: from }, { x: to, ...over }, round(0.05 + (2 - i) * 0.13)]))
      // The logo's edge rides under the middle of the last band, so it comes out of the colour.
      const edge = (x) => `inset(-200px ${round(box.left + box.width - x - 260)}px -200px -200px)`
      tweens.push([`#${id}-logo`, { clipPath: edge(from) }, { clipPath: edge(to), ...over }, 0.31])
      return { tweens, landed: 1.3, extra: bands.join(''), sparks: 0 }
    },
  },
}

/** The pieces' box on screen: as large as the room allows, a little above the middle when a tagline follows. */
function place(logo, tagline) {
  const scale = Math.min(1120 / logo.width, 430 / logo.height), width = logo.width * scale, height = logo.height * scale
  return { scale, width: round(width), height: round(height), left: round((W - width) / 2), top: round((H - height) / 2 - (tagline ? 70 : 0)) }
}

function timing(spec, logo) {
  const { landed } = STYLES[spec.style].move('x', logo.pieces, ['#000'], place(logo, spec.tagline))
  const read = spec.tagline ? 0.35 + Math.max(1, spec.tagline.length / 17) : 0.7
  return { landed, seconds: round(Math.ceil((landed + read + EXIT) * 30) / 30) }
}

function draw(id, spec, logo, brand) {
  const { landed, seconds } = timing(spec, logo)
  const stage = { light: brand.background, accent: brand.accent, dark: brand.ink }[spec.on]
  // Sparks and bands in the stage's own colour would not be seen.
  const colours = [...new Set([...logo.colours, brand.accent, brand.ink, brand.background].map((c) => c.toLowerCase()))].filter((c) => distance(c, stage) > 90).slice(0, 4)
  const box = place(logo, spec.tagline), { tweens, extra, sparks, hit } = STYLES[spec.style].move(id, logo.pieces, colours, box)

  const pieces = logo.pieces.map((p, i) => `<span id="${id}-p${i}" style="left:${round(p.x * box.scale)}px;top:${round(p.y * box.scale)}px;width:${round(p.w * box.scale)}px;height:${round(p.h * box.scale)}px"><img id="${id}-q${i}" src="${p.src}"></span>`)
  // The brand's own largest shape, huge and faint, instead of a stock background.
  const mark = logo.pieces.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a)), big = Math.max(1500 / mark.w, 1300 / mark.h)
  const motif = `<img id="${id}-m" class="motif" src="${mark.src}" style="width:${round(mark.w * big)}px;left:${round(W / 2 - (mark.w * big) / 2 + 330)}px;top:${round(H / 2 - (mark.h * big) / 2)}px">`
  tweens.push([`#${id}-m`, { scale: 1, rotation: -7 }, { scale: 1.12, rotation: 0, duration: seconds, ease: 'none' }, 0])

  let dots = ''
  for (let i = 0; i < sparks; i++) {
    const angle = (i / sparks) * Math.PI * 2 + spread(i) * 0.3, size = Math.round(14 + spread(i, 1) * 24)
    dots += `<i id="${id}-d${i}" class="spark" style="width:${size}px;height:${size}px;background:${colours[i % colours.length]};border-radius:${i % 3 ? '50%' : '5px'};left:${W / 2 - size / 2}px;top:${round(box.top + box.height / 2 - size / 2)}px"></i>`
    const reach = 0.75 + spread(i, 2) * 0.6
    tweens.push([`#${id}-d${i}`, { x: round(Math.cos(angle) * box.width * 0.3), y: round(Math.sin(angle) * box.height * 0.3), scale: 0, opacity: 1 }, { x: round(Math.cos(angle) * (box.width / 2 + 130) * reach), y: round(Math.sin(angle) * (box.height / 2 + 170) * reach), scale: 1, rotation: 200, duration: 0.55, ease: 'power3.out' }, hit], [`#${id}-d${i}`, null, { scale: 0, duration: 0.35, ease: 'power2.in' }, round(hit + 0.5)])
  }

  let tagline = ''
  if (spec.tagline) {
    const words = spec.tagline.split(/\s+/)
    tagline = `<p class="tagline" dir="auto" style="top:${round(box.top + box.height + 62)}px;color:${ink(stage)}">${words.map((w, i) => `<span id="${id}-w${i}">${esc(w)}</span>`).join(' ')}</p>`
    words.forEach((_, i) => tweens.push([`#${id}-w${i}`, { opacity: 0, y: 36 }, { opacity: 1, y: 0, duration: 0.4, ease: 'back.out(1.6)' }, round(landed - 0.15 + i * Math.min(0.08, 0.4 / words.length))]))
  }
  const curtain = distance(brand.accent, stage) > 90 ? brand.accent : brand.ink
  tweens.push([`#${id}-stage`, null, { yPercent: -102, duration: 0.45, ease: 'power3.inOut' }, round(seconds - EXIT)], [`#${id}-curtain`, null, { yPercent: -102, duration: 0.45, ease: 'power3.inOut' }, round(seconds - EXIT + 0.13)])
  return {
    seconds, tweens, moments: [round(landed * 0.45), round(hit ? hit + 0.15 : landed * 0.62), round(seconds - EXIT - 0.05)],
    html: `<div class="curtain" id="${id}-curtain" style="background:${curtain}"></div><div class="stage" id="${id}-stage" style="background:${stage}">${motif}${extra}${dots}<div class="mark" id="${id}-logo" style="left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px">${pieces.join('')}</div>${tagline}</div>`,
  }
}

const rgb = (hex) => { const h = hex.replace('#', ''), full = h.length === 3 ? [...h].map((c) => c + c).join('') : h; return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) }
const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]))
const luminance = (hex) => { const [r, g, b] = rgb(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
const ink = (stage) => (contrast('#ffffff', stage) > contrast('#17202c', stage) ? '#ffffff' : '#17202c')

/** The stage on which the hardest-to-see of the logo's main colours is seen best. */
function stages(logo, brand) {
  return Object.entries({ light: brand.background, accent: brand.accent, dark: brand.ink })
    .map(([on, colour]) => ({ on, contrast: Math.min(...logo.colours.map((c) => contrast(c, colour))) })).sort((a, b) => b.contrast - a.contrast)
}

const CSS = `.t-intro { z-index: 9; overflow: hidden } .stage, .curtain { position: absolute; inset: 0; overflow: hidden } .motif { position: absolute; opacity: .07 }
.mark, .mark span, .spark, .ring, .band { position: absolute } .mark img { display: block; width: 100%; height: 100%; transform-origin: 50% 100% }
.ring { left: 260px; top: -210px; width: 1400px; height: 1400px; border: 26px solid; border-radius: 50% } .band { left: 0; top: -100px; width: 520px; height: 1280px; z-index: 2; transform: skewX(-14deg) }
.tagline { position: absolute; left: 100px; right: 100px; text-align: center; font: 600 58px Cairo, Brand, Inter, sans-serif } .tagline span { display: inline-block }`

module.exports = { STYLES, EXIT, TAGLINE, CSS, draw, stages, timing }
