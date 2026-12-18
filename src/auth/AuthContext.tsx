import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getCurrentUser, getToken, setToken, AuthError } from '../api/github'
import type { GitHubUser } from '../api/types'
import { pushToast } from '../utils/toast'

interface AuthCtx {
  token: string | null
  user: GitHubUser | null
  loginOpen: boolean
  setLoginOpen: (open: boolean) => void
  /** 校验并保存会话；失败时抛错（全局 token 已回滚） */
  signInWithToken: (token: string) => Promise<void>
  signOut: () => void
}

const Ctx = createContext<AuthCtx | null>(null)

const USER_KEY = 'gittok_user'

function loadCachedUser(): GitHubUser | null {
  try {
    const raw = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as GitHubUser | null
    return raw && typeof raw.login === 'string' ? raw : null
  } catch {
    return null
  }
}

function saveCachedUser(user: GitHubUser | null): void {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
    else localStorage.removeItem(USER_KEY)
  } catch {
    /* 存储不可用时忽略 */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTok] = useState<string | null>(() => getToken())
  const [user, setUser] = useState<GitHubUser | null>(() => (getToken() ? loadCachedUser() : null))
  const [loginOpen, setLoginOpen] = useState(false)

  // 启动时校验已保存的 token
  useEffect(() => {
    if (!token) return
    let alive = true
    const verify = () => {
      getCurrentUser()
        .then((u) => {
          if (!alive) return
          setUser(u)
          saveCachedUser(u)
        })
        .catch((e) => {
          if (!alive) return
          if (e instanceof AuthError) {
            setToken(null)
            setTok(null)
            setUser(null)
            saveCachedUser(null)
          }
        })
    }
    verify()
    window.addEventListener('online', verify)
    return () => {
      alive = false
      window.removeEventListener('online', verify)
    }
    // 仅在挂载时执行一次：后续登录由 signInWithToken 直接写入 user
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const signInWithToken = useCallback(async (t: string) => {
    const previous = getToken()
    setToken(t)
    try {
      const u = await getCurrentUser()
      setTok(t)
      setUser(u)
      saveCachedUser(u)
      setLoginOpen(false)
      pushToast(`你好，${u.login}！登录成功 🎉`)
    } catch (e) {
      setToken(previous)
      throw e
    }
  }, [])

  const signOut = useCallback(() => {
    setToken(null)
    setTok(null)
    setUser(null)
    saveCachedUser(null)
    pushToast('已退出登录')
  }, [])

  const value = useMemo(
    () => ({ token, user, loginOpen, setLoginOpen, signInWithToken, signOut }),
    [token, user, loginOpen, signInWithToken, signOut],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return v
}
