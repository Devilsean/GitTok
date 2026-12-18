import type { ReactNode } from 'react'
import { GitHubMark, SearchIcon } from './icons'
import { RateLimitBadge } from './RateLimitBadge'
import { useAuth } from '../auth/AuthContext'

interface TopBarProps {
  onHome: () => void
  onBack?: () => void
  onSearch?: () => void
  center?: ReactNode
}

export function TopBar({ onHome, onBack, onSearch, center }: TopBarProps) {
  const { user, setLoginOpen, signOut } = useAuth()
  return (
    <header className="topbar">
      {onBack ? (
        <button
          className="nav-back-btn"
          onClick={onBack}
          title="返回上一页"
          aria-label="返回上一页"
        >
          <span className="nav-back-arrow" aria-hidden="true">
            ←
          </span>
          返回
        </button>
      ) : (
        <a
          className="brand-mark"
          href="#"
          title="GitTok · 回到热门"
          aria-label="GitTok · 回到热门"
          onClick={(e) => {
            e.preventDefault()
            onHome()
          }}
        >
          <GitHubMark size={24} />
        </a>
      )}

      {center && <div className="topbar-center">{center}</div>}

      <div className="topbar-right">
        {onSearch && (
          <button
            className="topbar-icon-btn"
            onClick={onSearch}
            title="搜索仓库"
            aria-label="搜索仓库"
          >
            <SearchIcon size={22} />
          </button>
        )}
        <RateLimitBadge />
        {user ? (
          <div className="user-chip">
            <img src={user.avatar_url} className="avatar-s" alt={user.login} title={user.login} />
            <span className="user-name">{user.login}</span>
            <button className="link-btn" onClick={signOut}>
              退出
            </button>
          </div>
        ) : (
          <button className="login-chip" onClick={() => setLoginOpen(true)}>
            登录
          </button>
        )}
      </div>
    </header>
  )
}
