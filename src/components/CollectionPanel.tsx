import { useEffect, useRef, useState } from 'react'
import { useStarGrowth } from '../hooks/useStarGrowth'
import { formatCount } from '../utils/format'
import { ogImage } from '../utils/media'
import { clearSeenHistory, getSeenRepoCount, useSeen } from '../utils/seen'
import { pushToast } from '../utils/toast'
import { useLocalList } from '../utils/store'

type Sub = 'marks' | 'likes'

/** 迷你卡片：单独一个组件才能给每张卡挂自己的增速订阅 */
function MiniCard({
  repo,
  onRemove,
}: {
  repo: import('../api/types').Repo
  onRemove: () => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const growth = useStarGrowth(repo.full_name, visible)
  const growthValue = typeof growth === 'number' && growth >= 10 ? growth : null

  useEffect(() => {
    const el = cardRef.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        setVisible(true)
        io.disconnect()
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div className="mini-card" ref={cardRef}>
      <img className="mini-og" src={ogImage(repo.full_name)} alt={`${repo.full_name} 预览图`} loading="lazy" />
      <div className="mini-head">
        <img src={repo.owner.avatar_url} className="avatar-s" alt={repo.owner.login} loading="lazy" />
        <a href={repo.html_url} target="_blank" rel="noreferrer">
          {repo.full_name}
        </a>
      </div>
      <p className="mini-desc">{repo.description ?? '（无描述）'}</p>
      <div className="mini-meta">
        ⭐ {repo.stargazers_count.toLocaleString()}
        {repo.language ? ` · ${repo.language}` : ''}
        {' · '}
        {formatCount(repo.forks_count)} forks
      </div>
      {growthValue !== null && (
        <div className="mini-growth" title="最近 7 天新增 Star 数（GitHub 官方周度数据）">
          📈 近7天 +{formatCount(growthValue)}
        </div>
      )}
      <div className="mini-actions">
        <a className="btn small" href={repo.html_url} target="_blank" rel="noreferrer">
          打开 ↗
        </a>
        <button className="btn small" onClick={onRemove}>
          移除
        </button>
      </div>
    </div>
  )
}

export function CollectionPanel() {
  const likes = useLocalList('gittok_likes')
  const marks = useLocalList('gittok_collections')
  const seen = useSeen()
  const [sub, setSub] = useState<Sub>('marks')
  const [seenCount, setSeenCount] = useState(() => getSeenRepoCount())
  const list = sub === 'likes' ? likes.items : marks.items
  const store = sub === 'likes' ? likes : marks

  return (
    <div className="mine-panel">
      <div className="mine-head">
        <button className={`chip ${sub === 'marks' ? 'active' : ''}`} onClick={() => setSub('marks')}>
          🔖 收藏 {marks.items.length}
        </button>
        <button className={`chip ${sub === 'likes' ? 'active' : ''}`} onClick={() => setSub('likes')}>
          ❤️ 点赞 {likes.items.length}
        </button>
        <span className="mine-seen muted">已刷 {seen}</span>
        {list.length > 0 && (
          <button
            className="link-btn"
            onClick={() => {
              for (const { repo } of list) store.remove(repo.id)
              pushToast('已清空')
            }}
          >
            清空
          </button>
        )}
        {seenCount > 0 && (
          <button
            className="link-btn"
            title="清除后，已看过的仓库将不再被降权"
            onClick={() => {
              clearSeenHistory()
              setSeenCount(0)
              pushToast('已清除浏览记忆')
            }}
          >
            清除已刷记录 ({seenCount})
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <div className="center-msg">
          <div className="emoji">📭</div>
          <p className="muted">还没有{sub === 'likes' ? '点赞' : '收藏'}任何仓库，去信息流里刷一刷吧</p>
        </div>
      ) : (
        <div className="cards-grid">
          {list.map(({ repo }) => (
            <MiniCard
              key={repo.id}
              repo={repo}
              onRemove={() => {
                store.remove(repo.id)
                pushToast('已移除')
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
