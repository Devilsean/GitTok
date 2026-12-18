import { useState } from 'react'
import { langColor } from '../utils/langColors'

export const PRESET_LANGS = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Rust',
  'Go',
  'Java',
  'C++',
  'C',
  'C#',
  'Swift',
  'Kotlin',
  'Ruby',
  'PHP',
  'Dart',
  'Vue',
  'Shell',
  'Lua',
  'Zig',
  'Haskell',
  'Elixir',
]

export const PRESET_TOPICS = [
  'ai',
  'llm',
  'agent',
  'web',
  'cli',
  'game',
  'database',
  'react',
  'nodejs',
  'machine-learning',
  'algorithm',
  'android',
  'ios',
  'devops',
  'blockchain',
  'self-hosted',
]

export function LanguageChooser({
  onPick,
}: {
  onPick: (kind: 'language' | 'topic', value: string) => void
}) {
  const [custom, setCustom] = useState('')

  function pickCustom() {
    const v = custom.trim().toLowerCase()
    if (v) onPick('topic', v)
  }

  return (
    <div className="viewer-wrap">
      <div className="channel-page">
        <header className="channel-head">
          <h1>发现频道</h1>
          <p className="muted">按语言或主题刷仓库，选一个方向开始</p>
        </header>

        <section className="channel-section">
          <div className="channel-section-head">
            <h3>编程语言</h3>
            <span className="muted">{PRESET_LANGS.length} 个</span>
          </div>
          <div className="channel-grid">
            {PRESET_LANGS.map((language) => (
              <button
                key={language}
                className="channel-row"
                onClick={() => onPick('language', language)}
              >
                <span className="channel-dot" style={{ background: langColor(language) }} />
                <span className="channel-name">{language}</span>
                <span className="channel-arrow" aria-hidden="true">
                  ›
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="channel-section">
          <div className="channel-section-head">
            <h3>主题</h3>
            <span className="muted">{PRESET_TOPICS.length} 个</span>
          </div>
          <div className="channel-grid">
            {PRESET_TOPICS.map((topic) => (
              <button key={topic} className="channel-row" onClick={() => onPick('topic', topic)}>
                <span className="channel-hash" aria-hidden="true">
                  #
                </span>
                <span className="channel-name">{topic}</span>
                <span className="channel-arrow" aria-hidden="true">
                  ›
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="channel-section">
          <div className="channel-section-head">
            <h3>自定义主题</h3>
          </div>
          <div className="channel-custom">
            <input
              className="input"
              placeholder="输入主题，如 embedding"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') pickCustom()
              }}
            />
            <button className="btn accent" onClick={pickCustom} disabled={!custom.trim()}>
              进入
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
