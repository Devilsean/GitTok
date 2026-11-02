import { useSyncExternalStore } from 'react'
import { getRateSnapshot, subscribeRate } from '../api/github'

export function RateLimitBadge() {
  const snap = useSyncExternalStore(subscribeRate, getRateSnapshot, () => null)
  if (!snap) return null
  const pct = snap.limit > 0 ? snap.remaining / snap.limit : 0
  const cls = pct > 0.5 ? 'ok' : pct > 0.2 ? 'warn' : 'danger'
  const core =
    snap.coreRemaining !== undefined && snap.coreLimit !== undefined
      ? `；核心接口 ${snap.coreRemaining}/${snap.coreLimit}`
      : ''
  return (
    <div
      className={`rate-badge ${cls}`}
      title={`GitHub 搜索接口剩余额度${core}。搜索限额 10 次/分钟，是最容易用尽的；登录后提升为 5000 次/小时`}
    >
      API {snap.remaining}/{snap.limit}
    </div>
  )
}
