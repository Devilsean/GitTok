import { useState } from 'react'
import { SearchIcon } from './icons'

const SUGGESTIONS = [
  'AI agent',
  'cli tool',
  'game engine',
  'self-hosted',
  'web framework',
  'llm',
  'editor',
  'algorithm',
  'crawler',
  'raspberry pi',
]

const RECENT_KEY = 'gittok_recent_searches'

function loadRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown[]
    return raw.filter((x): x is string => typeof x === 'string').slice(0, 8)
  } catch {
    return []
  }
}

export function SearchChooser({ onSubmit }: { onSubmit: (keyword: string) => void }) {
  const [kw, setKw] = useState('')
  const [recent, setRecent] = useState<string[]>(loadRecent)

  function submit(value: string) {
    const t = value.trim()
    if (!t) return
    const next = [t, ...recent.filter((x) => x !== t)].slice(0, 8)
    setRecent(next)
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      /* 存储不可用时忽略 */
    }
    onSubmit(t)
  }

  function clearRecent() {
    setRecent([])
    try {
      localStorage.removeItem(RECENT_KEY)
    } catch {
      /* 忽略 */
    }
  }

  return (
    <div className="viewer-wrap">
      <div className="search-page">
        <div className="search-sticky">
          <div className="search-bar">
            <SearchIcon size={20} />
            <input
              className="search-input"
              autoFocus
              placeholder="搜索仓库，如 terminal ui"
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit(kw)
              }}
            />
            <button
              className="btn accent search-go"
              onClick={() => submit(kw)}
              disabled={!kw.trim()}
            >
              搜索
            </button>
          </div>
        </div>

        <div className="search-body">
          {recent.length > 0 && (
            <section className="search-section">
              <div className="search-section-head">
                <h3>最近搜索</h3>
                <button className="link-btn" onClick={clearRecent}>
                  清空
                </button>
              </div>
              <div className="search-chips">
                {recent.map((item) => (
                  <button key={item} className="chip" onClick={() => submit(item)}>
                    {item}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="search-section">
            <div className="search-section-head">
              <h3>大家都在搜</h3>
              <span className="muted">试试这些方向</span>
            </div>
            <div className="search-trending">
              {SUGGESTIONS.map((item, i) => (
                <button key={item} className="search-trend-row" onClick={() => submit(item)}>
                  <span className={`trend-rank ${i < 3 ? 'top' : ''}`}>{i + 1}</span>
                  <span className="trend-text">{item}</span>
                  <SearchIcon size={16} />
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
