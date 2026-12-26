import { statfs } from 'node:fs/promises'
import { isAbsolute } from 'node:path'

type FilesystemStats = {
  blocks: bigint
  bfree: bigint
  bavail: bigint
  bsize: bigint
  files: bigint
  ffree: bigint
}
type Status = 'UP' | 'DEGRADED' | 'DOWN'
type StorageProbe = { target: 'storage'; status: Status; latencyMs: number; detail: string }

function usedPercent(used: bigint, total: bigint): number {
  return Number((used * 100n + total - 1n) / total)
}

export function storagePressure(s: FilesystemStats) {
  if (s.blocks <= 0n || s.bsize <= 0n || s.bfree < 0n || s.bavail < 0n
      || s.bfree > s.blocks || s.bavail > s.bfree || s.files < 0n || s.ffree < 0n || s.ffree > s.files) {
    throw new Error('Invalid filesystem counters')
  }
  const used = s.blocks - s.bfree
  const allocatable = used + s.bavail
  if (allocatable <= 0n) throw new Error('Filesystem has no allocatable capacity')
  const usedPct = usedPercent(used, allocatable)
  const inodePct = s.files > 0n ? usedPercent(s.files - s.ffree, s.files) : null
  const pressure = Math.max(usedPct, inodePct ?? 0)
  const status: Status = pressure >= 95 ? 'DOWN' : pressure >= 85 ? 'DEGRADED' : 'UP'
  return { status, usedPct, inodePct, freeBytes: s.bavail * s.bsize }
}

export async function probeStorage(
  path = process.env.IEVENTPLUX_MONITOR_STORAGE_PATH,
  read: (path: string) => Promise<FilesystemStats> = (path) => statfs(path, { bigint: true }),
): Promise<StorageProbe | null> {
  if (!path) return null
  const start = Date.now()
  if (!isAbsolute(path)) return { target: 'storage', status: 'DEGRADED', latencyMs: 0, detail: 'Filesystem monitoring needs an absolute directory.' }
  try {
    const s = storagePressure(await read(path))
    const tenthsGiB = s.freeBytes * 10n / (1024n ** 3n)
    const free = `${tenthsGiB / 10n}.${tenthsGiB % 10n}`
    const detail = `${s.usedPct}% disk used · ${free} GiB available${s.inodePct == null ? '' : ` · ${s.inodePct}% inodes used`}`
    return { target: 'storage', status: s.status, latencyMs: Date.now() - start, detail }
  } catch {
    return { target: 'storage', status: 'DEGRADED', latencyMs: Date.now() - start, detail: 'Filesystem capacity could not be read.' }
  }
}
