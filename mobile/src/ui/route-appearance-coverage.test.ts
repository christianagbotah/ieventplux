import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {supportsDarkSurface} from '../lib/appearance-policy'
test('all registered non-immersive native routes opt in to the shared appearance policy',()=>{
 const app=readFileSync(new URL('../../App.tsx',import.meta.url),'utf8')
 const routes=Array.from(app.matchAll(/<Stack.Screen name="([^"]+)"/g),m=>m[1])
 expect(routes.length).toBeGreaterThan(30)
 for(const route of routes.filter(r=>r!=='NativeMeeting'))expect(supportsDarkSurface(route)).toBe(true)
 expect(supportsDarkSurface('NativeMeeting')).toBe(false)
 expect(app).toContain("statusBarStyle: 'light'")
 expect(app).toContain('theme={navTheme}')
})
