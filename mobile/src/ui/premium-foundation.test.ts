import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {darkSurface} from '../lib/appearance-policy'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
function luminance(hex:string){
 const rgb=hex.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 return .2126*rgb[0]!+.7152*rgb[1]!+.0722*rgb[2]!
}
function contrast(a:string,b:string){const l=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (l[0]!+.05)/(l[1]!+.05)}
test('premium dark surfaces align on web and native and keep text readable',()=>{
 const css=read('../../../src/app/premium-theme.css')
 for(const [token,value] of [['background',darkSurface.canvas],['card',darkSurface.card],['foreground',darkSurface.text],['primary',darkSurface.accent],['muted-foreground',darkSurface.muted]])expect(css).toContain('--'+token+':'+value)
 for(const surface of [darkSurface.canvas,darkSurface.card])for(const text of [darkSurface.text,darkSurface.muted,darkSurface.accent])expect(contrast(surface,text)).toBeGreaterThanOrEqual(4.5)
 expect(read('../../../src/app/layout.tsx')).toContain('import "./premium-theme.css"')
})
test('the original official mark is shared across platforms',()=>{
 expect(read('../components/AppBrand.tsx')).toContain("require('../../assets/brand/logo.png')")
 expect(read('../../../src/portal/AppPortal.tsx')).toContain('src="/logo.svg"')
 expect(read('../../../public/logo.svg')).toContain('iEventPlux ticket')
 expect(read('../../../scripts/generate-native-brand-assets.mjs')).toContain("'public/logo.svg'")
})
