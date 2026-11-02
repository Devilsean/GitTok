/**
 * O-11 增速端点对账脚本。
 *
 * 目的：验证两件事
 * 1) 端点在未登录状态下确实可用，返回结构与我们的解析假设一致
 * 2) 我们算出的「近 7 天新增」与端点原始数字能对上
 *
 * 用法：node scripts/verify-growth.mjs
 */
const API = 'https://api.github.com'

const REPOS = [
  'public-apis/public-apis',
  'facebook/react',
  'microsoft/vscode',
  'EbookFoundation/free-programming-books',
]

async function gh(path) {
  const res = await fetch(API + path, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  })
  const remaining = res.headers.get('x-ratelimit-remaining')
  const limit = res.headers.get('x-ratelimit-limit')
  const reset = res.headers.get('x-ratelimit-reset')
  console.log(`  [配额] ${path} → ${res.status} remaining=${remaining}/${limit} reset=${reset}`)
  if (!res.ok) {
    console.log('  body:', (await res.text()).slice(0, 200))
    return null
  }
  return res.json()
}

/** 与 src/api/github.ts 的 getStarGrowth 保持同一套算法 */
function computeStars7d(data) {
  const cur = data[0]
  const prev = data[1]
  const sum = (arr, from, to) => (arr ?? []).slice(from, to).reduce((a, b) => a + (b || 0), 0)
  const elapsed = new Date().getUTCDay() + 1
  const curSum = sum(cur.days, 0, elapsed)
  return prev ? curSum + sum(prev.days, elapsed, 7) : curSum
}

console.log('=== 端点原始结构 ===')
for (const full of REPOS) {
  const data = await gh(`/repos/${full}/stargazers/history?per_page=2`)
  if (!data) continue
  console.log(`\n${full}`)
  console.log('  记录条数:', data.length)
  data.forEach((w, i) => {
    const d = new Date(w.week * 1000)
    console.log(
      `  [${i}] week=${w.week} (${d.toISOString().slice(0, 10)} ${d.getUTCDay()}曜)` +
        ` total=${w.total} days=${JSON.stringify(w.days)} daysSum=${(w.days || []).reduce((a, b) => a + b, 0)}`,
    )
  })
  const elapsed = new Date().getUTCDay() + 1
  console.log(`  今天(UTC)是本周第 ${elapsed} 天 → 我们会取 days[0..${elapsed - 1}]`)
  console.log('  算出的近7天新增 =', computeStars7d(data))
}

console.log('\n=== 参考：stargazers/count ===')
await gh('/repos/public-apis/public-apis/stargazers/count')
