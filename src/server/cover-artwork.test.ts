import {expect,test} from 'bun:test'
import sharp from 'sharp'
import {cropEventCover} from './cover-artwork'

test('cover crop persists actual selected image pixels',async()=>{
 const left=await sharp({create:{width:320,height:180,channels:3,background:'#ff0000'}}).png().toBuffer()
 const right=await sharp({create:{width:320,height:180,channels:3,background:'#0000ff'}}).png().toBuffer()
 const original=await sharp({create:{width:640,height:180,channels:3,background:'#ffffff'}}).composite([{input:left,left:0,top:0},{input:right,left:320,top:0}]).png().toBuffer()
 const result=await cropEventCover(original,JSON.stringify({x:1,y:.5,zoom:1}))
 const meta=await sharp(result).metadata()
 expect(meta.format).toBe('webp')
 expect(meta.width).toBe(320)
 expect(meta.height).toBe(180)
 const rgb=await sharp(result).raw().toBuffer()
 expect(rgb[2]??0).toBeGreaterThan(230)
 expect(rgb[0]??255).toBeLessThan(20)
})
test('invalid and tiny covers fail without fallback',async()=>{
 const tiny=await sharp({create:{width:8,height:8,channels:3,background:'#fff'}}).png().toBuffer()
 await expect(cropEventCover(tiny,'{}')).rejects.toThrow()
 await expect(cropEventCover(tiny,JSON.stringify({x:.5,y:.5,zoom:1}))).rejects.toThrow()
})
