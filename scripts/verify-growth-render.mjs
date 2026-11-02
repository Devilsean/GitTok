/**
 * O-11 增速徽标 UI 验证（注入缓存模式）。
 *
 * 本机浏览器的出口 IP（67.159.48.146）是共享 NAT，core 桶已被其他用户耗尽，
 * 浏览器端拿不到真实增速数据。所以这里用「注入 localStorage 缓存」的方式
 * 验证渲染链路：缓存结构与 utils/growth.ts 写入的完全一致，
 * 数字取自 node scripts/verify-growth.mjs 的真实端点响应。
 *
 * 同时验证：
 * - 徽标文案与数字格式
 * - ≥10 的阈值过滤
 * - 真实增速在场时压掉推算的 velocity 徽标
 * - 缓存去重（不重复请求）
 *
 * 用法：node scripts/verify-growth-render.mjs
 */
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

const CHROME = 'C:/Users/谢/.codeium/ws-browser/chromium_headless_shell-1155/chrome-win/headless_shell.exe'
const PORT = 9225
const URL = 'http://localhost:5173/'

// 真实端点数据（2026-11-02 实测）：
//   public-apis/public-apis          近7天 +2764
//   facebook/react                    近7天 +533
//   EbookFoundation/free-programming-books  近7天 +593
//   microsoft/vscode                  近7天 +321
const SEED = {
  'public-apis/public-apis': 2764,
  'facebook/react': 533,
  'EbookFoundation/free-programming-books': 593,
  'microsoft/vscode': 321,
  // 故意给一个低于阈值（<10）的仓库，验证阈值过滤
  'tiny/repo': 5,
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
const netReqs = []
const errors = []

ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
    return
  }
  if (m.method === 'Network.requestWillBeSent') {
    netReqs.push(`${m.params.request.method} ${m.params.request.url}`)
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

await send('Page.enable')
await send('Runtime.enable')
await send('Network.enable')

// 先注入缓存再导航：必须在页面脚本跑之前写入
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    (() => {
      const today = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') })()
      const seed = ${JSON.stringify(SEED)}
      const cache = {}
      for (const [k, v] of Object.entries(seed)) cache[k] = { v, w: 1793491200, d: today }
      localStorage.setItem('gittok_growth', JSON.stringify(cache))
      localStorage.setItem('gittok_growth_budget', JSON.stringify({ h: Math.floor(Date.now()/3600000), n: 0 }))
    })()
  `,
})

console.log('→ 打开首页（已注入增速缓存）…')
await send('Page.navigate', { url: URL })
await sleep(8000)

const result = await evalJs(`(() => {
  const cards = [...document.querySelectorAll('.slide[data-slide]')]
  const out = []
  for (const c of cards.slice(0, 15)) {
    const name = c.querySelector('.repo-name')?.textContent?.trim() ?? '?'
    const badges = [...c.querySelectorAll('.hook-badges .pill')].map(p => p.textContent.trim().replace(/\\s+/g,' '))
    const growth = c.querySelector('.pill.growth')
    out.push({
      name,
      badges,
      growthText: growth ? growth.textContent.trim().replace(/\\s+/g,' ') : null,
      growthTitle: growth ? growth.getAttribute('title') : null,
      growthColor: growth ? getComputedStyle(growth).color : null,
      hasVel: !!c.querySelector('.pill.vel'),
    })
  }
  return { out, cardCount: cards.length }
})()`)

console.log(`\n=== 卡片徽标（共 ${result.cardCount} 张）===\n`)
let growthShown = 0
for (const r of result.out) {
  const g = r.growthText ? `  增速徽标: ${r.growthText}` : ''
  console.log(`  ${r.name}`)
  console.log(`     徽标: ${JSON.stringify(r.badges)}${g}`)
  if (r.growthText) {
    growthShown++
    console.log(`     title: ${r.growthTitle}`)
    console.log(`     颜色: ${r.growthColor}  推算velocity仍在: ${r.hasVel}`)
  }
}

console.log(`\n显示增速徽标的卡片数: ${growthShown} / ${result.out.length}`)

console.log('\n=== 增速请求（应只有未命中缓存的仓库）===')
const growthReqs = netReqs.filter((u) => u.includes('stargazers/history'))
for (const u of growthReqs) console.log('  ', u)
console.log(`共 ${growthReqs.length} 次（OPTIONS 预检 + GET 各算一次）`)

console.log('\n=== 控制台错误 ===')
console.log(errors.length ? errors.map((e) => '  ' + e.slice(0, 200)).join('\n') : '  无')

ws.close()
chrome.kill()
