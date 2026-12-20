import type {Prisma} from '@prisma/client'
import {publicLocality} from './service-location-catalogue'
type Tx=Prisma.TransactionClient
/** Resolve an approved local anchor or a licensed public populated-place centroid.
 * Existing inactive entries take precedence, so catalogue moderation cannot be bypassed. */
export async function resolveServiceLocality(tx:Tx,id:string,materialize=false){
 const stored=await tx.serviceArea.findUnique({where:{id}})
 if(stored)return stored.active&&stored.country==='GH'?stored:null
 const place=publicLocality(id)
 if(!place)return null
 const existing=await tx.serviceArea.findFirst({where:{country:'GH',region:place.region,name:{equals:place.name,mode:'insensitive'}}})
 if(existing)return existing.active?existing:null
 if(!materialize)return place
 return tx.serviceArea.create({data:{id:place.id,country:place.country,region:place.region,name:place.name,latitude:place.latitude,longitude:place.longitude,createdBy:'public-gazetteer:geonames'}})
}
