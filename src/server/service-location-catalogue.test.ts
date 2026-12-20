import {test,expect} from 'bun:test'
import {coarseGhanaPin,searchPublicLocalities,nearestPublicLocalities,publicLocality} from './service-location-catalogue'
test('Ashaiman appears from its prefix, case and region',()=>{
 const rows=searchPublicLocalities('ashai','Greater Accra')
 expect(rows.some(a=>a.name==='Ashaiman')).toBe(true)
 const town=searchPublicLocalities('ASHAIMAN')[0]
 expect(town.name).toBe('Ashaiman')
 expect(publicLocality(town.id)?.region).toBe('Greater Accra')
 expect(searchPublicLocalities('Ashaiman','Volta').some(a=>a.name==='Ashaiman')).toBe(false)
})
test('nearby suggestions use only public locality centroids and bounded approximate Ghana pins',()=>{
 expect(nearestPublicLocalities(coarseGhanaPin({latitude:5.7,longitude:-.03})).some(a=>a.name==='Ashaiman')).toBe(true)
 for(const p of [{latitude:5.700123,longitude:-.03},{latitude:91,longitude:0},{latitude:5.7,longitude:-.03,ownerId:'private'},{latitude:NaN,longitude:0}])expect(()=>coarseGhanaPin(p)).toThrow()
})
test('no invented locality for absent search',()=>expect(searchPublicLocalities('zzzzzzzzzzz')).toEqual([]))
