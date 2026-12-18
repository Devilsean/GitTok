import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Repo } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useStarGrowth } from '../hooks/useStarGrowth'
import { formatCount, timeAgo } from '../utils/format'
import { ogImage } from '../utils/media'
import { clearSeenHistory, getSeenRepoCount, useSeen } from '../utils/seen'
import { pushToast } from '../utils/toast'
import { useLocalList } from '../utils/store'
import { GitHubMark } from './icons'

type Sub = 'marks' | 'likes'

function RepoPreview({
  repo,
  onClose,
  onRemove,
}: {
  repo: Repo
  onClose: () => void
  onRemove: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const growth = useStarGrowth(repo.full_name, true)
  const growthValue = typeof growth === 'number' && growth >= 10 ? growth : null

  useFocusTrap(dialogRef)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal repo-preview"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={repo.full_name}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="repo-preview-media">
          <img src={ogImage(repo.full_name)} alt="" />
          <div className="repo-preview-scrim" />
          <button className="x repo-preview-close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>
        <div className="repo-preview-body">
          <div className="owner-row">
            <img className="avatar-s" src={repo.owner.avatar_url} alt={repo.owner.login} loading="lazy" />
            <span className="owner-link">{repo.owner.login}</span>
            <span className="dot">·</span>
            <span className="muted">{timeAgo(repo.created_at)}创建</span>
          </div>
          <h3>{repo.full_name}</h3>
          {repo.description && <p className="muted">{repo.description}</p>}
          <div className="repo-preview-meta">
            {repo.language && <span>{repo.language}</span>}
            <span>★ {formatCount(repo.stargazers_count)}</span>
            <span>⑂ {formatCount(repo.forks_count)}</span>
            {growthValue !== null && <span className="repo-preview-growth">近7天 +{formatCount(growthValue)}</span>}
          </div>
          {repo.topics && repo.topics.length > 0 && (
            <div className="repo-preview-topics">
              {repo.topics.slice(0, 6).map((topic) => (
                <span key={topic}>#{topic}</span>
              ))}
            </div>
          )}
          <div className="repo-preview-actions">
            <a className="btn accent block" href={repo.html_url} target="_blank" rel="noreferrer">
              在 GitHub 打开 ↗
            </a>
            <button className="btn block" onClick={onRemove}>
              移除
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function CollectionPanel() {
  const { user, setLoginOpen } = useAuth()
  const likes = useLocalList('gittok_likes')
  const marks = useLocalList('gittok_collections')
  const seen = useSeen()
  const [sub, setSub] = useState<Sub>('marks')
  const [seenCount, setSeenCount] = useState(() => getSeenRepoCount())
  const [menuOpen, setMenuOpen] = useState(false)
  const [preview, setPreview] = useState<Repo | null>(null)
  const list = sub === 'likes' ? likes.items : marks.items
  const store = sub === 'likes' ? likes : marks
  const tabLabel = sub === 'likes' ? '点赞' : '收藏'
  const hasMenu = list.length > 0 || seenCount > 0

  function clearCurrentList() {
    for (const { repo } of list) store.remove(repo.id)
    setMenuOpen(false)
    pushToast('已清空')
  }

  function clearSeen() {
    clearSeenHistory()
    setSeenCount(0)
    setMenuOpen(false)
    pushToast('已清除浏览记忆')
  }

  function changeSub(next: Sub) {
    setSub(next)
    setMenuOpen(false)
    setPreview(null)
  }

  return (
    <div className="mine-panel">
      <header className="mine-profile">
        <div className="mine-profile-top">
          <div className="mine-identity">
            {user ? (
              <img className="mine-avatar" src={user.avatar_url} alt={user.login} loading="lazy" />
            ) : (
              <span className="mine-avatar mine-avatar-empty" aria-hidden="true">
                <GitHubMark size={32} />
              </span>
            )}
            <div>
              <h2>{user ? `@${user.login}` : '本地收藏'}</h2>
              <p className="muted">
                {user ? 'GitHub 已连接' : '登录后可同步 Star 与个性化推荐'}
              </p>
            </div>
          </div>
          <div className="mine-actions">
            {hasMenu && (
              <button
                className="mine-more"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="更多操作"
                aria-expanded={menuOpen}
              >
                ⋯
              </button>
            )}
            {menuOpen && (
              <>
                <button
                  className="mine-menu-scrim"
                  onClick={() => setMenuOpen(false)}
                  aria-label="关闭菜单"
                />
                <div className="mine-menu">
                  {list.length > 0 && <button onClick={clearCurrentList}>清空{tabLabel}</button>}
                  {seenCount > 0 && (
                    <button onClick={clearSeen}>清除已刷记录 ({seenCount})</button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mine-stats">
          <div>
            <b>{marks.items.length}</b>
            <span>收藏</span>
          </div>
          <div>
            <b>{likes.items.length}</b>
            <span>点赞</span>
          </div>
          <div>
            <b>{seen}</b>
            <span>已刷</span>
          </div>
        </div>

        <div className="mine-tabs">
          <button className={sub === 'marks' ? 'active' : ''} onClick={() => changeSub('marks')}>
            收藏
          </button>
          <button className={sub === 'likes' ? 'active' : ''} onClick={() => changeSub('likes')}>
            点赞
          </button>
        </div>
      </header>

      {list.length === 0 ? (
        <div className="mine-empty">
          <div className="emoji">📭</div>
          <p className="muted">还没有{tabLabel}任何仓库，去信息流里刷一刷吧</p>
          {!user && (
            <button className="btn accent" onClick={() => setLoginOpen(true)}>
              登录 GitHub
            </button>
          )}
        </div>
      ) : (
        <div className="repo-grid">
          {list.map(({ repo }) => (
            <button
              key={repo.id}
              className="repo-tile"
              onClick={() => setPreview(repo)}
              title={repo.full_name}
              aria-label={`查看 ${repo.full_name}`}
            >
              <img src={ogImage(repo.full_name)} alt="" loading="lazy" decoding="async" />
              <span className="repo-tile-scrim" />
              {repo.language && <span className="repo-tile-lang">{repo.language}</span>}
              <span className="repo-tile-info">
                <span className="repo-tile-name">{repo.name}</span>
                <span className="repo-tile-meta">★ {formatCount(repo.stargazers_count)}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {preview && (
        <RepoPreview
          repo={preview}
          onClose={() => setPreview(null)}
          onRemove={() => {
            store.remove(preview.id)
            setPreview(null)
            pushToast('已移除')
          }}
        />
      )}
    </div>
  )
}
