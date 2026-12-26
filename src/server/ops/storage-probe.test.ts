import { describe, expect, test } from 'bun:test'
import { probeStorage, storagePressure } from './storage-probe'

const sample = { blocks: 1000n, bfree: 100n, bavail: 50n, bsize: 4096n, files: 1000n, ffree: 300n }

describe('filesystem headroom', () => {
  test('compares usable non-root headroom, not raw free blocks', () => {
    expect(storagePressure(sample)).toEqual({ status: 'DOWN', usedPct: 95, inodePct: 70, freeBytes: 204800n })
  })

  test('warns at 85%, is critical at 95%, and detects inode exhaustion', () => {
    expect(storagePressure({ ...sample, bfree: 160n, bavail: 160n }).status).toBe('UP')
    expect(storagePressure({ ...sample, bfree: 150n, bavail: 150n }).status).toBe('DEGRADED')
    expect(storagePressure({ ...sample, bfree: 400n, bavail: 400n, ffree: 30n }).status).toBe('DOWN')
    expect(storagePressure({ ...sample, bfree: 400n, bavail: 400n, files: 0n, ffree: 0n }).inodePct).toBe(null)
  })

  test('does not misreport unavailable or malformed filesystem stats', async () => {
    expect(await probeStorage(undefined)).toBeNull()
    expect((await probeStorage('relative-path'))?.status).toBe('DEGRADED')
    expect((await probeStorage('/tmp', async () => { throw new Error('sensitive path') }))?.detail)
      .toBe('Filesystem capacity could not be read.')
    expect(() => storagePressure({ ...sample, blocks: 0n })).toThrow()
    expect((await probeStorage('/tmp'))?.target).toBe('storage')
  })
})
