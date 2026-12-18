import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useStarGrowth } from '../hooks/useStarGrowth'
import type { FeedItem } from '../feeds'
import { formatCount, timeAgo } from '../utils/format'
import { buzz } from '../utils/haptics'
import { langColor } from '../utils/langColors'
import { assessRepoRisk } from '../utils/quality'
import { pushToast } from '../utils/toast'
import { hasLocal, toggleLocal } from '../utils/store'
import { ActionBar } from './ActionBar'
import { CardMedia } from './CardMedia'
import { CommentsDrawer } from './CommentsDrawer'
import { HeartIcon } from './icons'

/** 爱心爆发：主心 + 7 颗四散的小心，seeds 保证爆发期间重渲染不闪变 */
interface Burst {
  id: number
  x: number
  y: number
  seeds: number[]
}

const MINI_HEARTS = 7

export function RepoCard({
  item,
  active,
  index,
  showRank,
  showGrowth,
  onTopic,
  onAuthor,
}: {
  item: FeedItem
  active: boolean
  index: number
  showRank: boolean
  /** 是否展示「近 7 天涨星」徽标（仅热门/新鲜流开启） */
  showGrowth?: boolean
  /** 点话题标签：站内切入对应频道流（TikTok 式 hashtag 闭环） */
  onTopic?: (topic: string) => void
  /** 点作者：站内切入该作者的仓库流 */
  onAuthor?: (login: string) => void
}) {
  const { repo, reason } = item
  const color = langColor(repo.language)
  const risk = assessRepoRisk(repo)
  // 真实增速（近 7 天新增星数，官方周度端点）。
  // undefined = 还在加载，null = 该仓库没有周度数据，数字 = 真实增量
  const growth = useStarGrowth(repo.full_name, active && !!showGrowth)
  const [bursts, setBursts] = useState<Burst[]>([])
  const burstSeq = useRef(0)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [descOpen, setDescOpen] = useState(false)
  const cardRef = useRef<HTMLElement>(null)
  const lastTapRef = useRef<{ t: number; x: number; y: number } | null>(null)

  const fireBurst = useCallback((x: number, y: number) => {
    const burst: Burst = {
      id: burstSeq.current++,
      x,
      y,
      seeds: Array.from({ length: MINI_HEARTS }, () => Math.random()),
    }
    setBursts((prev) => [...prev, burst])
    window.setTimeout(() => setBursts((prev) => prev.filter((b) => b.id !== burst.id)), 1100)
  }, [])

  const likeAt = useCallback(
    (x: number, y: number) => {
      fireBurst(x, y)
      buzz()
      if (!hasLocal('gittok_likes', repo.id)) {
        toggleLocal('gittok_likes', repo)
        pushToast('点赞 ❤️（保存在本地）')
      }
    },
    [fireBurst, repo],
  )

  // 双击点赞：pointer 事件手动判双击——移动端 dblclick 不可靠，
  // 且系统双击缩放会抢走事件（配合 CSS touch-action: manipulation）
  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return
    const el = e.target as HTMLElement
    if (el.closest('a, button, input, textarea, .action-bar, .readme-panel, .digest-card, .comments-sheet')) return
    const now = performance.now()
    const last = lastTapRef.current
    if (last && now - last.t < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 48) {
      lastTapRef.current = null
      const rect = e.currentTarget.getBoundingClientRect()
      likeAt(e.clientX - rect.left, e.clientY - rect.top)
    } else {
      lastTapRef.current = { t: now, x: e.clientX, y: e.clientY }
    }
  }

  // L 键点赞：爱心在卡片中央爆发，与双击同一动效
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (document.querySelector('.comments-backdrop')) return
      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault()
        const rect = cardRef.current?.getBoundingClientRect()
        likeAt(rect ? rect.width / 2 : 0, rect ? rect.height * 0.42 : 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, likeAt])

  // 增速徽标：只在「近 7 天涨星 ≥ 10」时显示。
  // 阈值不是为了好看——低于 10 个星的周增量在噪声范围内，
  // 显示「近 7 天 +2★」会让用户以为是 2000。
  const growthValue = showGrowth && typeof growth === 'number' && growth >= 10 ? growth : null
  const hasBadges = showRank || !!reason || growthValue !== null || risk.suspicious
  const openAuthor = () => (onAuthor ? onAuthor(repo.owner.login) : window.open(repo.owner.html_url, '_blank'))
  const openTopic = (t: string) =>
    onTopic ? onTopic(t) : window.open(`https://github.com/topics/${t}`, '_blank')

  return (
    <article
      ref={cardRef}
      className={`slide ${active ? 'active' : ''}`}
      data-slide
      data-index={index}
      style={{
        background: `radial-gradient(1000px 640px at 88% -8%, ${color}22, transparent 62%),
          radial-gradient(800px 500px at 8% 108%, ${color}14, transparent 58%),
          linear-gradient(180deg, #08090c 0%, #000 72%)`,
      }}
      onPointerDown={onPointerDown}
    >
      <div className="card-inner">
        <CardMedia repo={repo} active={active} />

        <header className="caption">
          {hasBadges && (
            <div className="hook-badges">
              {showRank && <span className="pill rank">#{index + 1}</span>}
              {reason && <span className="pill reason">{reason}</span>}
              {growthValue !== null && (
                <span className="pill growth" title="最近 7 天新增 Star 数（GitHub 官方周度数据）">
                  近7天 +{formatCount(growthValue)}
                </span>
              )}
              {risk.suspicious && (
                <span className="pill risk" title={risk.reason}>
                  谨慎打开
                </span>
              )}
            </div>
          )}

          <div className="owner-row">
            <button
              className="owner-chip"
              onClick={openAuthor}
              title={`刷 ${repo.owner.login} 的仓库`}
            >
              <span className="owner-link">{repo.owner.login}</span>
            </button>
            <span className="dot">·</span>
            <span className="muted">{timeAgo(repo.created_at)}创建</span>
            {repo.archived && <span className="archived-tag">已归档</span>}
          </div>

          <h2 className="repo-name">
            <a href={repo.html_url} target="_blank" rel="noreferrer" title="在 GitHub 打开">
              {repo.full_name}
            </a>
          </h2>

          {repo.description && (
            <>
              <p className={`desc ${descOpen ? 'open' : ''}`}>{repo.description}</p>
              {repo.description.length > 100 && (
                <button className="desc-more" onClick={() => setDescOpen((v) => !v)}>
                  {descOpen ? '收起 ▴' : '展开 ▾'}
                </button>
              )}
            </>
          )}

          <div className="meta-row">
            {repo.language && (
              <span className="meta-item lang-pill">
                <span className="lang-dot" style={{ background: color }} />
                {repo.language}
              </span>
            )}
            <span className="meta-item star-count">★ {repo.stargazers_count.toLocaleString()}</span>
            <span className="meta-item">⑂ {repo.forks_count.toLocaleString()}</span>
            {repo.topics && repo.topics.length > 0 && (
              <span className="topics">
                {repo.topics.slice(0, 3).map((t) => (
                  <button key={t} className="topic" onClick={() => openTopic(t)} title={`刷 #${t} 频道`}>
                    #{t}
                  </button>
                ))}
              </span>
            )}
          </div>

          <div className="sound-bar">
            <span className="disc" />
            <span className="sound-text">
              {repo.language ? `${repo.language} · ` : ''}★ {formatCount(repo.stargazers_count)} ·{' '}
              {timeAgo(repo.pushed_at)}更新
            </span>
          </div>
        </header>

        <ActionBar
          repo={repo}
          active={active}
          onAuthor={() => openAuthor()}
          onComments={() => setCommentsOpen(true)}
        />
        {bursts.map((b) => (
          <span key={b.id} className="like-burst" style={{ left: b.x, top: b.y }}>
            <span className="burst-heart">
              <HeartIcon size={92} filled />
            </span>
            {b.seeds.map((s, i) => (
              <span
                key={i}
                className="burst-mini"
                style={
                  {
                    '--ang': `${i * (360 / MINI_HEARTS) + (s * 24 - 12)}deg`,
                    '--dist': `${44 + s * 40}px`,
                    '--s': 0.55 + s * 0.4,
                    animationDelay: `${s * 0.08}s`,
                  } as CSSProperties
                }
              >
                <HeartIcon size={18} filled />
              </span>
            ))}
          </span>
        ))}
      </div>
      {commentsOpen && <CommentsDrawer repo={repo} onClose={() => setCommentsOpen(false)} />}
    </article>
  )
}
