import type { GitHubUser, Issue, IssueComment, Repo, SearchReposResponse } from './types'
import { LruMap } from '../utils/lru'

const API = 'https://api.github.com'

let authToken: string | null = localStorage.getItem('gittok_token')

export function getToken(): string | null {
  return authToken
}

export function setToken(token: string | null): void {
  authToken = token
  starCache.clear()
  if (token) localStorage.setItem('gittok_token', token)
  else localStorage.removeItem('gittok_token')
}

export class RateLimitError extends Error {
  constructor(
    public bucket: 'core' | 'search',
    public resetAt: string,
    /** 距离配额恢复还有多少秒（用于倒计时；未知时为 0） */
    public retryAfterSec = 0,
  ) {
    super('GitHub API 限额已用尽')
  }
}

export class AuthError extends Error {
  constructor() {
    super('登录已失效，请重新登录')
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

// ---- API 限额快照（用于页脚徽标） ----
export interface RateSnapshot {
  /**
   * 展示用额度：始终是"最可能先耗尽"的那个桶（search，10 次/分钟）。
   * 之前这里跟着"最后一次请求碰到的桶"变，用户会在 36/60 与 8/10 之间来回跳，
   * 无法据此判断还能不能用。
   */
  remaining: number
  limit: number
  bucket: string
  /** 配额恢复时间戳（毫秒）；未知时为 0 */
  resetAt: number
  /** core 桶额度（60 次/小时），放 tooltip 里补充说明 */
  coreRemaining?: number
  coreLimit?: number
  /**
   * core 桶的恢复时间戳（毫秒）。
   *
   * 必须单独存：展示位（resetAt）已经是 search 桶的了，
   * core 和 search 的窗口长度不同（1 小时 vs 1 分钟），
   * 拿 search 的 reset 去推 core 的恢复时间会算错。
   */
  coreResetAt?: number
  /** search 桶的恢复时间戳（毫秒）；未知时为 0。限额提示需要它——搜索限额 1 分钟就恢复 */
  searchResetAt?: number
}

let rateSnap: RateSnapshot | null = null
const rateListeners = new Set<() => void>()

export function subscribeRate(fn: () => void): () => void {
  rateListeners.add(fn)
  return () => rateListeners.delete(fn)
}

export function getRateSnapshot(): RateSnapshot | null {
  return rateSnap
}

/**
 * 写入额度快照。
 * search 桶更新"展示值"（它是真正会耗尽的瓶颈）；
 * core 桶只更新 coreRemaining，不抢展示位。
 */
function updateRate(
  remaining: number,
  limit: number,
  bucket: string,
  resetAt = 0,
  searchResetAt?: number,
  coreRemaining?: number,
  coreLimit?: number,
  coreResetAt?: number,
): void {
  if (
    rateSnap &&
    rateSnap.remaining === remaining &&
    rateSnap.limit === limit &&
    rateSnap.resetAt === resetAt &&
    rateSnap.searchResetAt === searchResetAt &&
    rateSnap.coreRemaining === coreRemaining &&
    rateSnap.coreLimit === coreLimit &&
    rateSnap.coreResetAt === coreResetAt
  ) {
    return
  }
  rateSnap = {
    remaining,
    limit,
    bucket,
    resetAt,
    searchResetAt,
    coreRemaining,
    coreLimit,
    coreResetAt,
  }
  rateListeners.forEach((l) => l())
}

// ---- 底层请求 ----
function timeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function') return undefined
  return AbortSignal.timeout(ms)
}

async function ghFetch(
  path: string,
  init: RequestInit = {},
  bucket: 'core' | 'search' = 'core',
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(init.headers as Record<string, string> | undefined),
  }
  if (authToken) headers.Authorization = `Bearer ${authToken}`

