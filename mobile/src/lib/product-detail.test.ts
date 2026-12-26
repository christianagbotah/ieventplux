import {expect,test} from 'bun:test'
import {productPhotos,productSpecifications,clampProductZoom,nextProductPhoto,productGallerySwipe,productGalleryKeyboard,boundProductPan} from './product-detail'
test('gallery shows unique genuine seller photos and rejects unsafe image schemes',()=>{
 expect(productPhotos(['/uploads/front.jpg','https://example.test/rear.png','/uploads/front.jpg','//evil.test/p.png','javascript:alert(1)'])).toEqual(['/uploads/front.jpg','https://example.test/rear.png'])
 expect(productPhotos(null)).toEqual([])
 expect(productPhotos(Array.from({length:12},(_,i)=>'/uploads/'+i+'.jpg')).length).toBe(10)
})
test('specifications include brand and all real supplied details, not invented values',()=>{
 const row=productSpecifications({brand:'Lenovo',category:'Laptops',specifications:{RAM:'16 GB','Storage type':'SSD',Processor:'Core i5',Dimensions:'32 × 22 cm',brand:'Other'}})
 expect(row).toEqual([['Brand','Lenovo'],['Category','Laptops'],['RAM','16 GB'],['Storage type','SSD'],['Processor','Core i5'],['Dimensions','32 × 22 cm']])
 expect(productSpecifications({specifications:{RAM:null,Storage:''}})).toEqual([])
})
test('zoom and photo navigation stay within allowed bounds',()=>{
 expect(clampProductZoom(9)).toBe(4)
 expect(clampProductZoom(.25)).toBe(1)
 expect(clampProductZoom(NaN)).toBe(1)
 expect(nextProductPhoto(2,1,3)).toBe(2)
 expect(nextProductPhoto(0,-1,3)).toBe(0)
})
test('mouse and touch swipes only advance photos for a deliberate horizontal movement at 1x',()=>{
 expect(productGallerySwipe({x:-85,y:16},1)).toBe(1)
 expect(productGallerySwipe({x:85,y:16},1)).toBe(-1)
 expect(productGallerySwipe({x:-85,y:90},1)).toBe(0)
 expect(productGallerySwipe({x:-40,y:1},1)).toBe(0)
 expect(productGallerySwipe({x:-85,y:0},2)).toBe(0)
})
test('keyboard can pan an enlarged laptop photo without accidentally selecting a new angle',()=>{
 expect(productGalleryKeyboard('ArrowRight',1)).toEqual({kind:'photo',direction:1})
 expect(productGalleryKeyboard('ArrowRight',2)).toEqual({kind:'pan',offset:{x:-48,y:0}})
 expect(productGalleryKeyboard('ArrowDown',2)).toEqual({kind:'pan',offset:{x:0,y:-48}})
 expect(productGalleryKeyboard('ArrowDown',1)).toBeNull()
 expect(productGalleryKeyboard('Escape',2)).toBeNull()
 expect(boundProductPan({x:-200,y:111},2,{width:192,height:158})).toEqual({x:-96,y:79})
 expect(boundProductPan({x:-200,y:111},1,{width:192,height:158})).toEqual({x:0,y:0})
})
