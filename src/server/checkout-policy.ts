import { errors } from './api'

// Deliberately below PostgreSQL's signed 32-bit Int limit. Bound gross,
// discounts and net independently, not only the discounted order total.
export const MAX_CHECKOUT_MINOR = 2_000_000_000
export function checkedMinor(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_CHECKOUT_MINOR) throw errors.badRequest('Order amount is invalid or too large.')
  return value
}
export function promotionHasCapacity(used: number, held: number, max: number): boolean {
  return [used, held, max].every(Number.isSafeInteger) && used >= 0 && held >= 0 && max > 0 && used < max && held < max - used
}
export function checkoutPromotionDiscount(subtotal: number, pctOff: number | null, amountOffMinor: number | null): number {
  checkedMinor(subtotal)
  if (pctOff !== null && amountOffMinor === null && Number.isSafeInteger(pctOff) && pctOff >= 1 && pctOff <= 90) return Math.round(subtotal * pctOff / 100)
  if (pctOff === null && amountOffMinor !== null && Number.isSafeInteger(amountOffMinor) && amountOffMinor > 0) return Math.min(checkedMinor(amountOffMinor), subtotal)
  throw errors.badRequest('Invalid discount configuration.')
}
export interface CheckoutLine { ticketTypeId: string; qty: number }

/** Refuse duplicated and fractional line items *before* touching inventory.
 * Every quantity must be a real integer, not rounded or coerced downwards.
 */
export function normalizeCheckoutLines(items: unknown): CheckoutLine[] {
  if (!Array.isArray(items) || items.length === 0) throw errors.badRequest('Select at least one ticket type.')
  if (items.length > 6) throw errors.badRequest('You can select at most six different ticket types.')
  const seen = new Set<string>()
  return items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw errors.badRequest('A ticket selection is invalid.')
    const value = item as Record<string, unknown>
    const ticketTypeId = value.ticketTypeId
    const qty = value.qty
    if (typeof ticketTypeId !== 'string' || !ticketTypeId.trim() || ticketTypeId.length > 100) throw errors.badRequest('A ticket type was not selected.')
    if (seen.has(ticketTypeId)) throw errors.badRequest('Each ticket type can appear only once in an order. Adjust its quantity instead.')
    seen.add(ticketTypeId)
    if (typeof qty !== 'number' || !Number.isSafeInteger(qty) || qty < 1 || qty > 10) throw errors.badRequest('Quantity must be a whole number between 1 and 10 per ticket type.')
    return { ticketTypeId, qty }
  })
}

/** Both quantities and price are integer minor units; a line discount is
 * snapshotted to the order, not recomputed after organizer policy changes.
 */
export function checkoutLinePrice(unitMinor: number, qty: number, groupMinQty: number | null, groupPctOff: number | null) {
  checkedMinor(unitMinor)
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 10) throw errors.badRequest('Invalid ticket quantity.')
  if (!(groupMinQty === null && groupPctOff === null) &&
      !(unitMinor > 0 && groupMinQty !== null && groupPctOff !== null && Number.isSafeInteger(groupMinQty) && groupMinQty >= 2 && groupMinQty <= 10 && Number.isSafeInteger(groupPctOff) && groupPctOff >= 1 && groupPctOff <= 90)) {
    throw errors.badRequest('Invalid group ticket pricing.')
  }
  const grossMinor = checkedMinor(unitMinor * qty)
  const discountMinor = groupMinQty && groupPctOff && qty >= groupMinQty ? Math.round((grossMinor * groupPctOff) / 100) : 0
  return { grossMinor, discountMinor, lineTotalMinor: grossMinor - discountMinor }
}

export function ticketQuotaRaised(previous: number, next: number): boolean {
  return previous > 0 && next === 0 || previous > 0 && next > previous
}
