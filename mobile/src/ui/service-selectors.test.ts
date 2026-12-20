import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('service directory uses dropdowns and searchable public localities without changing consent',()=>{
 const s=read('screens/ServicesScreen.tsx'),a=read('components/ServiceAreaPanel.tsx'),p=read('components/ServiceLocationPicker.tsx')
 for(const v of ['<SelectField label="Service category"','<SelectField label="Services workspace"','Pending certification','api.serviceProviders.enroll'])expect(s).toContain(v)
 for(const v of ['<ServiceLocationPicker','setOptIn(false)','!optIn||!loaded','api.serviceAreas.revoke'])expect(a).toContain(v)
 for(const v of ['<SelectField label="Filter by region"','api.serviceAreas.list(region,value.trim(),true,country)','requestForegroundPermissionsAsync','<ServiceMapPicker','Choose on map','Math.round(latitude*100)/100','api.serviceAreas.position','api.serviceAreas.request','onChange(a.name,a)','!region||!attested'])expect(p).toContain(v)
})
test('appearance preference is accessible without signing in and account controls remain gated',()=>{
 const s=read('screens/AccountSettingsScreen.tsx')
 expect(s).toContain("status==='authenticated'&&user?")
 expect(s).toContain('setPreference(value)')
 expect(read('screens/LoginScreen.tsx')).toContain('Appearance settings')
})
