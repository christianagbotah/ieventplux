import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL('../../'+p,import.meta.url))
const config=JSON.parse(read('app.json').toString()).expo
test('native launcher and splash use square committed brand assets',()=>{
 expect(config.icon).toBe('./assets/brand/icon.png')
 expect(config.android.adaptiveIcon.foregroundImage).toBe('./assets/brand/adaptive-icon.png')
 expect(config.android.adaptiveIcon.backgroundColor).toBe('#08675e')
 expect(config.splash.image).toBe('./assets/brand/splash.png')
 expect(config.splash.resizeMode).toBe('contain')
 for(const [file,size,colorType] of [['icon.png',1024,2],['adaptive-icon.png',1024,6],['logo.png',512,6],['splash.png',512,6]] as const){
  const b=read('assets/brand/'+file)
  expect(b.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(b.readUInt32BE(16)).toBe(size)
  expect(b.readUInt32BE(20)).toBe(size)
  expect(b[25]).toBe(colorType)
 }
})
test('session recovery shows the same logo on loading and error screens',()=>{
 const app=read('App.tsx').toString()
 expect(app.split("require('./assets/brand/logo.png')").length-1).toBe(1)
 expect(app.split('source={nativeBrandLogo}').length-1).toBe(2)
 expect(app).toContain('styles.splashLogo')
 expect(app).toContain('Retry connection')
})
