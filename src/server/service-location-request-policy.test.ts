import {test,expect} from 'bun:test'
import {parseLocalityRequest} from './service-location-request-policy'
test('manual public locality can be requested with or without a coarse pin',()=>{
 const base={name:'New Community',region:'Greater Accra',latitude:null,longitude:null,attested:true}
 expect(parseLocalityRequest(base).normalizedName).toBe('new community')
 expect(parseLocalityRequest({...base,latitude:5.7,longitude:-.03}).latitude).toBe(5.7)
 for(const patch of [{attested:false},{latitude:5.71234,longitude:-.03},{latitude:5.7},{name:'123 private house'},{region:'Unknown'},{name:'name@address.com'},{address:'private'}])expect(()=>parseLocalityRequest({...base,...patch})).toThrow()
})
