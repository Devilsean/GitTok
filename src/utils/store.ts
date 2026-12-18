import { useSyncExternalStore } from 'react'
import type { Repo } from '../api/types'

/** 点赞 / 收藏的本地持久化仓库（保存完整快照，离线也能展示） */
export interface SavedRepo {
  repo: Repo
  ts: number
}

export type ListKey = 'gittok_likes' | 'gittok_collections'

const listeners = new Set<() => void>()
const caches = new Map<ListKey, SavedRepo[]>()
const idCaches = new Map<ListKey, Set<number>>()

function load(key: ListKey): SavedRepo[] {
  let items = caches.get(key)
  if (!items) {
    try {
      items = JSON.parse(localStorage.getItem(key) ?? '[]') as SavedRepo[]
    } catch {
      items = []
    }
    caches.set(key, items)
    idCaches.set(key, new Set(items.map((x) => x.repo.id)))
  }
  return items
}

function ids(key: ListKey): Set<number> {
  load(key)
  return idCaches.get(key) ?? new Set<number>()
}

function save(key: ListKey, items: SavedRepo[]): void {
  caches.set(key, items)
  idCaches.set(key, new Set(items.map((x) => x.repo.id)))
  localStorage.setItem(key, JSON.stringify(items))
  listeners.forEach((l) => l())
}

function hasIn(key: ListKey, id: number): boolean {
  return ids(key).has(id)
}

function toggleIn(key: ListKey, repo: Repo): boolean {
  if (hasIn(key, repo.id)) {
    save(
      key,
      load(key).filter((x) => x.repo.id !== repo.id),
    )
    return false
  }
  save(key, [{ repo, ts: Date.now() }, ...load(key)])
  return true
}

function removeIn(key: ListKey, id: number): void {
  save(
    key,
    load(key).filter((x) => x.repo.id !== id),
  )
}

export interface LocalListApi {
  items: SavedRepo[]
  has: (id: number) => boolean
  toggle: (repo: Repo) => boolean
  remove: (id: number) => void
}

function api(key: ListKey): Omit<LocalListApi, 'items'> {
  return {
    has: (id) => hasIn(key, id),
    toggle: (repo) => toggleIn(key, repo),
    remove: (id) => removeIn(key, id),
  }
}

export function hasLocal(key: ListKey, id: number): boolean {
  return hasIn(key, id)
}

export function toggleLocal(key: ListKey, repo: Repo): boolean {
  return toggleIn(key, repo)
}

const EMPTY: SavedRepo[] = []

export function useLocalList(key: ListKey): LocalListApi {
  const items = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => load(key),
    () => EMPTY,
  )
  return { items, ...api(key) }
}

export function useLocalHas(key: ListKey, id: number): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => hasIn(key, id),
    () => false,
  )
}
