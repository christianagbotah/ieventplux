import {test,expect} from 'bun:test'
import {searchWorldLocalities,parseWorldPin,nearestWorldLocalities,isInternationalCountry} from './world-service-localities'
import {WORLD_LOCALITY_COUNT,WORLD_COUNTRY_COUNT} from './data/world-localities'
test('country-scoped worldwide autocomplete, distinct from Ghana proximity catalogue',()=>{
 expect(WORLD_LOCALITY_COUNT).toBeGreaterThan(30000)
 expect(WORLD_COUNTRY_COUNT).toBeGreaterThan(200)
 for(const [country,prefix,name] of [['NG','lag','Lagos'],['TG','lom','Lomé'],['GB','lond','London'],['US','new yor','New York City'],['KE','nai','Nairobi'],['DE','berl','Berlin']]){
  const items=searchWorldLocalities(country,prefix)
  expect(items.some(a=>a.name===name||a.name.toLowerCase().startsWith(prefix))).toBe(true)
  expect(items.every(a=>a.country===country&&Object.keys(a).length===4)).toBe(true)
 }
 expect(searchWorldLocalities('NG','zzzzzzzzzz')).toEqual([])
 expect(searchWorldLocalities('GH','Ashaiman')).toEqual([])
 expect(isInternationalCountry('XX')).toBe(false)
})
test('global GPS lookup is coarse, country scoped and returns only public names',()=>{
 const pin=parseWorldPin({country:'NG',latitude:6.45,longitude:3.39})
 expect(nearestWorldLocalities(pin).some(a=>a.name==='Lagos')).toBe(true)
 expect(nearestWorldLocalities({...pin,country:'GB'})).toEqual([])
 for(const invalid of [{...pin,latitude:6.451},{...pin,longitude:181},{...pin,country:'GH'},{...pin,private:true}])expect(()=>parseWorldPin(invalid)).toThrow()
})
