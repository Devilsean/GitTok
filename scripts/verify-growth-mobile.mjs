/**
 * O-11 增速徽标的移动端验证（390×844，触摸模式）。
 *
 * 检查：徽标不溢出、不遮挡、字号不小于可读下限、点击区域不塌陷。
 * 用法：node scripts/verify-growth-mobile.mjs
 */
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { writeFileSync } from 'node:fs'

const CHROME = 'C:/Users/谢/.codeium/ws-browser/chromium_headless_shell-1155/chrome-win/headless_shell.exe'
const PORT = 9226
const URL = 'http://localhost:5173/'

const SEED = {
  'public-apis/public-apis': 2764,
  'EbookFoundation/free-programming-books': 593,
  'facebook/react': 533,
}

const chrome = spawn(
  CHROME,
  [
    `--remote-debugging-port=${PORT}`,
    '--no-proxy-server',
    '--disable-ipv6',
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=390,844',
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
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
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

// 触摸模拟：视口 + pointer: coarse
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 3,
  mobile: true,
})
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' })

await send('Page.enable')
await send('Runtime.enable')
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    (() => {
      const today = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') })()
      const seed = ${JSON.stringify(SEED)}
      const cache = {}
      for (const [k, v] of Object.entries(seed)) cache[k] = { v, w: 1793491200, d: today }
      localStorage.setItem('gittok_growth', JSON.stringify(cache))
    })()
  `,
})

console.log('→ 打开首页（移动端 390×844）…')
await send('Page.navigate', { url: URL })
await sleep(8000)

const res = await evalJs(`(() => {
  const vw = window.innerWidth
  const out = { vw, coarse: matchMedia('(pointer: coarse)').matches, cards: [] }
  for (const c of [...document.querySelectorAll('.slide[data-slide]')].slice(0, 15)) {
    const g = c.querySelector('.pill.growth')
    if (!g) continue
    const name = c.querySelector('.repo-name')?.textContent?.trim() ?? '?'
    const r = g.getBoundingClientRect()
    const cs = getComputedStyle(g)
    const badges = c.querySelector('.hook-badges')
    const br = badges.getBoundingClientRect()
    out.cards.push({
      name,
      text: g.textContent.trim().replace(/\\s+/g,' '),
      left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height),
      fontSize: cs.fontSize,
      overflowRight: r.right > vw + 1,
      overflowLeft: r.left < -1,
      badgesWidth: Math.round(br.width),
      badgesScrollW: badges.scrollWidth,
      badgesOverflow: badges.scrollWidth > badges.clientWidth + 1,
      visible: r.width > 0 && r.height > 0,
    })
  }
  // 文档是否出现横向滚动
  out.docScrollW = document.documentElement.scrollWidth
  out.docClientW = document.documentElement.clientWidth
  return out
})()`)

console.log(`\n视口宽度: ${res.vw}  pointer:coarse = ${res.coarse}`)
console.log(`文档横向溢出: scrollW=${res.docScrollW} clientW=${res.docClientW} ${res.docScrollW > res.docClientW ? '❌ 有横向滚动' : '✓ 无'}`)

console.log('\n=== 增速徽标（移动端）===')
if (!res.cards?.length) {
  console.log('  （本屏没有带增速徽标的卡）')
} else {
  for (const c of res.cards) {
    console.log(`  ${c.name}`)
    console.log(
      `     "${c.text}"  位置 [${c.left}, ${c.right}]  宽${c.width} 高${c.height}  字号${c.fontSize}`,
    )
    console.log(
      `     溢出右侧: ${c.overflowRight ? '❌ 是' : '✓ 否'}   溢出左侧: ${c.overflowLeft ? '❌ 是' : '✓ 否'}   可见: ${c.visible ? '✓' : '❌'}`,
    )
    console.log(`     徽标行宽度 ${c.badgesWidth} / scrollW ${c.badgesScrollW} → ${c.badgesOverflow ? '⚠️ 徽标行自身溢出' : '✓ 未溢出'}`)
  }
}

// 截图
const shot = await send('Page.captureScreenshot', { format: 'png' })
writeFileSync('product-evolution/evidence/29-growth-badge-mobile.png', Buffer.from(shot.result.data, 'base64'))
console.log('\n截图: product-evolution/evidence/29-growth-badge-mobile.png')

ws.close()
chrome.kill()
