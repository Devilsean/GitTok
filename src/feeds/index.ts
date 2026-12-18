import { getStarred, searchRepos } from '../api/github'
import type { Repo } from '../api/types'
import { assessRepoRisk } from '../utils/quality'
import { isRepoSeen } from '../utils/seen'

export interface FeedItem {
  repo: Repo
  /** 推荐理由（仅推荐流有），如"因为你 star 过 facebook/react" */
  reason?: string
}

export interface Feed {
  key: string
  getPage: (page: number, perPage: number) => Promise<FeedItem[]>
  /** 是否展示 #N 排名徽标（搜索/推荐流的顺序无排名意义，不展示） */
  showRank?: boolean
  /**
   * 是否展示「近 7 天涨星」徽标。
   *
   * 只在热门/新鲜流开：这两个频道的卖点就是"热"，存量 star 表达不了热度。
   * 语言/话题/作者/搜索流里用户是"找特定东西"，星数增量对该决策无帮助，
   * 而每张卡一次 core 请求不便宜（未登录 60 次/小时），没必要浪费。
   */
  showGrowth?: boolean
}

export class RecommendError extends Error {}

function preferUnseen(items: FeedItem[]): FeedItem[] {
  const unseen: FeedItem[] = []
  const seen: FeedItem[] = []
  for (const item of items) {
    if (isRepoSeen(item.repo.id)) seen.push(item)
    else unseen.push(item)
  }
  return seen.length === 0 ? items : [...unseen, ...seen]
}

function deprioritizeRisky(items: FeedItem[]): FeedItem[] {
  const safe: FeedItem[] = []
  const risky: FeedItem[] = []
  for (const item of items) {
    if (assessRepoRisk(item.repo).suspicious) risky.push(item)
    else safe.push(item)
  }
  return risky.length === 0 ? items : [...safe, ...risky]
}

/**
 * 热门流：GitHub 没有官方 Trending API。
 *
 * 取数口径用 `pushed`（最近推送时间）而非 `created`（创建时间）：
 * - created 语义是"最近新建的仓库"，推出来全是刚建、只有几千星的新项目，
 *   与"热门"承诺完全对不上（实测 stars:>10 与 stars:>500 返回同一批结果）；
 * - pushed 语义是"仍在活跃维护的高星项目"，才对应用户点开「热门」时的预期。
 * 时间窗改为推送窗口后，同一个 star 阈值才真正生效。
 */
export function makeTrendingFeed(windowDays: number): Feed {
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString().slice(0, 10)
  const q = `pushed:>${since} stars:>2000`
  return {
    key: `trending:${windowDays}`,
    showRank: true,
    showGrowth: true,
    getPage: async (page, perPage) => {
      const r = await searchRepos(q, page, perPage, 'stars')
      return preferUnseen(r.items.map((repo) => ({ repo })))
    },
  }
}

/**
 * 新鲜流：最近 N 天新建的仓库。
 * 与热门流分开成两个频道——"新"和"热"是两回事，混在一起两边都不成立。
 */
export function makeFreshFeed(windowDays: number): Feed {
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString().slice(0, 10)
  const q = `created:>${since} stars:>10`
  return {
    key: `fresh:${windowDays}`,
    showRank: true,
    showGrowth: true,
    getPage: async (page, perPage) => {
      const r = await searchRepos(q, page, perPage, 'stars')
      return deprioritizeRisky(preferUnseen(r.items.map((repo) => ({ repo }))))
    },
  }
}

/** 语言 / 主题 / 作者筛选流（kind=author 时 value 为登录名，站内"作者主页"流） */
export function makeLanguageFeed(kind: 'language' | 'topic' | 'author', value: string): Feed {
  const q =
    kind === 'language'
      ? `language:${value} stars:>100`
      : kind === 'topic'
        ? `topic:${value} stars:>50`
        : `user:${value}`
  return {
    key: `lang:${kind}:${value}`,
    showRank: kind !== 'author',
    getPage: async (page, perPage) => {
      const r = await searchRepos(q, page, perPage, 'stars')
      return preferUnseen(r.items.map((repo) => ({ repo })))
    },
  }
}

