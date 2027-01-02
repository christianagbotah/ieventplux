import type {Prisma,ServiceArea} from '@prisma/client'
import {localityKey,publicLocality} from './service-location-catalogue'
type Tx=Pick<Prisma.TransactionClient,'serviceArea'>
type LocalityName={name:string;region:string}
type ModeratedAreas=Map<string,ServiceArea[]>
// No SQL case-insensitive predicate can guarantee the same normalization as
// the public catalogue. Read a bounded regional snapshot, then use its exact
// shared canonical key. If capacity is exceeded, don't guess or materialize.
const MODERATION_LOOKUP_LIMIT=20_000
export async function loadServiceAreaModeration(tx:Tx,candidates:readonly LocalityName[]):Promise<ModeratedAreas|null>{
 const keys=new Set(candidates.map(localityKey))
 const regions=[...new Set(candidates.map(a=>a.region))]
 const grouped:ModeratedAreas=new Map()
 if(!keys.size)return grouped
 const rows=await tx.serviceArea.findMany({where:{country:'GH',region:{in:regions}},orderBy:{id:'asc'},take:MODERATION_LOOKUP_LIMIT+1})
 if(rows.length>MODERATION_LOOKUP_LIMIT)return null
 for(const row of rows){
  if(row.country!=='GH')continue
  const key=localityKey(row)
  if(!keys.has(key))continue
  const matches=grouped.get(key)??[]
  matches.push(row);grouped.set(key,matches)
 }
 return grouped
}
export function canonicalServiceArea(moderated:ModeratedAreas|null,name:LocalityName):{status:'MISSING'|'BLOCKED'}|{status:'AVAILABLE';area:ServiceArea}{
 if(!moderated)return {status:'BLOCKED'}
 const rows=moderated.get(localityKey(name))??[]
 if(!rows.length)return {status:'MISSING'}
 // Ambiguous equivalent names and inactive reviewed records are deliberate
 // holds. Never choose one arbitrarily or reintroduce a public anchor.
 if(rows.length!==1||!rows[0].active)return {status:'BLOCKED'}
 return {status:'AVAILABLE',area:rows[0]}
}
type PublicCandidate={id:string;country:string;region:string;name:string;latitude:number;longitude:number}
/** Merge only after the complete bounded moderation lookup: a limited
 * search result must not make an inactive equivalent locality disappear. */
export function mergeModeratedServiceAreas(moderated:ModeratedAreas|null,stored:readonly PublicCandidate[],places:readonly PublicCandidate[]){
 const selected=new Map<string,PublicCandidate>(),publicIds=new Set(places.map(a=>a.id))
 for(const candidate of [...stored,...places]){
  const state=canonicalServiceArea(moderated,candidate)
  if(state.status==='AVAILABLE')selected.set(localityKey(candidate),state.area)
  else if(state.status==='MISSING'&&publicIds.has(candidate.id))selected.set(localityKey(candidate),candidate)
 }
 return [...selected.values()]
}
/** Resolve an approved local anchor or a licensed public populated-place centroid.
 * Existing inactive entries take precedence, so catalogue moderation cannot be bypassed. */
export async function resolveServiceLocality(tx:Tx,id:string,materialize=false){
 const stored=await tx.serviceArea.findUnique({where:{id}})
 if(stored&&(!stored.active||stored.country!=='GH'))return null
 const candidate=stored??publicLocality(id)
 if(!candidate)return null
 const existing=canonicalServiceArea(await loadServiceAreaModeration(tx,[candidate]),candidate)
 if(existing.status==='BLOCKED')return null
 if(existing.status==='AVAILABLE')return existing.area
 if(stored)return null
 if(!materialize)return candidate
 return tx.serviceArea.create({data:{id:candidate.id,country:candidate.country,region:candidate.region,name:candidate.name,latitude:candidate.latitude,longitude:candidate.longitude,createdBy:'public-gazetteer:geonames'}})
}
