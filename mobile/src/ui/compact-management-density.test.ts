import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(name:string)=>readFileSync(new URL('../screens/'+name+'Screen.tsx',import.meta.url),'utf8')
test('management workspace groups actions and reduces unnecessary media height',()=>{
 expect(read('EventManagement')).toContain('height:112,borderRadius:10')
 expect(read('EventManagement')).toContain('<View style={compactActions}><Pressable accessibilityRole="button" accessibilityLabel="Change event cover"')
 expect(read('SellerPaymentSettings')).toContain('minWidth:96,minHeight:44')
 expect(read('OrganizerProfileEditor')).toContain('height:44,width:44')
})
test('check-in keeps camera usable and manual entry controls touch friendly',()=>{
 expect(read('Checkin')).toContain('cameraWrap:{height:280')
 expect(read('Checkin')).toMatch(/setupHero:\{[^}]*minHeight:100(?:,|\})/)
 expect(read('Checkin')).toContain('minHeight:44,color:mobileDesign.ink')
})