  let res: Response
  try {
    res = await fetch(API + path, {
      ...init,
      headers,
      signal: init.signal ?? timeoutSignal(15_000),
    })
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      throw new ApiError('请求超时，请检查网络连接', 0)
    }
    throw new ApiError('网络请求失败，请检查网络连接', 0)
  }

  const remaining = res.headers.get('x-ratelimit-remaining')
  const limit = res.headers.get('x-ratelimit-limit')
  const resetHeader = res.headers.get('x-ratelimit-reset')
  const resetMs = resetHeader ? Number(resetHeader) * 1000 : 0
  if (remaining !== null && limit !== null) {
    // search 桶的 reset 要单独留住：core 与 search 的恢复时间不同，
    // 限额提示必须给出对应桶的恢复时刻。
    // 403 时响应头可能读不到 reset（取决于 CORS 暴露），此时保留旧值不覆盖——
    // 丢掉就再也推不出恢复时间了。
    const searchReset = bucket === 'search' ? resetMs || rateSnap?.searchResetAt : rateSnap?.searchResetAt
    if (bucket === 'search') {
      // 搜索桶是展示位：它 10 次/分钟，最先耗尽
      updateRate(
        Number(remaining),
        Number(limit),
        'search',
        resetMs || rateSnap?.resetAt,
        searchReset,
        rateSnap?.coreRemaining,
        rateSnap?.coreLimit,
        rateSnap?.coreResetAt,
      )
    } else {
      // core 桶只补充 tooltip 里的数字，不抢展示位
      updateRate(
        rateSnap?.remaining ?? Number(remaining),
        rateSnap?.limit ?? Number(limit),
        rateSnap?.bucket ?? 'core',
        rateSnap?.resetAt ?? 0,
        rateSnap?.searchResetAt,
        Number(remaining),
        Number(limit),
        resetMs || rateSnap?.coreResetAt,
      )
    }
  }

  if (res.status === 401) throw new AuthError()
  if (res.status === 403 || res.status === 429) {
    // 恢复时间的取值顺序（越靠前越可靠）：
    // 1) 本次响应的 x-ratelimit-reset
    // 2) 快照里上一次成功响应记录的 reset（同 bucket，GitHub 的 reset 对整个窗口一致）
    // 3) retry-after 头
    // 4) 本地推算：search 桶 1 分钟、core 桶 1 小时
    let resetMsFinal = resetMs
    if (!resetMsFinal) {
      // 快照里记的同桶 reset：GitHub 的窗口对整个 bucket 一致
      const snapReset = bucket === 'search' ? rateSnap?.searchResetAt : rateSnap?.coreResetAt
      if (snapReset) resetMsFinal = snapReset
    }
    if (!resetMsFinal) {
      const retryAfter = Number(res.headers.get('retry-after'))
      if (Number.isFinite(retryAfter) && retryAfter > 0) resetMsFinal = Date.now() + retryAfter * 1000
    }
    if (!resetMsFinal) {
      resetMsFinal = Date.now() + (bucket === 'search' ? 60_000 : 3_600_000)
    }
    const resetAt = new Date(resetMsFinal).toLocaleTimeString()
    // 距恢复的秒数：用于倒计时提示，向上取整避免显示 0 秒
    const retryAfterSec = Math.max(0, Math.ceil((resetMsFinal - Date.now()) / 1000))
    throw new RateLimitError(bucket, resetAt, retryAfterSec)
  }
  return res
}

// ---- 搜索（含会话级缓存，避免来回切 Tab 重复请求） ----
const SEARCH_TTL = 10 * 60 * 1000
const searchCache = new LruMap<string, { at: number; data: SearchReposResponse }>(80)
const searchPending = new Map<string, Promise<SearchReposResponse>>()

function cacheGet(key: string): SearchReposResponse | null {
  const hit = searchCache.get(key)
  if (hit && Date.now() - hit.at < SEARCH_TTL) return hit.data
  if (hit) searchCache.delete(key)
  return null
}

function cacheSet(key: string, data: SearchReposResponse): void {
  searchCache.set(key, { at: Date.now(), data })
}

export async function searchRepos(
  query: string,
  page = 1,
  perPage = 15,
  sort?: string,
): Promise<SearchReposResponse> {
  const key = JSON.stringify([query, page, perPage, sort ?? ''])
  const hit = cacheGet(key)
  if (hit) return hit
  const pending = searchPending.get(key)
  if (pending) return pending

  const task = (async (): Promise<SearchReposResponse> => {
    const params = new URLSearchParams({
      q: query,
      order: 'desc',
      per_page: String(perPage),
      page: String(page),
    })
    if (sort) params.set('sort', sort)

    const res = await ghFetch(`/search/repositories?${params}`, {}, 'search')
    if (res.status === 422) throw new ApiError('查询语法无效，请换个关键词试试', 422)
    if (!res.ok) throw new ApiError(`搜索失败（HTTP ${res.status}）`, res.status)
    const data = (await res.json()) as SearchReposResponse
    cacheSet(key, data)
    return data
  })()

  searchPending.set(key, task)
  try {
    return await task
  } finally {
    if (searchPending.get(key) === task) searchPending.delete(key)
  }
}

