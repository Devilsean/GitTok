import { useSyncExternalStore } from 'react'

const KEY = 'gittok_seen'
const REPO_KEY = 'gittok_seen_repos'
const MAX_REPOS = 500
const TTL_MS = 90 * 86_400_000

let listeners = new Set<() => void>()
let snapshot = Number(localStorage.getItem(KEY) ?? 0)

type SeenMap = Record<string, number>

function loadSeen(): SeenMap {
  try {
    const raw = JSON.parse(localStorage.getItem(REPO_KEY) ?? '{}') as Record<string, unknown>
    const now = Date.now()
    const out: SeenMap = {}
    for (const [id, ts] of Object.entries(raw)) {
      if (typeof ts === 'number' && Number.isFinite(ts) && now - ts < TTL_MS) out[id] = ts
    }
    return out
  } catch {
    return {}
  }
}

let seenRepos = loadSeen()

function persistSeen(): void {
  const entries = Object.entries(seenRepos).sort((a, b) => a[1] - b[1])
  if (entries.length > MAX_REPOS) {
    seenRepos = Object.fromEntries(entries.slice(entries.length - MAX_REPOS))
  }
  try {
    localStorage.setItem(REPO_KEY, JSON.stringify(seenRepos))
  } catch {
    /* 存储不可用时忽略：本次会话内仍然生效 */
  }
}

export function markRepoSeen(id: number): void {
  seenRepos[String(id)] = Date.now()
  persistSeen()
}

export function isRepoSeen(id: number): boolean {
  return seenRepos[String(id)] !== undefined
}

export function getSeenRepoCount(): number {
  return Object.keys(seenRepos).length
}

export function clearSeenHistory(): void {
  seenRepos = {}
  try {
    localStorage.removeItem(REPO_KEY)
  } catch {
    /* 忽略 */
  }
}

function emit(): void {
  listeners.forEach((l) => l())
}

export function bumpSeen(n: number): void {
  if (n <= 0) return
  snapshot = snapshot + n
  localStorage.setItem(KEY, String(snapshot))
  emit()
}

export function useSeen(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => snapshot,
    () => snapshot,
  )
}
