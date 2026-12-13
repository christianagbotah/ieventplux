import type { NextRequest } from 'next/server'
import { handle, jsonOk, rateLimit } from '@/server/api'
import { listMarketplaceCatalogue } from '@/server/services/marketplace-catalogue'

export async function GET(req: NextRequest) {
  return handle(async () => {
    await rateLimit(req, 'marketplace-public-catalogue', 60, 60_000)
    const params = req.nextUrl.searchParams
    return jsonOk(await listMarketplaceCatalogue(params.get('q') ?? '', params.get('cursor')))
  })
}