// ---- README ----
const readmeCache = new LruMap<string, string | null>(80)
const readmePending = new Map<string, Promise<string | null>>()

/**
 * README 拉取：优先走 raw.githubusercontent.com 直链——不消耗 GitHub API 额度、
 * 也不需要登录，未登录用户因此能刷得远得多（60 次/小时的额度只花在搜索上）。
 * raw 拿不到时回退 API（能精确命中 README.rst 等非常规文件名）。
 */
export async function getReadme(fullName: string, branch?: string): Promise<string | null> {
  const cached = readmeCache.get(fullName)
  if (cached !== undefined) return cached
  const pending = readmePending.get(fullName)
  if (pending) return pending

  const task = (async (): Promise<string | null> => {
    if (branch) {
      const raw = await rawReadme(fullName, branch)
      if (raw !== null) {
        readmeCache.set(fullName, raw)
        return raw
      }
    }
    const res = await ghFetch(`/repos/${fullName}/readme`, {
      headers: { Accept: 'application/vnd.github.raw' },
    })
    if (res.status === 404) {
      readmeCache.set(fullName, null)
      return null
    }
    if (!res.ok) throw new ApiError(`README 获取失败（HTTP ${res.status}）`, res.status)
    const text = await res.text()
    readmeCache.set(fullName, text)
    return text
  })()

  readmePending.set(fullName, task)
  try {
    return await task
  } finally {
    if (readmePending.get(fullName) === task) readmePending.delete(fullName)
  }
}

/** raw 直链并行尝试常见文件名；全部 404 / 网络失败返回 null，由调用方回退 API */
// raw 直链的超时策略。
//
// 固定超时对两类网络都是错的：
//   - 健康但慢（1.5s 才回）→ 超时太短会误杀，白白多花一次 core 配额
//   - 坏网络（假死不返回）→ 超时太长会白等很久
// 所以用自适应：记住 raw 成功时的实际延迟，超时取其 3 倍（钳在 0.8~3s）。
// 还没成功过时用 1.5s 保守值。
const RAW_TIMEOUT_MIN = 800
const RAW_TIMEOUT_MAX = 3000
const RAW_TIMEOUT_DEFAULT = 1500
let rawLatencyEma = 0

function rawTimeoutMs(): number {
  if (rawLatencyEma <= 0) return RAW_TIMEOUT_DEFAULT
  return Math.min(RAW_TIMEOUT_MAX, Math.max(RAW_TIMEOUT_MIN, Math.round(rawLatencyEma * 3)))
}

// raw 熔断：连续失败到阈值后，本会话不再尝试 raw 直链，直接走 API 端点。
// 坏网络下每次都先付满超时才回退，等于每张卡都白等；熔断后只付 API 的一次往返。
// 冷却 30s 后放一次探测——raw 可能是临时故障，不该永久放弃免费额度。
const RAW_CIRCUIT_THRESHOLD = 3
const RAW_CIRCUIT_COOLDOWN_MS = 30_000
let rawFailStreak = 0
let rawCircuitOpenUntil = 0

function rawCircuitOpen(): boolean {
  if (rawCircuitOpenUntil === 0) return false
  if (Date.now() >= rawCircuitOpenUntil) {
    // 冷却结束，放一次探测
    rawCircuitOpenUntil = 0
    rawFailStreak = 0
    return false
  }
  return true
}

