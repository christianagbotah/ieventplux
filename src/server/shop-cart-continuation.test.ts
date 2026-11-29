import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {mergeGuestBasket} from '../portal/lib/shop-cart'
test('guest copy is repeatable and bounded, without replacing larger quantities',()=>{
 const old={'variant-123':4,'variant-456':19},guest={'variant-123':2,'variant-456':20,'variant-789':20}
 const next=mergeGuestBasket(old,guest)
 expect(next).toEqual({'variant-123':4,'variant-456':20,'variant-789':20})
 expect(mergeGuestBasket(next,guest)).toEqual(next)
 expect(old['variant-456']).toBe(19)
 const capped=mergeGuestBasket({'variant-111':20,'variant-222':20},{'variant-333':20})
 expect(Object.values(capped).reduce((n,q)=>n+q,0)).toBe(50)
 expect(mergeGuestBasket({}, {'invalid':20,'variant-000':21})).toEqual({})
})
test('auth only imports guest selections on explicitly selected shopping continuation',()=>{
 const web=readFileSync(new URL('../portal/views/AuthView.tsx',import.meta.url),'utf8')
 const native=readFileSync(new URL('../../mobile/src/screens/LoginScreen.tsx',import.meta.url),'utf8')
 expect(web).toContain("proposedReturn === '/cart'")
 expect(web).toContain('cartReturn&&copyGuest')
 expect(native).toContain("returnTo==='Marketplace'&&copyGuest&&guestReady")
 for(const s of [web,native])expect(s).toContain('useState(false)')
})
