import { db } from '@/lib/db'
import { errors } from '@/server/api'
import { PUBLIC_TEASER_WHERE, teaserImages } from '@/server/public-product-teasers'
import { catalogueCursor, catalogueSearch, decodeCatalogueCursor, MARKETPLACE_CATALOGUE_PAGE_SIZE } from '@/server/marketplace-catalogue-policy'

export async function listMarketplaceCatalogue(search: string, cursor: string | null) {
  const seek = decodeCatalogueCursor(cursor)
  if (!seek) throw errors.badRequest('Invalid marketplace catalogue cursor.')
  const rows = await db.marketplaceProduct.findMany({
    where: { AND: [PUBLIC_TEASER_WHERE, catalogueSearch(search), seek] },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MARKETPLACE_CATALOGUE_PAGE_SIZE + 1,
    select: {
      id: true, name: true, images: true, createdAt: true,
      store: { select: { slug: true, name: true } },
      variants: {
        where: { active: true },
        // Seller creation is bounded to 24 variants. One extra detects legacy overflow.
        take: 25,
        select: { priceMinor: true, currency: true, active: true },
      },
    },
  })
  const page = rows.slice(0, MARKETPLACE_CATALOGUE_PAGE_SIZE)
  return {
    items: page.map(({ id, name, images, store, variants }) => ({
      storeSlug: store.slug,
      storeName: store.name,
      product: { id, name, images: teaserImages(images), variants: variants.length <= 24 ? variants : [] },
    })),
    nextCursor: rows.length > MARKETPLACE_CATALOGUE_PAGE_SIZE ? catalogueCursor(page[page.length - 1]!) : null,
  }
}
