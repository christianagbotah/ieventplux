import {expect,test} from 'bun:test'
import {basketSelection,canAddBasketUnit,adjustBasketUnit} from './marketplace-basket'
test('local selection only sends positive unit counts; server owns all prices',()=>{
 expect(basketSelection({clvariant001:2,clvariant002:0,clvariant003:-2,clvariant004:1.5,clvariant005:1}))
  .toEqual([{variantId:'clvariant001',quantity:2},{variantId:'clvariant005',quantity:1}])
})

test('basket add control matches server per-option, unit and distinct-option caps',()=>{
  const full=Object.fromEntries(Array.from({length:15},(_,i)=>['id'+i,1]))
  expect(canAddBasketUnit(full,'new',10)).toBe(false)
  expect(canAddBasketUnit(full,'id0',10)).toBe(true)
  expect(canAddBasketUnit({a:20,b:20,c:10},'c',20)).toBe(false)
  expect(canAddBasketUnit({a:20},'a',30)).toBe(false)
  expect(canAddBasketUnit({a:2},'a',2)).toBe(false)
  expect(canAddBasketUnit({},'a',1)).toBe(true)
})

test('central cart can reduce unavailable items and remove the last unit',()=>{
 const basket={variant001:3,variant002:1}
 expect(adjustBasketUnit(basket,'variant001',-1,0,false)).toEqual({variant001:2,variant002:1})
 expect(adjustBasketUnit(basket,'variant002',-1,0,false)).toEqual({variant001:3})
 expect(basket).toEqual({variant001:3,variant002:1})
})
test('central cart never increases inactive, capped or removed items',()=>{
 const basket={variant001:2}
 expect(adjustBasketUnit(basket,'variant001',1,2,true)).toBe(basket)
 expect(adjustBasketUnit(basket,'variant001',1,10,false)).toBe(basket)
 expect(adjustBasketUnit(basket,'variant002',1,10,true)).toBe(basket)
 expect(adjustBasketUnit(basket,'variant001',1,NaN,true)).toBe(basket)
 expect(adjustBasketUnit(basket,'variant001',1,3,true)).toEqual({variant001:3})
 const full={variant001:20,variant002:20,variant003:10}
 expect(adjustBasketUnit(full,'variant003',1,20,true)).toBe(full)
})
