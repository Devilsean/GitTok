import { getReadme } from '../api/github'
import type { Repo } from '../api/types'
import { LruMap } from './lru'
import { extractHeroImage, extractHeroVideo, ogImage } from './media'

const loadedImages = new LruMap<string, true>(300)

/** 预载一张图（去重），成功返回 true */
export function preloadImage(src: string): Promise<boolean> {
  if (loadedImages.has(src)) return Promise.resolve(true)
  return new Promise((resolve) => {
    const img = new Image()
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      img.onload = null
      img.onerror = null
      if (ok) loadedImages.set(src, true)
      resolve(ok)
    }
    const timer = window.setTimeout(() => finish(false), 8_000)
    img.onload = () => finish(true)
    img.onerror = () => finish(false)
    img.src = src
  })
}

/** 只预取视频开头（元数据 + 首帧），完整加载交给挂载后的 <video> 流式播放 */
export async function prefetchVideo(src: string): Promise<void> {
  try {
    await fetch(src, { headers: { Range: 'bytes=0-262144' } })
  } catch {
    /* 预取失败无碍，<video> 自己会再请求 */
  }
}

/**
 * 卡片媒体形态：预载时判定一次并缓存，卡片激活时直接读取。
 * 没有这层缓存时，卡片要等 README 拉回来才能确定自己该显示视频、主图还是引言，
 * 于是滑动时会出现「占位图 → 引言 → 主图」的三段跳变。
 */
export interface MediaPlan {
  /** demo 视频直链（有则优先播放） */
  video: string | null
  /** README 主图直链 */
  hero: string | null
  /** 社交预览图兜底 */
  og: string
  /** README 是否有可用媒体；false 表示纯文字仓库，走引言排版 */
  hasMedia: boolean
  /** README 原文（引言与展开面板用） */
  readme: string | null
}

const planCache = new LruMap<string, MediaPlan>(80)
const planPending = new Map<string, Promise<MediaPlan>>()

/** 读取已缓存的形态判定（预载未完成时返回 null） */
export function getMediaPlan(fullName: string): MediaPlan | null {
  return planCache.get(fullName) ?? null
}

/**
 * README 解析并发闸门：一次一页最多 MAX_CONCURRENT 个请求在飞。
 * 全量预解析会同时触发十几张卡，直接并发会把 raw 直链打爆、
 * 也可能让浏览器排队把首屏拖慢——这里排队而非并发。
 */
const MAX_CONCURRENT = 4
let inFlight = 0
const queue: (() => void)[] = []

function acquire(): Promise<void> {
  if (inFlight < MAX_CONCURRENT) {
    inFlight++
    return Promise.resolve()
  }
  return new Promise((resolve) => queue.push(() => {
    inFlight++
    resolve()
  }))
}

function release(): void {
  inFlight--
  const next = queue.shift()
  if (next) next()
}

/**
 * 解析并缓存一张卡的媒体形态。并发调用共享同一个 Promise——
 * 预载与卡片自身激活可能同时触发，不能重复拉 README。
 */
export function resolveMediaPlan(repo: Repo): Promise<MediaPlan> {
  const hit = planCache.get(repo.full_name)
  if (hit) return Promise.resolve(hit)
  const inflight = planPending.get(repo.full_name)
  if (inflight) return inflight

  const task = (async (): Promise<MediaPlan> => {
    await acquire()
    try {
      const og = ogImage(repo.full_name)
      let md: string | null = null
      try {
        md = await getReadme(repo.full_name, repo.default_branch)
      } catch {
        md = null
      }
      const video = md ? extractHeroVideo(md, repo) : null
      const hero = md ? extractHeroImage(md, repo) : null
      const plan: MediaPlan = {
        video,
        hero,
        og,
        hasMedia: !!(video || hero),
        readme: md,
      }
      planCache.set(repo.full_name, plan)
      return plan
    } finally {
      release()
      planPending.delete(repo.full_name)
    }
  })()

  planPending.set(repo.full_name, task)
  return task
}

/**
 * 预取一张卡的全部媒体：README 主图/视频首块；og 只在需要时加载。
 * 形态判定结果一并缓存，卡片激活时无需再等 README。
 */
export async function prefetchCardMedia(repo: Repo): Promise<void> {
  const plan = await resolveMediaPlan(repo)
  if (plan.video) {
    void prefetchVideo(plan.video)
    void preloadImage(plan.og)
    return
  }
  if (plan.hero) {
    void preloadImage(plan.hero)
    return
  }
  void preloadImage(plan.og)
}
