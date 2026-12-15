import type { Prisma } from '@prisma/client'

export const MARKETPLACE_CATALOGUE_PAGE_SIZE = 24

export function catalogueSearch(raw: string): Prisma.MarketplaceProductWhereInput {
  const search = raw.trim().slice(0, 90)
  if (!search) return {}
  // Prisma's PostgreSQL contains uses LIKE/ILIKE: search literal user text.
  const contains = { contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const }
  return { OR: [{ name: contains }, { category: contains }, { store: { name: contains } }] }
}

export function catalogueCursor(row: { createdAt: Date; id: string }) {
  return row.createdAt.toISOString() + '~' + row.id
}

export function decodeCatalogueCursor(raw: string | null): Prisma.MarketplaceProductWhereInput | null {
  if (raw === null) return {}
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)~([A-Za-z0-9_-]{1,100})$/.exec(raw)
  if (!match) return null
  const [, timestamp, id] = match
  const createdAt = new Date(timestamp)
  if (!Number.isFinite(createdAt.getTime()) || createdAt.toISOString() !== timestamp) return null
  return { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] }
}
