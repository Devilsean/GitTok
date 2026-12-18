import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { refreshRateLimit } from './api/github'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { CollectionPanel } from './components/CollectionPanel'
import { FeedViewer } from './components/FeedViewer'
import { LanguageChooser } from './components/LanguageChooser'
import { preloadMarkdown } from './components/LazyMarkdown'
import { LoginModal } from './components/LoginModal'
import { SearchChooser } from './components/SearchChooser'
import { TabBar, type TabId } from './components/TabBar'
import { Toaster } from './components/Toaster'
import { TopBar } from './components/TopBar'
import {
  makeFreshFeed,
  makeLanguageFeed,
  makeRecommendFeed,
  makeSearchFeed,
  makeTrendingFeed,
} from './feeds'

const TRENDING_WINDOWS: { label: string; days: number }[] = [
  { label: '本周', days: 7 },
  { label: '本月', days: 30 },
  { label: '近三月', days: 90 },
]

/** 热门口径：hot=仍在活跃维护的高星项目；fresh=最近新建的新项目 */
type TrendMode = 'hot' | 'fresh'

const TAB_IDS: TabId[] = ['trending', 'language', 'search', 'recommend', 'mine']

type LangSel = { kind: 'language' | 'topic' | 'author'; value: string }

interface NavView {
  tab: TabId
  langSel: LangSel | null
  keyword: string
}

interface NavHistoryState {
  gittokNav: true
  view: NavView
  nested: boolean
}

function isNestedView(view: NavView): boolean {
  return (
    (view.tab === 'language' && view.langSel !== null) ||
    (view.tab === 'search' && view.keyword.trim() !== '')
  )
}

interface SavedSession {
  tab?: TabId
  trendMode?: TrendMode
  trendDays?: number
  langSel?: LangSel | null
  keyword?: string
}

function loadSession(): SavedSession {
  try {
    const s = JSON.parse(localStorage.getItem('gittok_session') ?? '{}') as SavedSession
    return {
      tab: s.tab && TAB_IDS.includes(s.tab) ? s.tab : undefined,
      trendMode: s.trendMode === 'fresh' ? 'fresh' : undefined,
      trendDays: TRENDING_WINDOWS.some((w) => w.days === s.trendDays) ? s.trendDays : undefined,
      langSel:
        s.langSel &&
        (s.langSel.kind === 'language' || s.langSel.kind === 'topic' || s.langSel.kind === 'author') &&
        typeof s.langSel.value === 'string'
          ? s.langSel
          : null,
      keyword: typeof s.keyword === 'string' ? s.keyword : undefined,
    }
  } catch {
    return {}
  }
}

