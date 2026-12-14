import {expect,test} from 'bun:test'
import {decodeCart,replaceSellerBasket,countCart,nativeCartScope} from './cart-state'
const a='variant-laptop',b='variant-phone',c='variant-bag'
test('same seller and different seller selections survive navigation and storage round trip',()=>{
 let cart=decodeCart(null)
 cart=replaceSellerBasket(cart,'electronics',{[a]:1})!
 cart=replaceSellerBasket(cart,'electronics',prev=>({...prev,[b]:2}))!
 cart=replaceSellerBasket(cart,'other-seller',{[c]:1})!
 expect(countCart(cart)).toBe(4)
 expect(cart.electronics).toEqual({[a]:1,[b]:2})
 expect(decodeCart(JSON.stringify(cart))).toEqual(cart)
 const next=replaceSellerBasket(cart,'other-seller',{})!
 expect(countCart(next)).toBe(3)
 expect(next.electronics).toEqual(cart.electronics)
 expect(countCart(cart)).toBe(4)
})
test('opening a new seller or item is not a cart mutation; empty seller still sees global items',()=>{
 const cart=decodeCart(JSON.stringify({electronics:{[a]:1}}))
 expect(cart['new-seller']).toBeUndefined()
 expect(countCart(cart)).toBe(1)
 expect(replaceSellerBasket(cart,'electronics',prev=>prev)).toBeNull()
})
test('reject over-limit or malformed mutations instead of discarding existing carts',()=>{
 const cart=decodeCart(JSON.stringify(Object.fromEntries(Array.from({length:50},(_,i)=>['seller-'+i,{[a]:1}]))))
 expect(replaceSellerBasket(cart,'seller-new',{[b]:1})).toBeNull()
 expect(replaceSellerBasket(cart,'seller-0',{[a]:21})).toBeNull()
 expect(replaceSellerBasket(cart,'seller-0',{[a]:20,[b]:20,[c]:11})).toBeNull()
 expect(replaceSellerBasket(cart,'constructor',{[a]:1})).toBeNull()
 expect(countCart(cart)).toBe(50)
 expect(()=>decodeCart('bad saved bytes')).toThrow()
})
test('unknown session does not silently switch to an anonymous cart',()=>{
 expect(nativeCartScope('restoring',null)).toBe('')
 expect(nativeCartScope('error',null)).toBe('')
 expect(nativeCartScope('authenticated','buyer-1')).toBe('user:buyer-1')
 expect(nativeCartScope('error','buyer-1')).toBe('user:buyer-1')
 expect(nativeCartScope('anonymous',null)).toBe('guest')
})
