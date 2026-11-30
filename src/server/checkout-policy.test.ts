import { describe, expect, test } from 'bun:test'
import { checkoutLinePrice, normalizeCheckoutLines, ticketQuotaRaised, checkedMinor, checkoutPromotionDiscount, promotionHasCapacity } from './checkout-policy'

describe('checkout input safety', () => {
  test('accepts distinct bounded integer quantities', () => {
    expect(normalizeCheckoutLines([{ ticketTypeId: 'vip', qty: 5 }, { ticketTypeId: 'ga', qty: 1 }])).toEqual([{ ticketTypeId: 'vip', qty: 5 }, { ticketTypeId: 'ga', qty: 1 }])
  })
  test('does not round fractional quantities or numeric strings', () => {
    for (const qty of [0, 11, 2.9, -1, '3', null, 1e30, NaN, Infinity]) {
      expect(() => normalizeCheckoutLines([{ ticketTypeId: 'a', qty }])).toThrow()
    }
  })
  test('rejects duplicated ticket types that could bypass per-buyer caps', () => {
    expect(() => normalizeCheckoutLines([{ ticketTypeId: 'vip', qty: 3 }, { ticketTypeId: 'vip', qty: 3 }])).toThrow()
    expect(() => normalizeCheckoutLines([])).toThrow()
    expect(() => normalizeCheckoutLines(Array.from({ length: 7 }, (_, i) => ({ ticketTypeId: String(i), qty: 1 })))).toThrow()
  })
  test('group discount is based on a single ticket-type line', () => {
    expect(checkoutLinePrice(2500, 4, 3, 20)).toEqual({ grossMinor: 10000, discountMinor: 2000, lineTotalMinor: 8000 })
    expect(checkoutLinePrice(2500, 2, 3, 20).discountMinor).toBe(0)
  })
  test('switching unlimited inventory to limited is not a capacity increase', () => {
    expect(ticketQuotaRaised(0, 100)).toBe(false)
    expect(ticketQuotaRaised(100, 0)).toBe(true)
    expect(ticketQuotaRaised(100, 120)).toBe(true)
    expect(ticketQuotaRaised(100, 99)).toBe(false)
  })
})

test('financial snapshots fail closed on negative, fractional and overflowing amounts', () => {
  for (const bad of [-1, 1.5, NaN, Infinity, 2_000_000_001]) expect(() => checkedMinor(bad)).toThrow()
  expect(() => checkoutLinePrice(1_000_000_000, 3, null, null)).toThrow()
  expect(() => checkoutLinePrice(100, 0, null, null)).toThrow()
  expect(() => checkoutLinePrice(100, 2, 2, null)).toThrow()
  expect(() => checkoutLinePrice(100, 2, 2, 101)).toThrow()
  expect(checkoutLinePrice(0, 2, null, null)).toEqual({grossMinor: 0, discountMinor: 0, lineTotalMinor: 0})
  expect(checkoutPromotionDiscount(500, null, 999)).toBe(500)
  expect(checkoutPromotionDiscount(505, 10, null)).toBe(51)
  expect(() => checkoutPromotionDiscount(500, 10, 10)).toThrow()
  expect(() => checkoutPromotionDiscount(500, -1, null)).toThrow()
  expect(() => checkoutPromotionDiscount(500, null, -1)).toThrow()
})
test('finite promotion capacity includes active holds and refuses invalid counts', () => {
  expect(promotionHasCapacity(0, 0, 1)).toBe(true)
  expect(promotionHasCapacity(0, 1, 1)).toBe(false)
  expect(promotionHasCapacity(1, 0, 1)).toBe(false)
  expect(promotionHasCapacity(2, 2, 5)).toBe(true)
  expect(promotionHasCapacity(-1, 0, 2)).toBe(false)
  expect(promotionHasCapacity(0, 0, 0)).toBe(false)
  expect(promotionHasCapacity(0, 1.5, 5)).toBe(false)
})
