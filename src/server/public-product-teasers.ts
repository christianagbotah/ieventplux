import {db} from '@/lib/db'
import type {Prisma} from '@prisma/client'

export const PUBLIC_TEASER_WHERE={status:'ACTIVE',deletedAt:null,store:{status:'ACTIVE',deletedAt:null},variants:{some:{active:true}}} satisfies Prisma.MarketplaceProductWhereInput
export const PUBLIC_TEASER_SELECT={
 id:true,name:true,images:true,store:{select:{slug:true,name:true}},
 variants:{where:{active:true},orderBy:[{createdAt:'asc'},{id:'asc'}],take:1,select:{priceMinor:true,currency:true,active:true}},
} satisfies Prisma.MarketplaceProductSelect

export function teaserImages(raw:string):string[]{
 try{const images:unknown=JSON.parse(raw);return Array.isArray(images)?images.filter((value):value is string=>typeof value==='string'&&(/^https:\/\//i.test(value)||(/^\/(?!\/)/.test(value)&&!value.includes('\\')))).slice(0,1):[]}
 catch{return []}
}
export async function publicProductTeasers(){
 const rows=await db.marketplaceProduct.findMany({where:PUBLIC_TEASER_WHERE,select:PUBLIC_TEASER_SELECT,orderBy:[{createdAt:'desc'},{id:'desc'}],take:12})
 return rows.map(row=>({storeSlug:row.store.slug,storeName:row.store.name,product:{id:row.id,name:row.name,images:teaserImages(row.images),variants:row.variants}}))
}
