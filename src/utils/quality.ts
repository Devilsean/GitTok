import type { Repo } from '../api/types'

const SMALL_SIZE_KB = 32
const MIN_STARS = 50

export interface RepoRisk {
  suspicious: boolean
  reason?: string
}

export function assessRepoRisk(repo: Repo): RepoRisk {
  if (typeof repo.size !== 'number') return { suspicious: false }
  if (repo.size < SMALL_SIZE_KB && repo.forks_count === 0 && repo.stargazers_count >= MIN_STARS) {
    return {
      suspicious: true,
      reason: '仓库体积很小、没有任何 fork 但星数不低，内容可信度需要自行判断',
    }
  }
  return { suspicious: false }
}
