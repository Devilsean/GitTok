import { useSyncExternalStore } from 'react'
import { getRateSnapshot, subscribeRate } from '../api/github'

export function RateLimitBadge() {
  const snap = useSyncExternalStore(subscribeRate, getRateSnapshot, () => null)
  if (!snap) return null
  const pct = snap.limit > 0 ? snap.remaining / snap.limit : 0
  if (snap.remaining > 3 && pct > 0.25) return null
  const cls = pct > 0.5 ? 'ok' : pct > 0.2 ? 'warn' : 'danger'
  const core =
    snap.coreRemaining !== undefined && snap.coreLimit !== undefined
      ? `；核心接口 ${snap.coreRemaining}/${snap.coreLimit}`
      : ''
  return (
    <div
      className={`rate-badge ${cls}`}
      title={`GitHub 搜索接口剩余额度${core}。搜索限额未登录 10 次/分钟、登录 30 次/分钟；核心接口未登录 60 次/小时、登录 5000 次/小时`}
    >
      API {snap.remaining}/{snap.limit}
    </div>
  )
}
