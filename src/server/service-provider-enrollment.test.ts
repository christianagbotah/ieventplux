import {test,expect} from 'bun:test'
import {parseServiceProviderEnrollment} from './service-provider-enrollment'
const valid={category:'TAXI',country:'GH',community:'  Dzodze  ',displayName:'Example Taxi',serviceDescription:'Local taxi and scheduled pickup'}
test('Ghana pilot enrollment accepts only reviewed profile fields',()=>{
 expect(parseServiceProviderEnrollment(valid).community).toBe('Dzodze')
 for(const patch of [{published:true},{ownerId:'other'},{reviewStatus:'APPROVED'},{jurisdictionApproved:true},{latitude:5.6},{credentialValidUntil:'2027-01-01'}])expect(()=>parseServiceProviderEnrollment({...valid,...patch})).toThrow()
})
test('invalid country, private control characters and separate regulated domains fail closed',()=>{
 for(const patch of [{country:'ZZ'},{category:'FUEL'},{category:'AMBULANCE'},{category:'HOSPITAL'},{displayName:'x'},{community:'\n'},{serviceDescription:'short'},{displayName:'foo\u0000bar'}])expect(()=>parseServiceProviderEnrollment({...valid,...patch})).toThrow()
})

test('Other accepts bounded custom names and normalizes known services without bypassing regulation',()=>{
 expect(parseServiceProviderEnrollment({...valid,category:'OTHER',otherCategory:'  Barber  '}).category).toBe('BARBER')
 expect(parseServiceProviderEnrollment({...valid,category:'OTHER',otherCategory:'Dispatch Rider'}).category).toBe('OTHER:dispatch rider')
 expect(parseServiceProviderEnrollment({...valid,category:'OTHER',otherCategory:'TAXI'}).category).toBe('TAXI')
 expect(parseServiceProviderEnrollment({...valid,category:'OTHER',otherCategory:'Motorcycle transport'}).category).toBe('MOTORCYCLE_TRANSPORT')
 expect(parseServiceProviderEnrollment({...valid,country:'NG'}).country).toBe('NG')
 for(const patch of [{category:'OTHER'},{category:'OTHER',otherCategory:'a'},{category:'OTHER',otherCategory:'<script>'},{category:'OTHER',otherCategory:'x'.repeat(81)},{category:'OTHER:fake'},{otherCategory:'barber'},{country:'Ghana'}])expect(()=>parseServiceProviderEnrollment({...valid,...patch})).toThrow()
})

test('proximity enrollment requires an explicit opt-in and catalogue ID',()=>{
 const input={category:'OTHER',otherCategory:'Barber',country:'GH',community:'Ashaiman',displayName:'Example business',serviceDescription:'Example service description'}
 expect(parseServiceProviderEnrollment({...input,areaId:'geo-gh-2304121',areaConsent:true}).areaId).toBe('geo-gh-2304121')
 for(const patch of [{areaId:'geo-gh-2304121'},{areaConsent:true},{areaId:'geo-gh-2304121',areaConsent:false},{areaId:'geo-gh-2304121',areaConsent:true,country:'US'},{areaId:'bad id',areaConsent:true}])expect(()=>parseServiceProviderEnrollment({...input,...patch})).toThrow()
})
