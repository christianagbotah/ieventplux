import type {Prisma} from '@prisma/client'
/** A search narrows the existing public eligibility scope; never replaces it. */
export function jobSearchFilter(input:string|null):Prisma.PublicJobListingWhereInput {
 const q=(input??'').trim()
 if(q.length>80)throw Error('Query too long')
 if(!q)return {}
 // Escape the SQL LIKE wildcard characters in Prisma contains queries.
 const term=q.replace(/[\\%_]/g,c=>'\\'+c)
 const match={contains:term,mode:'insensitive' as const}
 return {OR:[{title:match},{city:match},{org:{name:match}}]}
}
