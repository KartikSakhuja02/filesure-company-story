import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** An installed Chrome or Edge. Set BROWSER_PATH to use another Chromium browser. */
export const browserPath = [
  process.env.BROWSER_PATH,
  ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].flatMap((d) => (d ? [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')] : [])),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
].find((p) => p && existsSync(p))

export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
export async function until<T>(what: string, check: () => T | Promise<T>, ms = 15_000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; Date.now() < end; await pause(40)) {
    const value = await Promise.resolve().then(check).catch(() => null)
    if (value) return value
  }
  throw new Error(`Timed out waiting for ${what}`)
}

type Reply = { result?: any; error?: { message: string } }

/** Drives a headless browser over its debugging protocol, so no extra package is needed. */
export async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'filing-story-'))
  const child = spawn(browserPath!, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' })
  const port = await until('the browser', () => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0])
  const base = `http://127.0.0.1:${port}`

  async function connect(address: string) {
    const socket = new WebSocket(address)
    await new Promise((r) => { socket.onopen = r })
    let last = 0
    const waiting = new Map<number, (m: Reply) => void>()
    const events: ((m: any) => void)[] = []
    socket.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id) waiting.get(m.id)?.(m); else events.forEach((f) => f(m)) }
    const send = (method: string, params: object = {}) => new Promise<any>((done, fail) => {
      waiting.set(++last, (m) => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : done(m.result)))
      socket.send(JSON.stringify({ id: last, method, params }))
    })
    return { send, events }
  }

  const main = await connect((await (await fetch(`${base}/json/version`)).json() as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl)

  async function open(url: string, width: number, height: number, motion = false) {
    // A window of its own, because browsers slow down pages in background tabs.
    const { targetId } = await main.send('Target.createTarget', { url: 'about:blank', newWindow: true })
    const { send, events } = await connect(`${base.replace('http', 'ws')}/devtools/page/${targetId}`)
    const problems: string[] = []
    events.push((m) => {
      if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
      if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) problems.push(JSON.stringify(m.params.args))
    })
    await Promise.all([send('Runtime.enable'), send('Page.enable')])
    await send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 })
    // A phone has touch from the start. Its larger controls are part of the layout being measured.
    if (width < 768) await send('Emulation.setTouchEmulationEnabled', { enabled: true })
    // Motion is off unless it is what is being tested, so every measurement is of the final position.
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion ? 'no-preference' : 'reduce' }] })
    const run = async <T = any>(code: string): Promise<T> => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true })
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    }
    /** Runs code in the page before any of the page's own, on every later load. */
    const early = (source: string) => send('Page.addScriptToEvaluateOnNewDocument', { source })
    const move = (x: number, y: number) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    const load = async () => { await send('Page.navigate', { url }); await until('the page', () => run(`document.readyState === 'complete' && !!document.querySelector('main')`)); await run('document.fonts.ready.then(() => true)') }
    /** A real mouse click on whatever is on top at the middle of an element. */
    const click = async (element: string) => {
      const p = await run<{ x: number; y: number }>(`(() => { const r = (${element}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 })
    }
    const codes: Record<string, number> = { Escape: 27, Enter: 13, Tab: 9, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35 }
    const press = async (key: string, shift = false) => {
      const common = { key, code: key, windowsVirtualKeyCode: codes[key], modifiers: shift ? 8 : 0 }
      await send('Input.dispatchKeyEvent', { ...common, type: 'keyDown', ...(key === 'Enter' ? { text: '\r' } : {}) })
      await send('Input.dispatchKeyEvent', { ...common, type: 'keyUp' })
    }
    /** A finger tap. The browser turns it into a click, as a phone does. */
    const tap = async (x: number, y: number) => {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true })
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    const swipe = async (x: number, y: number, by: number) => {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true })
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let i = 1; i <= 10; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (by * i) / 10, y }] }); await pause(16) }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    const resize = (w: number, h: number) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 })
    await load()
    return { run, early, move, send, tap, swipe, resize, load, click, press, type: (text: string) => send('Input.insertText', { text }), problems }
  }

  return {
    open,
    async close() {
      const gone = new Promise((r) => child.once('exit', r))
      void main.send('Browser.close').catch(() => {})
      await Promise.race([gone, pause(5000)])
      child.kill()
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* the system clears its own temporary folder */ }
    },
  }
}
