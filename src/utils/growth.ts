import { getStarGrowth, getToken, RateLimitError } from '../api/github'

/**
 * Star 增速缓存与配额预算。
 *
 * 背景：官方周度端点吃 core 桶（未登录 60 次/小时、登录 5000 次/小时）。
 * core 桶本来几乎闲置（README 走 raw 直链零额度、搜索走 search 桶），
 * 但 60 次/小时经不起"每张卡都查一次"的无限拉取——用户狂刷 100 张就是 100 次请求。
 *
 * 四道闸门：
 * 1. **按天缓存**：同一仓库当天只查一次，存 localStorage，跨会话复用。
 * 2. **每小时预算**：未登录 45 次、登录 800 次，给 README 的 API 回退留出余量。
 * 3. **限额退避**：撞到 core 限额后，在恢复之前不再发请求（而不是每张卡都撞一次墙）。
 * 4. **失败不重试**：仓库没有周度历史时记为"无数据"，当天不再请求。
 */

const CACHE_KEY = 'gittok_growth'
const BUDGET_KEY = 'gittok_growth_budget'
/** 本地缓存条数上限（超出后丢弃最旧的写入） */
const MAX_ENTRIES = 300

/**
 * core 桶每小时给增速的额度上限（未登录 60/小时，登录 5000/小时）。
 *
 * core 是共享的：README 的 API 回退（raw 直链不可用时）每张卡也要 1 次。
 * 所以增速必须留出余量给 README——README 缺失比少一个徽标严重得多。
 *
 * 这里**自记账**而不是读全局配额快照：
 * 快照里的 coreRemaining 会被同一出口 IP 上的其他人耗尽（本机实测
 * rate_limit 报 57 但实际请求 403），拿它当闸门会导致增速莫名其妙地全被拦下。
 * 自己花了多少只有自己知道，用自己的账才准。
 *
 * 代价是明确的：未登录用户每小时最多给约 25 张不同的仓库显示增速徽标，
 * 之后徽标安静地不再出现（不报错、不占位）。
 * 靠"按天缓存"兜底——同一天回来刷同一批仓库不重复计费。
 */
const BUDGET_ANON = 25
/** 登录后 core 上限 5000/小时，取一个小得多的数足够日常浏览 */
const BUDGET_AUTH = 500

export interface GrowthEntry {
  /** 最近 7 天新增星数；null 表示该仓库没有可用的周度数据 */
  v: number | null
  /** 数据所属自然周起点（Unix 秒） */
  w: number
  /** 缓存写入的本地日期（YYYY-MM-DD），跨天失效 */
  d: string
}

/** 内存态：React 订阅用 */
const live = new Map<string, GrowthEntry>()
const listeners = new Set<() => void>()

function dayKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function loadCache(): Record<string, GrowthEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, GrowthEntry>
    const today = dayKey()
    const out: Record<string, GrowthEntry> = {}
    for (const [k, v] of Object.entries(raw)) {
      // 跨天的条目直接丢弃：增速每天都在变，昨天的数字今天看是错的
      if (v && v.d === today) out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

let cache = loadCache()
// 启动时把当天有效的条目灌进内存态，避免首次渲染读到 undefined 再补一次
for (const [k, v] of Object.entries(cache)) live.set(k, v)

function persist(): void {
  const entries = Object.entries(cache)
  // 超量时保留最近写入的（对象插入序即写入序）
  const trimmed = entries.length > MAX_ENTRIES ? entries.slice(entries.length - MAX_ENTRIES) : entries
  cache = Object.fromEntries(trimmed)
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    /* 存储不可用时忽略：内存缓存仍然有效 */
  }
}

function publish(fullName: string, entry: GrowthEntry): void {
  live.set(fullName, entry)
  cache[fullName] = entry
  persist()
  listeners.forEach((l) => l())
}

