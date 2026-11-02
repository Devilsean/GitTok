/**
 * O-11 接入后的全功能回归。
 *
 * 确认新增的增速链路没有破坏既有交互：README 展开、双击点赞、收藏、
 * 位置持久化、讨论抽屉、频道切换、配额徽标。
 *
 * 用法：node scripts/regression-after-growth.mjs
 */
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

const CHROME = 'C:/Users/谢/.codeium/ws-browser/chromium_headless_shell-1155/chrome-win/headless_shell.exe'
const PORT = 9227
const URL = 'http://localhost:5173/'

const chrome = spawn(
  CHROME,
  [
    `--remote-debugging-port=${PORT}`,
    '--no-proxy-server',
    '--disable-ipv6',
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,800',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

async function waitPort() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      if (r.ok) return
    } catch {}
    await sleep(250)
  }
  throw new Error('chrome 未启动')
}
await waitPort()

const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const target = list.find((t) => t.type === 'page')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))

let msgId = 0
const pending = new Map()
const errors = []
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
    return
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '))
  }
})

function send(method, params = {}) {
  const id = ++msgId
  return new Promise((resolve) => {
    pending.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })
}

async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.result?.exceptionDetails) return { __error: JSON.stringify(r.result.exceptionDetails).slice(0, 400) }
  return r.result?.result?.value
}

async function click(selector) {
  const box = await evalJs(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width/2, y: r.top + r.height/2 }
  })()`)
  if (!box) return false
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', {
      type, x: box.x, y: box.y, button: 'left', clickCount: 1,
    })
  }
  return true
}

await send('Page.enable')
await send('Runtime.enable')
await send('Page.navigate', { url: URL })
await sleep(8000)

const checks = []

// 1. 卡片加载
checks.push([
  '卡片加载 15 张',
  (await evalJs(`document.querySelectorAll('.slide[data-slide]').length`)) === 15,
  await evalJs(`document.querySelectorAll('.slide[data-slide]').length`),
])

// 2. README 展开
await click('.media-top-actions button')
await sleep(1200)
const readme = await evalJs(`(() => {
  const p = document.querySelector('.readme-panel.open')
  if (!p) return { open: false }
  const body = document.querySelector('.readme')
  return { open: true, chars: (body?.innerText ?? '').length, scrollable: (body?.scrollHeight ?? 0) > (body?.clientHeight ?? 0) }
})()`)
checks.push(['README 面板打开且有内容', readme.open && readme.chars > 50, JSON.stringify(readme)])
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
await sleep(600)

// 3. 点赞（双击卡片）
await evalJs(`(() => {
  const c = document.querySelector('.slide.active')
  const r = c.getBoundingClientRect()
  window.__pt = { x: r.left + r.width/2, y: r.top + r.height*0.45 }
  return true
})()`)
const pt = await evalJs(`window.__pt`)
for (const delay of [0, 80]) {
  if (delay) await sleep(delay)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 })
}
await sleep(800)
const liked = await evalJs(`(() => {
  const c = document.querySelector('.slide.active')
  return { burst: c.querySelectorAll('.like-burst').length, liked: c.querySelector('.action-btn.liked') !== null }
})()`)
checks.push(['双击点赞产生 burst', liked.burst > 0, JSON.stringify(liked)])

// 4. 收藏
await click('.slide.active .action-bar .action-btn:nth-child(4)')
await sleep(600)
checks.push([
  '收藏写入 localStorage',
  await evalJs(`(JSON.parse(localStorage.getItem('gittok_collections') ?? '[]').length ?? 0) > 0`),
  await evalJs(`(JSON.parse(localStorage.getItem('gittok_collections') ?? '[]').length ?? 0)`),
])

// 5. 位置持久化
await evalJs(`(() => { window.scrollTo?.(0,0); return true })()`)
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 })
await sleep(1500)
const pos = await evalJs(`(() => {
  const keys = Object.keys(localStorage).filter(k => k.startsWith('gittok_pos:'))
  return { keys, values: keys.map(k => localStorage.getItem(k)) }
})()`)
checks.push(['位置持久化写入', pos.keys.length > 0, JSON.stringify(pos)])

// 6. 讨论抽屉
await click('.slide.active .action-bar .action-btn:nth-child(3)')
await sleep(2000)
const drawer = await evalJs(`(() => {
  const s = document.querySelector('.comments-sheet')
  return { open: !!s, items: s ? s.querySelectorAll('.comment-item, .issue-item').length : 0, text: s ? s.innerText.slice(0,60) : '' }
})()`)
checks.push(['讨论抽屉打开', drawer.open, JSON.stringify(drawer)])
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
await sleep(600)

// 7. 切到「新鲜」频道
await click('.tabbar .tab-item:nth-child(2)')
await sleep(3000)
const fresh = await evalJs(`(() => {
  const cards = [...document.querySelectorAll('.slide[data-slide]')]
  return { count: cards.length, names: cards.slice(0,3).map(c => c.querySelector('.repo-name')?.textContent?.trim()) }
})()`)
checks.push(['新鲜频道加载', fresh.count > 0, JSON.stringify(fresh)])

// 8. 配额徽标
const rate = await evalJs(`(() => {
  const b = document.querySelector('.rate-badge')
  return { text: b?.textContent?.trim(), title: b?.getAttribute('title') }
})()`)
checks.push(['配额徽标显示 search 桶', /API \d+\/10/.test(rate.text ?? ''), JSON.stringify(rate)])

console.log('=== 回归结果 ===')
let pass = 0
for (const [name, ok, detail] of checks) {
  console.log(`  ${ok ? '✓' : '✗'} ${name}  ${ok ? '' : detail}`)
  if (ok) pass++
}
console.log(`\n${pass}/${checks.length} 通过`)

console.log('\n=== 控制台错误 ===')
const real = errors.filter((e) => !e.includes('Failed to load resource') && !e.includes('403'))
console.log(real.length ? real.map((e) => '  ' + e.slice(0, 200)).join('\n') : '  无（403 为本机出口 IP 配额耗尽，属环境限制）')

ws.close()
chrome.kill()