async function rawReadme(fullName: string, branch: string): Promise<string | null> {
  if (rawCircuitOpen()) return null
  const names = ['README.md', 'readme.md']
  const timeout = rawTimeoutMs()
  let networkFailed = false
  for (const name of names) {
    const started = Date.now()
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${fullName}/${branch}/${name}`, {
        signal: timeoutSignal(timeout),
      })
      if (res.status === 404) continue
      if (!res.ok) {
        networkFailed = true
        break
      }
      const text = await res.text()
      if (text.trim().length < 80) continue
      const cost = Date.now() - started
      if (cost < timeout) {
        rawLatencyEma = rawLatencyEma === 0 ? cost : Math.round(rawLatencyEma * 0.7 + cost * 0.3)
      }
      rawFailStreak = 0
      return text
    } catch {
      networkFailed = true
      break
    }
  }
  if (networkFailed) {
    rawFailStreak++
    if (rawFailStreak >= RAW_CIRCUIT_THRESHOLD) {
      rawCircuitOpenUntil = Date.now() + RAW_CIRCUIT_COOLDOWN_MS
    }
  }
  return null
}

// ---- Star 增速（官方周度历史端点） ----

/** 端点返回的单周记录 */
interface StarWeek {
  /** 该周起点（周日 00:00 UTC）的 Unix 时间戳（秒） */
  week: number
  /** 当周累计新增星数（等于 days 之和） */
  total: number
  /** 周日起的每日新增，固定 7 个元素；本周尚未到来的日子为 0 */
  days: number[]
}

export interface StarGrowth {
  /** 最近 7 天新增星数 */
  stars7d: number
  /** 数据所属自然周的起点（Unix 秒） */
  week: number
}

/**
 * 拉取仓库的星数增速。
 *
 * 官方端点 `GET /repos/{repo}/stargazers/history`（2026-09-04 上线）按自然周
 * 返回新增星数，公开仓库无需 token，吃 core 桶（未登录 60 次/小时）。
 *
 * 口径上刻意用**滚动 7 天**而不是"本周新增"：
 * 端点的周是自然周（周日起），周一只过了 1 天，"本周 +30"会被读成"这个项目凉了"；
 * 滚动 7 天在任意时刻都是同口径的 7 天增量，可跨仓库、跨日期横向比较。
 *
 * 拼接：本周已过的天数取本周记录，剩下 (7 - 已过天数) 天从上一周尾部补齐。
 */
export async function getStarGrowth(fullName: string): Promise<StarGrowth | null> {
  const res = await ghFetch(`/repos/${fullName}/stargazers/history?per_page=2`)
  if (res.status === 404) return null
  if (!res.ok) throw new ApiError(`增速获取失败（HTTP ${res.status}）`, res.status)
  const data = (await res.json()) as StarWeek[]
  if (!Array.isArray(data) || data.length === 0) return null

  // data[0] 是最新一周，data[1] 是上一周
  const cur = data[0]
  const prev = data[1]
  const sum = (arr: number[] | undefined, from: number, to: number) =>
    (arr ?? []).slice(from, to).reduce((a, b) => a + (b || 0), 0)

  // 新鲜度校验：最新一条必须属于"当前自然周"。
  //
  // 实测（2026-11-02）week=1793491200 = 2026-11-01 00:00 UTC = 本周周日，
  // days[0]=周日、days[1]=周一、未来几天为 0 —— days 确实从周日起算。
  //
  // 这道校验不是为了防"格式变了"，而是防端点数据滞后：
  // 如果 GitHub 还没更新本周、返回的是上周那条，elapsed 会算成 8~14，
  // 拼出来的"近 7 天"就是把上周的数字当本周的用——错得离谱还不报错。
  // 宁可这一张卡不显示徽标，也不给一个看起来合理的假数字。
  const nowSec = Date.now() / 1000
  const elapsed = Math.floor((nowSec - cur.week) / 86_400) + 1
  if (!Number.isFinite(elapsed) || elapsed < 1 || elapsed > 7) return null

  const curSum = sum(cur.days, 0, elapsed)
  // prev 缺失说明仓库是本周新建的（端点从创建周开始记），
  // 此时 curSum 就是它全部的星数，也就是真实的近 7 天增量。
  const stars7d = prev ? curSum + sum(prev.days, elapsed, 7) : curSum

  return { stars7d, week: cur.week }
}

// ---- 用户 / Star ----
export async function getCurrentUser(): Promise<GitHubUser> {
  const res = await ghFetch('/user')
  if (!res.ok) throw new ApiError(`获取用户信息失败（HTTP ${res.status}）`, res.status)
  return res.json()
}

export async function getStarred(page = 1): Promise<Repo[]> {
  const res = await ghFetch(`/user/starred?per_page=100&page=${page}`)
  if (!res.ok) throw new ApiError(`获取 Star 列表失败（HTTP ${res.status}）`, res.status)
  return res.json()
}

// Star 状态的会话级缓存：卡片每次激活都重新查询的话，每张卡都要烧掉 1 次核心额度
const starCache = new LruMap<string, boolean>(500)

export async function checkStarred(fullName: string): Promise<boolean> {
  const hit = starCache.get(fullName)
  if (hit !== undefined) return hit
  const res = await ghFetch(`/user/starred/${fullName}`)
  const v = res.status === 204
  starCache.set(fullName, v)
  return v
}

export async function setStar(fullName: string, starred: boolean): Promise<void> {
  const res = await ghFetch(`/user/starred/${fullName}`, { method: starred ? 'PUT' : 'DELETE' })
  if (!res.ok) throw new ApiError(`同步 Star 失败（HTTP ${res.status}）`, res.status)
  starCache.set(fullName, starred)
}

// 主动查询限额（/rate_limit 本身不消耗额度）
export async function refreshRateLimit(): Promise<void> {
  try {
    const res = await fetch(API + '/rate_limit', {
      headers: authToken
        ? { Accept: 'application/vnd.github+json', Authorization: `Bearer ${authToken}` }
        : { Accept: 'application/vnd.github+json' },
      signal: timeoutSignal(10_000),
    })
    if (!res.ok) return
    const data = (await res.json()) as {
      resources: {
        core: { remaining: number; limit: number; reset: number }
        search: { remaining: number; limit: number; reset: number }
      }
    }
    // 展示位固定给 search（10 次/分钟，最先耗尽）；core 放到 tooltip。
    updateRate(
      data.resources.search.remaining,
      data.resources.search.limit,
      'search',
      data.resources.search.reset * 1000,
      data.resources.search.reset * 1000,
      data.resources.core.remaining,
      data.resources.core.limit,
      data.resources.core.reset * 1000,
    )
  } catch {
    /* 忽略 */
  }
}

// ---- 讨论（直接复用 GitHub Issues 作为评论系统） ----
const issuesCache = new LruMap<string, Issue[]>(60)
const issuesPending = new Map<string, Promise<Issue[]>>()
const issueCommentsCache = new LruMap<string, IssueComment[]>(120)
const issueCommentsPending = new Map<string, Promise<IssueComment[]>>()

/** 仓库讨论列表（已过滤掉 PR）。sort=comments 最热 / created 最新 */
export async function getRepoIssues(
  fullName: string,
  sort: 'comments' | 'created',
): Promise<Issue[]> {
  const key = `${fullName}:${sort}`
  const hit = issuesCache.get(key)
  if (hit) return hit
  const pending = issuesPending.get(key)
  if (pending) return pending

  const task = (async (): Promise<Issue[]> => {
    const res = await ghFetch(
      `/repos/${fullName}/issues?state=all&sort=${sort}&direction=desc&per_page=20`,
    )
    if (res.status === 404) throw new ApiError('该仓库未开启 Issues', 404)
    if (!res.ok) throw new ApiError(`讨论加载失败（HTTP ${res.status}）`, res.status)
    const data = (await res.json()) as Issue[]
    const list = data.filter((i) => !i.pull_request)
    issuesCache.set(key, list)
    return list
  })()

  issuesPending.set(key, task)
  try {
    return await task
  } finally {
    if (issuesPending.get(key) === task) issuesPending.delete(key)
  }
}

export async function getIssueComments(fullName: string, number: number): Promise<IssueComment[]> {
  const key = `${fullName}#${number}`
  const hit = issueCommentsCache.get(key)
  if (hit) return hit
  const pending = issueCommentsPending.get(key)
  if (pending) return pending

  const task = (async (): Promise<IssueComment[]> => {
    const res = await ghFetch(`/repos/${fullName}/issues/${number}/comments?per_page=30`)
    if (!res.ok) throw new ApiError(`评论加载失败（HTTP ${res.status}）`, res.status)
    const list = (await res.json()) as IssueComment[]
    issueCommentsCache.set(key, list)
    return list
  })()

  issueCommentsPending.set(key, task)
  try {
    return await task
  } finally {
    if (issueCommentsPending.get(key) === task) issueCommentsPending.delete(key)
  }
}
