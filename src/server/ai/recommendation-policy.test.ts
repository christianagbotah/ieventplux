import {test,expect} from 'bun:test'
import {rankRecommendations} from './recommendation-policy'
const row=(id:string,categorySlug:string,soldCount:number,orgId='other',city='Accra')=>({id,categorySlug,orgId,city,startsAt:new Date('2026-12-10'),ticketTypes:[{soldCount}]})
const candidates=[row('a','music',100),row('b','sports',1,'followed'),row('c','music',50),row('d','music',40),row('e','arts',2)]
test('general recommendations use no history, enforce uniqueness and diversity',()=>{
 const result=rankRecommendations(candidates)
 expect(result.items.map(c=>c.id)).toEqual(['a','c','e','b'])
 expect(result.personalized).toBe(false);expect(result.reasons).toEqual({})
})
test('explicit history produces factual reasons and excludes already saved or ticketed events',()=>{
 const result=rankRecommendations(candidates,{categories:['sports'],cities:[],organizers:['followed'],excluded:['a']})
 expect(result.items[0]?.id).toBe('b')
 expect(result.personalized).toBe(true)
 expect(result.reasons.b).toContain('organizer')
 expect(result.reasons.c).toBeUndefined()
 expect(result.items.some(c=>c.id==='a')).toBe(false)
})
