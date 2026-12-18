import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useFeed } from '../hooks/useFeed'
import { useSnapScroll } from '../hooks/useSnapScroll'
import type { Feed } from '../feeds'
import { prefetchGrowth } from '../utils/growth'
import { prefetchCardMedia } from '../utils/mediaCache'
import { bumpSeen, markRepoSeen } from '../utils/seen'
import { RepoCard } from './RepoCard'
import { ErrorBoundary } from './ErrorBoundary'

interface Props {
  feed: Feed | null
  /** 当前 Tab 是否激活（未激活不加载、不响应手势） */
  active: boolean
  /** 顶部覆盖层（时间窗切换 / 筛选 chip 等） */
  overlay?: ReactNode
  /** 点话题标签：站内切入对应频道流 */
  onTopic?: (topic: string) => void
  /** 点作者：站内切入该作者的仓库流 */
  onAuthor?: (login: string) => void
}

const POS_PREFIX = 'gittok_pos:'

function savePos(feedKey: string, idx: number): void {
  try {
    localStorage.setItem(POS_PREFIX + feedKey, String(idx))
    // 控制总量，避免搜索等一次性流把存储撑爆
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(POS_PREFIX))
    for (const k of keys.slice(0, keys.length - 40)) localStorage.removeItem(k)
  } catch {
    /* 存储不可用时忽略 */
  }
}

function loadPos(feedKey: string): number {
  try {
    const v = Number(localStorage.getItem(POS_PREFIX + feedKey))
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
  } catch {
    return 0
  }
}

/**
 * TikTok 式全屏竖向信息流：
 * - CSS scroll-snap 吸附 + 滚轮/键盘逐卡翻页（触摸设备走原生惯性滚动）
 * - IntersectionObserver 追踪当前卡片，驱动 README 懒加载与预取
 * - 底部进度条、首次滑动引导、"已刷"计数
 * - 同 Tab 切走再切回时保留浏览位置（父组件保持挂载、仅隐藏）
 */