export function subscribeGrowth(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/**
 * 读取某仓库的增速（同步，不触发请求）。
 * 返回 null 表示"还没有数据"（未加载 / 无周度历史）；v 为 null 表示"确认没有数据"。
 */
export function getGrowthValue(fullName: string): number | null | undefined {
  return live.get(fullName)?.v
}

/** 读取完整条目 */
export function getGrowthEntry(fullName: string): GrowthEntry | null {
  return live.get(fullName) ?? null
}

// ---- 每小时预算 ----

interface Budget {
  /** 预算窗口起点（小时戳） */
  h: number
  /** 已用次数 */
  n: number
}

function currentHour(): number {
  return Math.floor(Date.now() / 3_600_000)
}

function loadBudget(): Budget {
  try {
    const b = JSON.parse(localStorage.getItem(BUDGET_KEY) ?? '{}') as Partial<Budget>
    if (typeof b.h === 'number' && typeof b.n === 'number') return { h: b.h, n: b.n }
  } catch {
    /* 忽略 */
  }
  return { h: currentHour(), n: 0 }
}

let budget = loadBudget()

function budgetLimit(): number {
  return getToken() ? BUDGET_AUTH : BUDGET_ANON
}

/** 预算是否还有余额；顺带把过期的窗口重置掉 */
function hasBudget(): boolean {
  const h = currentHour()
  if (budget.h !== h) {
    budget = { h, n: 0 }
    saveBudget()
  }
  return budget.n < budgetLimit()
}

function saveBudget(): void {
  try {
    localStorage.setItem(BUDGET_KEY, JSON.stringify(budget))
  } catch {
    /* 忽略 */
  }
}

function spendBudget(): void {
  budget.n += 1
  saveBudget()
}

/** 预算余额：负数表示已超额 */
export function getGrowthBudgetLeft(): number {
  const h = currentHour()
  if (budget.h !== h) return budgetLimit()
  return budgetLimit() - budget.n
}

// ---- 限额退避 ----

/** core 限额恢复前不再发增速请求（时间戳，0 表示没有退避中） */
let blockedUntil = 0

function isBlocked(): boolean {
  return blockedUntil > Date.now()
}

// ---- 请求 ----

const inflight = new Map<string, Promise<GrowthEntry | null>>()

/**
 * 拉取并缓存一个仓库的增速。
 * 命中缓存 / 无预算 / 限额退避中 / 已知无数据时都不再发请求。
 */
export function prefetchGrowth(fullName: string): Promise<GrowthEntry | null> {
  const hit = live.get(fullName)
  if (hit) return Promise.resolve(hit)

  const inflightHit = inflight.get(fullName)
  if (inflightHit) return inflightHit

  if (isBlocked() || !hasBudget()) {
    // 不发请求，也不写缓存（下个窗口还能拿到真数据）
    return Promise.resolve(null)
  }

  spendBudget()

  const task = getStarGrowth(fullName)
    .then((res) => {
      const entry: GrowthEntry = res
        ? { v: res.stars7d, w: res.week, d: dayKey() }
        : { v: null, w: 0, d: dayKey() }
      publish(fullName, entry)
      return entry
    })
    .catch((e) => {
      if (e instanceof RateLimitError) {
        // 限额退避：整个会话在这个窗口内不再试，避免每张卡都去撞一次墙。
        //
        // retryAfterSec 可能为 0（响应头没带 reset 时按本地推算，
        // 或推算出来的时刻已经过去）。这种情况也要退避——
        // 403 说明桶已经满了，不是"再试一次说不定能过"。
        // 退避时长取大值：核心桶是 1 小时窗口，search 桶是 1 分钟。
        const sec = Math.max(e.retryAfterSec, e.bucket === 'search' ? 60 : 1800)
        blockedUntil = Date.now() + sec * 1000
      }
      // 其他失败不写负缓存——限额窗口过后仍有机会拿到真数据
      return null
    })
    .finally(() => {
      inflight.delete(fullName)
    })

  inflight.set(fullName, task)
  return task
}
