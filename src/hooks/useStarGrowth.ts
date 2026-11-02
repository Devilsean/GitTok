import { useEffect, useSyncExternalStore } from 'react'
import { getGrowthValue, prefetchGrowth, subscribeGrowth } from '../utils/growth'

/**
 * 订阅某仓库的星数增速。
 *
 * 返回值语义：
 * - `undefined`：还没有数据（未请求 / 请求中）
 * - `null`：确认没有周度数据（仓库太新或端点无记录）
 * - 数字：最近 7 天新增星数
 */
export function useStarGrowth(fullName: string, active: boolean): number | null | undefined {
  const value = useSyncExternalStore(
    subscribeGrowth,
    () => getGrowthValue(fullName),
    () => undefined,
  )

  // 只在卡片真正被看到时才去拉增速。
  // 触发条件用"进入视野"而不是"渲染"——一屏渲染 15 张卡，
  // 全都去查就是 15 次 core 请求，而用户可能只看 3 张。
  useEffect(() => {
    if (!active) return
    void prefetchGrowth(fullName)
  }, [active, fullName])

  return value
}