export function FeedViewer({ feed, active, overlay, onTopic, onAuthor }: Props) {
  const { items, status, error, retryAfterSec, loadMore } = useFeed(feed, active)
  const containerRef = useRef<HTMLDivElement>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const indexRef = useRef(0)
  const startedKeyRef = useRef('')
  const seenMaxRef = useRef(0)
  // 待恢复的浏览位置：feed 切换时读出，内容就绪后跳转一次
  const pendingRestoreRef = useRef(0)
  const [hintDone, setHintDone] = useState(() => localStorage.getItem('gittok_hint_seen') === '1')
  // 位置指示：翻页时短暂显示，随后淡出（TikTok 不会一直告诉你刷到第几个）
  const [posFlash, setPosFlash] = useState(false)
  // 限额退避倒计时：>0 时禁止手动重试并每秒递减，归零后自动重试一次
  const [cooldown, setCooldown] = useState(0)

  // feed 切换时回到顶部
  useEffect(() => {
    containerRef.current?.scrollTo({ top: 0 })
    indexRef.current = 0
    seenMaxRef.current = 0
    setActiveIndex(0)
    pendingRestoreRef.current = feed ? loadPos(feed.key) : 0
  }, [feed?.key])

  // 首次激活该 Tab 时开始加载
  useEffect(() => {
    if (!active || !feed) return
    if (startedKeyRef.current === feed.key) return
    startedKeyRef.current = feed.key
    void loadMore()
  }, [active, feed, loadMore])

  // 快滑到底部前预取下一页
  useEffect(() => {
    if (status === 'ready' && items.length - activeIndex <= 5) void loadMore()
  }, [status, items.length, activeIndex, loadMore])

  // 限额退避：进入限额错误态时启动倒计时，期间禁用手动重试，
  // 限额退避：进入限额错误态时启动倒计时，期间禁用手动重试。
  // 没有退避时，用户在限额期间反复点「重试」会不断打出注定失败的请求，
  // 既拿不到结果又白白消耗本轮窗口的机会。
  //
  // 只倒计时不自动重试：自动重试会与 status 的 error→loading→error 循环
  // 耦合，打出高频失败请求（实测 0.1s 一次）。倒计时结束只恢复按钮可用，
  // 由用户决定何时再试。
  //
  // 倒计时按「截止时刻」而非「每次重置」：失败重试会让 status 在
  // error↔loading 间摆动，若每次都重置倒计时，秒数永远归不了零。
  const retryDeadlineRef = useRef(0)
  useEffect(() => {
    if (status !== 'error') return
    if (retryAfterSec <= 0) {
      // 非限额错误（网络/鉴权等）：按钮立即可用
      setCooldown(0)
      retryDeadlineRef.current = 0
      return
    }
    if (retryDeadlineRef.current === 0) {
      retryDeadlineRef.current = Date.now() + retryAfterSec * 1000
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((retryDeadlineRef.current - Date.now()) / 1000))
      setCooldown(left)
      if (left <= 0) window.clearInterval(timer)
    }
    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [status, retryAfterSec])

  // 换流时清掉退避截止时间，新流从干净状态开始
  useEffect(() => {
    retryDeadlineRef.current = 0
    setCooldown(0)
  }, [feed?.key])

  // 媒体预载 + 形态预解析：og 图 / README / 主图 / 视频首块。
  //
  // 窗口取当前卡前后各 2 张（含当前）。卡片激活时若形态未就绪，
  // 会先渲染骨架再切成主图/引言，造成跳变——预解析让缓存先于激活就绪。
  // 窗口不宜开太大：每张卡要拉一次 README，闸门只允许 4 个并发，
  // 开太大反而拖慢首屏。
  useEffect(() => {
    for (let d = -2; d <= 2; d++) {
      const near = items[activeIndex + d]
      if (near) void prefetchCardMedia(near.repo)
    }
  }, [items, activeIndex])

  // 增速预取窗口：只提前 1 张。
  //
  // 窗口开大没有意义——每个仓库每天只查一次，成本按"看过的不同仓库数"计，
  // 预取窗口只是把请求提前，不会变多（但会为跳过的仓库白花配额）。
  // 提前 1 张的意义是：徽标在卡片变成激活卡之前就已经渲染好，
  // 不会在用户注视下突然冒出来造成跳动。
  useEffect(() => {
    if (!feed?.showGrowth) return
    for (let d = 0; d <= 1; d++) {
      const near = items[activeIndex + d]
      if (near) void prefetchGrowth(near.repo.full_name)
    }
  }, [items, activeIndex, feed?.showGrowth])

  // 翻页时短暂显示"第 N 个"，1.6s 后淡出
  useEffect(() => {
    if (!active || items.length === 0) return
    setPosFlash(true)
    const t = window.setTimeout(() => setPosFlash(false), 1600)
    return () => window.clearTimeout(t)
  }, [active, activeIndex, items.length])

  // "已刷"计数 + 首次滑动引导
  useEffect(() => {
    if (!active) return
    if (activeIndex > seenMaxRef.current) {
      bumpSeen(activeIndex - seenMaxRef.current)
      seenMaxRef.current = activeIndex
    }
    if (activeIndex > 0 && !hintDone) {
      localStorage.setItem('gittok_hint_seen', '1')
      setHintDone(true)
    }
  }, [active, activeIndex, hintDone])

  const currentRepoId = items[activeIndex]?.repo.id
  useEffect(() => {
    if (!active || currentRepoId === undefined) return
    markRepoSeen(currentRepoId)
  }, [active, currentRepoId])

  // 记住刷到的位置：刷新 / 切走再回来都能接着刷
  useEffect(() => {
    if (!active || !feed || items.length === 0 || activeIndex <= 0) return
    savePos(feed.key, activeIndex)
  }, [active, feed, activeIndex, items.length])

  // 追踪当前可见卡片
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting || en.intersectionRatio < 0.6) continue
          const idx = Number((en.target as HTMLElement).dataset.index)
          if (!Number.isNaN(idx)) {
            indexRef.current = idx
            setActiveIndex(idx)
          }
        }
      },
      { root: el, threshold: [0.6] },
    )
    el.querySelectorAll('[data-slide]').forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [items.length, status, feed?.key])

  const goTo = useCallback(
    (i: number, behavior: ScrollBehavior = 'smooth') => {
      const el = containerRef.current
      if (!el || items.length === 0) return
      const clamped = Math.max(0, Math.min(i, items.length - 1))
      el.querySelector<HTMLElement>(`[data-index="${clamped}"]`)?.scrollIntoView({
        behavior,
        block: 'start',
      })
    },
    [items.length],
  )

  // 内容就绪后恢复上次的位置（记录的位置已看过，不计入"已刷"）
  useEffect(() => {
    const target = pendingRestoreRef.current
    if (!active || target <= 0 || items.length === 0) return
    if (target < items.length) {
      pendingRestoreRef.current = 0
      seenMaxRef.current = target
      // 直接同步状态，不等 IntersectionObserver 确认（避免进度条闪烁，
      // 也覆盖 IO 回调被推迟的环境）
      indexRef.current = target
      setActiveIndex(target)
      goTo(target, 'auto')
    } else if (status === 'done') {
      // 记录的位置已超出本次能加载到的内容，放弃恢复
      pendingRestoreRef.current = 0
    }
  }, [active, status, items.length, goTo])

  useSnapScroll({ containerRef, indexRef, goTo, enabled: active })

  return (
    <section className="viewer-wrap" style={{ display: active ? 'block' : 'none' }}>
      <div className="viewer" ref={containerRef}>
        {items.map((item, i) => (
          <ErrorBoundary
            key={item.repo.id}
            fallback={
              <article className="slide" data-slide data-index={i}>
                <div className="slide-center">
                  <div className="center-msg">
                    <div className="emoji">⚠️</div>
                    <p className="muted">这张卡加载失败，继续下滑看看别的</p>
                  </div>
                </div>
              </article>
            }
          >
            <RepoCard
              item={item}
              active={active && i === activeIndex}
              index={i}
              showRank={feed?.showRank ?? false}
              showGrowth={feed?.showGrowth ?? false}
              onTopic={onTopic}
              onAuthor={onAuthor}
            />
          </ErrorBoundary>
        ))}

        {items.length === 0 && (status === 'idle' || status === 'loading') && (
          <div className="slide slide-center">
            <div className="center-msg">
              <div className="spinner" />
              <p className="muted">正在加载仓库…</p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="slide slide-center">
            <div className="center-msg">
              <div className="emoji">⚠️</div>
              <p className="muted">{error}</p>
              {cooldown > 0 ? (
                <button className="btn accent" disabled>
                  {cooldown} 秒后可重试
                </button>
              ) : (
                <button className="btn accent" onClick={() => void loadMore()}>
                  重试
                </button>
              )}
            </div>
          </div>
        )}

        {status === 'done' && items.length === 0 && (
          <div className="slide slide-center">
            <div className="center-msg">
              <div className="emoji">🕳️</div>
              <p className="muted">没有找到相关仓库</p>
            </div>
          </div>
        )}

        {status === 'done' && items.length > 0 && (
          <div className="slide slide-center">
            <div className="center-msg">
              <div className="emoji">🎉</div>
              <p className="muted">已经到底啦，去别的频道逛逛吧</p>
            </div>
          </div>
        )}
      </div>

      {overlay}

      {active && items.length > 0 && (
        <div
          className={`feed-pos ${posFlash ? 'show' : ''}`}
          title={`当前刷到第 ${activeIndex + 1} 个，本流已加载 ${items.length} 个；继续下滑会自动加载更多`}
        >
          第 {activeIndex + 1} 个
        </div>
      )}

      {active && !hintDone && items.length > 0 && activeIndex === 0 && (
        <div className="swipe-hint">
          <span className="hint-arrow">︿</span> 滚轮 · ↑↓ · 滑动 切换 <span className="hint-arrow">﹀</span>
        </div>
      )}
    </section>
  )
}
