import { describe, expect, test } from 'bun:test'
import { probeStorage, storagePressure } from './storage-probe'

const sample = { blocks: BigInt(1000), bfree: BigInt(100), bavail: BigInt(50), bsize: BigInt(4096), files: BigInt(1000), ffree: BigInt(300) }

describe('filesystem headroom', () => {
  test('compares usable non-root headroom, not raw free blocks', () => {
    expect(storagePressure(sample)).toEqual({ status: 'DOWN', usedPct: 95, inodePct: 70, freeBytes: BigInt(204800) })
  })

  test('warns at 85%, is critical at 95%, and detects inode exhaustion', () => {
    expect(storagePressure({ ...sample, bfree: BigInt(160), bavail: BigInt(160) }).status).toBe('UP')
    expect(storagePressure({ ...sample, bfree: BigInt(150), bavail: BigInt(150) }).status).toBe('DEGRADED')
    expect(storagePressure({ ...sample, bfree: BigInt(400), bavail: BigInt(400), ffree: BigInt(30) }).status).toBe('DOWN')
    expect(storagePressure({ ...sample, bfree: BigInt(400), bavail: BigInt(400), files: BigInt(0), ffree: BigInt(0) }).inodePct).toBe(null)
  })

  test('does not misreport unavailable or malformed filesystem stats', async () => {
    expect(await probeStorage(undefined)).toBeNull()
    expect((await probeStorage('relative-path'))?.status).toBe('DEGRADED')
    expect((await probeStorage('/tmp', async () => { throw new Error('sensitive path') }))?.detail)
      .toBe('Filesystem capacity could not be read.')
    expect(() => storagePressure({ ...sample, blocks: BigInt(0) })).toThrow()
    expect((await probeStorage('/tmp'))?.target).toBe('storage')
  })
})