function Shell() {
  const { user, token, setLoginOpen } = useAuth()
  const saved = useMemo(loadSession, [])
  const [tab, setTab] = useState<TabId>(saved.tab ?? 'trending')
  const [trendMode, setTrendMode] = useState<TrendMode>(saved.trendMode ?? 'hot')
  const [trendDays, setTrendDays] = useState(saved.trendDays ?? 7)
  const [langSel, setLangSel] = useState<LangSel | null>(saved.langSel ?? null)
  const [keyword, setKeyword] = useState(saved.keyword ?? '')
  // 推荐流"换一批"种子：变化时重建推荐 feed，搜索页码随之偏移
  const [recSeed, setRecSeed] = useState(0)
  // 移动端把口径与时间窗合并进一个筛选面板，避免 chip 栏横向溢出
  const [filterOpen, setFilterOpen] = useState(false)

  const viewRef = useRef<NavView>({ tab, langSel, keyword })
  viewRef.current = { tab, langSel, keyword }
  const initialViewRef = useRef<NavView>({ tab, langSel, keyword })
  const [canBack, setCanBack] = useState(() => isNestedView(initialViewRef.current))

  const applyView = useCallback((view: NavView) => {
    viewRef.current = view
    setTab(view.tab)
    setLangSel(view.langSel)
    setKeyword(view.keyword)
  }, [])

  const navigateNested = useCallback(
    (next: NavView) => {
      const state: NavHistoryState = { gittokNav: true, view: next, nested: true }
      window.history.pushState(state, '', window.location.href)
      setCanBack(true)
      applyView(next)
    },
    [applyView],
  )

  const replaceView = useCallback(
    (next: NavView, nested: boolean) => {
      const state: NavHistoryState = { gittokNav: true, view: next, nested }
      window.history.replaceState(state, '', window.location.href)
      setCanBack(nested || isNestedView(next))
      applyView(next)
    },
    [applyView],
  )

  const goBack = useCallback(() => {
    const state = window.history.state as NavHistoryState | null
    if (state?.gittokNav && state.nested) {
      window.history.back()
      return
    }
    const view = viewRef.current
    if (view.tab === 'language' && view.langSel) {
      replaceView({ tab: 'language', langSel: null, keyword: view.keyword }, false)
      return
    }
    if (view.tab === 'search' && view.keyword.trim()) {
      replaceView({ tab: 'search', langSel: view.langSel, keyword: '' }, false)
      return
    }
    replaceView({ tab: 'trending', langSel: view.langSel, keyword: view.keyword }, false)
  }, [replaceView])

  const changeTab = useCallback(
    (next: TabId) => {
      replaceView({ tab: next, langSel, keyword }, false)
    },
    [langSel, keyword, replaceView],
  )

  // 卡片上的 #话题 / 作者头像：站内直接切进对应频道流（TikTok 式闭环）
  const openTopic = useCallback(
    (topic: string) => {
      if (langSel?.kind === 'topic' && langSel.value === topic) return
      navigateNested({ tab: 'language', langSel: { kind: 'topic', value: topic }, keyword })
    },
    [langSel, keyword, navigateNested],
  )
  const openAuthor = useCallback(
    (login: string) => {
      if (langSel?.kind === 'author' && langSel.value === login) return
      navigateNested({ tab: 'language', langSel: { kind: 'author', value: login }, keyword })
    },
    [langSel, keyword, navigateNested],
  )

  const historyInitRef = useRef(false)
  useEffect(() => {
    if (!historyInitRef.current) {
      historyInitRef.current = true
      const initial = initialViewRef.current
      if (isNestedView(initial)) {
        const parent: NavView =
          initial.tab === 'language'
            ? { tab: 'language', langSel: null, keyword: initial.keyword }
            : { tab: 'search', langSel: initial.langSel, keyword: '' }
        const parentState: NavHistoryState = { gittokNav: true, view: parent, nested: false }
        const currentState: NavHistoryState = { gittokNav: true, view: initial, nested: true }
        window.history.replaceState(parentState, '', window.location.href)
        window.history.pushState(currentState, '', window.location.href)
        setCanBack(true)
      } else {
        const state: NavHistoryState = { gittokNav: true, view: initial, nested: false }
        window.history.replaceState(state, '', window.location.href)
        setCanBack(false)
      }
    }

    const onPop = (e: PopStateEvent) => {
      const state = e.state as NavHistoryState | null
      if (!state?.gittokNav) return
      applyView(state.view)
      setCanBack(state.nested || isNestedView(state.view))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [applyView])

  // 记住本次会话选择（tab / 口径 / 时间窗 / 频道 / 搜索词），刷新后接着刷
  useEffect(() => {
    localStorage.setItem(
      'gittok_session',
      JSON.stringify({ tab, trendMode, trendDays, langSel, keyword }),
    )
  }, [tab, trendMode, trendDays, langSel, keyword])

  useEffect(() => {
    void refreshRateLimit()
  }, [token])

  useEffect(() => {
    const timer = window.setTimeout(preloadMarkdown, 3000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!filterOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filterOpen])

  useEffect(() => {
    if (tab !== 'trending') setFilterOpen(false)
  }, [tab])

  const trendWindowLabel = TRENDING_WINDOWS.find((w) => w.days === trendDays)?.label ?? '本周'
  const sectionTitle =
    tab === 'language'
      ? langSel
        ? langSel.kind === 'author'
          ? `@${langSel.value}`
          : langSel.kind === 'topic'
            ? `#${langSel.value}`
            : langSel.value
        : '频道'
      : tab === 'search'
        ? keyword.trim()
          ? `🔍 ${keyword.trim()}`
          : '搜索'
        : tab === 'recommend'
          ? '推荐'
          : tab === 'mine'
            ? '我的'
            : ''

  // chip 栏溢出时打标记，让右缘渐隐提示「还能横向滚动」。
  // 窄屏上不加这层提示，用户会以为时间窗只有「本周」。
  useEffect(() => {
    const sync = () => {
      document.querySelectorAll<HTMLElement>('.chipbar').forEach((el) => {
        el.classList.toggle('is-scrollable', el.scrollWidth > el.clientWidth + 1)
      })
    }
    sync()
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [tab, trendMode, trendDays, langSel, keyword])

  const trendingFeed = useMemo(() => makeTrendingFeed(trendDays), [trendDays])
  const freshFeed = useMemo(() => makeFreshFeed(trendDays), [trendDays])
  // 热门/新鲜共用一个 FeedViewer 槽位，切换口径时靠 feed.key 变化重置
  const activeTrendFeed = trendMode === 'hot' ? trendingFeed : freshFeed
  const langFeed = useMemo(
    () => (langSel ? makeLanguageFeed(langSel.kind, langSel.value) : null),
    [langSel],
  )
  const searchFeed = useMemo(
    () => (keyword.trim() ? makeSearchFeed(keyword) : null),
    [keyword],
  )
  const recommendFeed = useMemo(
    () => (user ? makeRecommendFeed(recSeed) : null),
    [user?.login, recSeed],
  )

  return (
    <div className="app">
      <TopBar
        onHome={() => changeTab('trending')}
        onBack={canBack ? goBack : undefined}
        onSearch={() => changeTab('search')}
        center={
          tab === 'trending' ? (
            <div className="feed-tabs">
              <button
                className={`feed-tab ${trendMode === 'hot' ? 'active' : ''}`}
                onClick={() => setTrendMode('hot')}
              >
                热门
              </button>
              <button
                className={`feed-tab ${trendMode === 'fresh' ? 'active' : ''}`}
                onClick={() => setTrendMode('fresh')}
              >
                新鲜
              </button>
              <button
                className="feed-window"
                onClick={() => setFilterOpen(true)}
                title="选择时间范围"
              >
                {trendWindowLabel} <span aria-hidden="true">▾</span>
              </button>
            </div>
          ) : sectionTitle ? (
            <span className="topbar-title" title={sectionTitle}>
              {sectionTitle}
            </span>
          ) : undefined
        }
      />

      <main className="stage">
        <FeedViewer
          feed={activeTrendFeed}
          active={tab === 'trending'}
          onTopic={openTopic}
          onAuthor={openAuthor}
        />

        {tab === 'language' && !langSel ? (
          <LanguageChooser
            onPick={(kind, value) =>
              navigateNested({ tab: 'language', langSel: { kind, value }, keyword })
            }
          />
        ) : (
          <FeedViewer
            feed={langFeed}
            active={tab === 'language'}
            onTopic={openTopic}
            onAuthor={openAuthor}
            overlay={
              langSel && (
                <div className="overlay-top">
                  <div className="chipbar">
                    <button
                      className="chip"
                      onClick={() =>
                        navigateNested({ tab: 'language', langSel: null, keyword })
                      }
                    >
                      更换频道
                    </button>
                  </div>
                </div>
              )
            }
          />
        )}

        {tab === 'search' && !searchFeed ? (
          <SearchChooser
            onSubmit={(kw) => navigateNested({ tab: 'search', langSel, keyword: kw })}
          />
        ) : (
          <FeedViewer
            feed={searchFeed}
            active={tab === 'search'}
            onTopic={openTopic}
            onAuthor={openAuthor}
          />
        )}

        {user ? (
          <FeedViewer
            feed={recommendFeed}
            active={tab === 'recommend'}
            onTopic={openTopic}
            onAuthor={openAuthor}
            overlay={
              <div className="overlay-top">
                <div className="chipbar">
                  <button className="chip" onClick={() => setRecSeed((s) => s + 1)}>
                    🔄 换一批
                  </button>
                </div>
              </div>
            }
          />
        ) : (
          <div className="viewer-wrap" style={{ display: tab === 'recommend' ? 'block' : 'none' }}>
            <div className="slide slide-center">
              <div className="center-msg chooser">
                <div className="emoji">✨</div>
                <h3>为你推荐</h3>
                <p className="muted">登录 GitHub 后，根据你 Star 过的仓库推荐同类宝藏项目</p>
                <button className="btn accent" onClick={() => setLoginOpen(true)}>
                  登录 GitHub
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'mine' && <CollectionPanel />}
      </main>

      <TabBar tab={tab} onChange={changeTab} />
      <LoginModal />
      <Toaster />

      {filterOpen && tab === 'trending' && (
        <div className="modal-backdrop" onClick={() => setFilterOpen(false)}>
          <div className="modal filter-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>时间范围</h3>
              <button className="x" onClick={() => setFilterOpen(false)} aria-label="关闭">
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p className="filter-label">热门 / 新鲜的时间窗</p>
              <div className="chip-grid">
                {TRENDING_WINDOWS.map((w) => (
                  <button
                    key={w.days}
                    className={`chip ${trendDays === w.days ? 'active' : ''}`}
                    onClick={() => setTrendDays(w.days)}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              <button className="btn accent block" onClick={() => setFilterOpen(false)}>
                完成
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}
