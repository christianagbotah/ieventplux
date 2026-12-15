import {expect,test} from 'bun:test'
import {productPhotos,productSpecifications,clampProductZoom,nextProductPhoto} from './product-detail'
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
