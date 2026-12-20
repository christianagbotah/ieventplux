import {test,expect} from 'bun:test'
import {readServiceMapMessage,serviceMapUrl} from './service-map-bridge'
const url='https://ieventplux.lightworldtech.com/service-location-map'
test('accept only the expected HTTPS map page and coarse Ghana pin',()=>{
 expect(serviceMapUrl(url)).toBe(url)
 expect(serviceMapUrl('http://example.com')).toBeNull()
 const pin={type:'community-pin',latitude:5.7,longitude:-.03}
 expect(readServiceMapMessage(JSON.stringify(pin),url,url)).toEqual(pin)
 expect(readServiceMapMessage(JSON.stringify(pin),'https://evil.example',url)).toBeNull()
 for(const v of [{...pin,latitude:5.701},{...pin,longitude:3},{...pin,extra:true},{...pin,latitude:'5.7'}])expect(readServiceMapMessage(JSON.stringify(v),url,url)).toBeNull()
 expect(readServiceMapMessage('{"type":"cancel"}',url,url)).toEqual({type:'cancel'})
 expect(readServiceMapMessage('bad',url,url)).toBeNull()
})

test('international map uses an exact country-specific HTTPS route',()=>{
 const ng=serviceMapUrl(url,'NG')!
 expect(ng).toBe(url+'?country=NG')
 const pin={type:'community-pin',latitude:6.45,longitude:3.39}
 expect(readServiceMapMessage(JSON.stringify(pin),ng,ng,'NG')).toEqual(pin)
 expect(readServiceMapMessage(JSON.stringify(pin),url,ng,'NG')).toBeNull()
 expect(readServiceMapMessage(JSON.stringify(pin),ng,ng)).toBeNull()
 expect(serviceMapUrl(url,'NG&x')).toBeNull()
})
