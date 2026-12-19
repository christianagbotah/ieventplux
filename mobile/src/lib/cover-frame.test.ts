import {test,expect} from 'bun:test'
import {coverRect,moveCover,parseCoverFrame,DEFAULT_COVER_FRAME} from './cover-frame'
test('cover frame bounds and aspect ratio for portrait and landscape',()=>{
 for(const [w,h] of [[1200,2400],[2400,1200],[1920,1080]] as const)for(const zoom of [1,2,3])for(const x of [0,.5,1])for(const y of [0,.5,1]){
  const r=coverRect(w,h,{x,y,zoom})
  expect(r.width*9).toBe(r.height*16)
  expect(r.left).toBeGreaterThanOrEqual(0)
  expect(r.top).toBeGreaterThanOrEqual(0)
  expect(r.left+r.width).toBeLessThanOrEqual(w)
  expect(r.top+r.height).toBeLessThanOrEqual(h)
 }
})
test('drag is bounded and malformed crop requests fail closed',()=>{
 expect(moveCover(DEFAULT_COVER_FRAME,1200,2400,320,0,10000).y).toBe(0)
 expect(moveCover(DEFAULT_COVER_FRAME,1200,2400,320,0,-10000).y).toBe(1)
 for(const v of ['null','{}','{"x":0,"y":0,"zoom":4}','{"x":-1,"y":0,"zoom":1}'])expect(()=>parseCoverFrame(v)).toThrow()
 expect(parseCoverFrame(JSON.stringify(DEFAULT_COVER_FRAME))).toEqual(DEFAULT_COVER_FRAME)
})