/** 关键词搜索流（按 GitHub 默认相关度排序） */
export function makeSearchFeed(keyword: string): Feed {
  const q = keyword.trim()
  return {
    key: `search:${q}`,
    getPage: async (page, perPage) => {
      const r = await searchRepos(q, page, perPage)
      return r.items.map((repo) => ({ repo }))
    },
  }
}

/**
 * 个性化推荐流：拉取用户最近 Star 的仓库（前 200 个），
 * 统计高频语言与主题，围绕 top 主题/语言搜索高星仓库，
 * 剔除已 Star 的，合并打散后作为推荐池。
 * seed 用于"换一批"：改变搜索页码并重新打散。
 */
export function makeRecommendFeed(seed = 0): Feed {
  let pool: FeedItem[] | null = null
  let poolPromise: Promise<FeedItem[]> | null = null

  async function buildPool(): Promise<FeedItem[]> {
    const [first, second] = await Promise.all([
      getStarred(1),
      getStarred(2).catch(() => [] as Repo[]),
    ])
    const starred = [...first, ...second]
    if (starred.length === 0) {
      throw new RecommendError('你还没有给任何仓库点过 Star。先去 GitHub 收藏几个喜欢的项目，我就能猜你的口味了')
    }

    const starredNames = new Set(starred.map((r) => r.full_name))
    const langCount = new Map<string, { n: number; example: string }>()
    const topicCount = new Map<string, { n: number; example: string }>()
    for (const r of starred) {
      if (r.language) bump(langCount, r.language, r.full_name)
      for (const t of r.topics ?? []) bump(topicCount, t, r.full_name)
    }

    const topTopics = [...topicCount.entries()]
      .filter(([, v]) => v.n >= 2)
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 4)
    const topLangs = [...langCount.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2)

    const seeds = [
      ...topTopics.map(([topic, v]) => ({
        query: `topic:${topic} stars:>500`,
        reason: `因为你 star 过 ${v.example}`,
      })),
      ...topLangs.map(([lang, v]) => ({
        query: `language:${lang} stars:>2000`,
        reason: `因为你 star 过 ${v.example}`,
      })),
    ].slice(0, 5)

    if (seeds.length === 0) {
      throw new RecommendError('你 Star 的仓库信息还不足以推断口味（缺少语言/主题特征）')
    }

    const buckets = await Promise.all(
      seeds.map(async (s) => {
        try {
          // 按 seed 偏移页码，"换一批"拉到不同的内容，而不只是重排
          const r = await searchRepos(s.query, 1 + (seed % 3), 12, 'stars')
          return { seed: s, repos: r.items }
        } catch {
          return { seed: s, repos: [] as Repo[] }
        }
      }),
    )

    const seen = new Set<number>()
    const out: FeedItem[] = []
    for (const b of buckets) {
      for (const repo of b.repos) {
        if (seen.has(repo.id) || starredNames.has(repo.full_name)) continue
        seen.add(repo.id)
        out.push({ repo, reason: b.seed.reason })
      }
    }
    // 打散不同来源，让每次刷新都有新鲜感
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return preferUnseen(out)
  }

  return {
    key: `recommend:${seed}`,
    getPage: async (page, perPage) => {
      if (!pool) {
        poolPromise = poolPromise ?? buildPool()
        pool = await poolPromise
      }
      const start = (page - 1) * perPage
      return pool.slice(start, start + perPage)
    },
  }
}

function bump(
  map: Map<string, { n: number; example: string }>,
  key: string,
  example: string,
): void {
  const cur = map.get(key)
  if (cur) cur.n += 1
  else map.set(key, { n: 1, example })
}
