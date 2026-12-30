/** A headless Chrome of our own, driven over its DevTools connection. */
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))

async function connect(url) {
  const ws = new WebSocket(url)
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(Error('could not reach Chrome')) })
  let id = 0
  const waiting = new Map(), on = {}
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (!m.id) return on[m.method]?.(m.params)
    const [ok, no] = waiting.get(m.id); waiting.delete(m.id)
    m.error ? no(Error(m.error.message)) : ok(m.result)
  }
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })) })
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  return { send, js, on }
}

const start = (browser, profile, width, height) => spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' })

/** Waits for the Chrome started on this profile, then returns its page. */
async function attach(profile) {
  const portFile = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 80 && !fs.existsSync(portFile); i++) await sleep(125)
  if (!fs.existsSync(portFile)) throw Error('Chrome did not start')
  await sleep(100)
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim()
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  return connect(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl)
}

module.exports = { start, attach, sleep }
