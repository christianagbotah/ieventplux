/** Shared presentation rules: only seller-supplied media and specifications. */
export function productPhotos(raw:unknown):string[]{
 if(!Array.isArray(raw))return []
 return [...new Set(raw.filter((v):v is string=>typeof v==='string'&&v.length<=2048&& !/[\\\s]/.test(v)&&(/^https:\/\//i.test(v)||/^\/(?!\/)/.test(v))))].slice(0,10)
}
export function productSpecifications(product:{brand?:unknown;category?:unknown;specifications?:unknown}):[string,string][]{
 const rows:[string,string][]=[]
 const append=(key:unknown,value:unknown)=>{if(typeof key==='string'&&typeof value==='string'&&key.trim()&&value.trim()&&!rows.some(([k])=>k.toLowerCase()===key.trim().toLowerCase()))rows.push([key.trim().slice(0,70),value.trim().slice(0,300)])}
 append('Brand',product.brand)
 append('Category',product.category)
 if(product.specifications&&typeof product.specifications==='object'&&!Array.isArray(product.specifications))for(const [k,v] of Object.entries(product.specifications).slice(0,30))append(k,v)
 return rows
}
export const clampProductZoom=(value:number)=>Number.isFinite(value)?Math.min(4,Math.max(1,value)):1
export function nextProductPhoto(index:number,direction:number,total:number){return Math.max(0,Math.min(total-1,index+direction))}
const visibleProductThumbnails=5
export function productThumbnailWindow(offset:number,total:number){
 const last=Math.max(0,total-visibleProductThumbnails)
 const start=Math.max(0,Math.min(last,offset))
 return {start,end:Math.min(total,start+visibleProductThumbnails),previous:start>0,next:start<last}
}
export function revealProductThumbnail(offset:number,index:number,total:number){
 const {start,end}=productThumbnailWindow(offset,total)
 if(index<start)return productThumbnailWindow(index,total).start
 if(index>=end)return productThumbnailWindow(index-visibleProductThumbnails+1,total).start
 return start
}

export const laptopSpecificationSuggestions=['Model','Processor','RAM','Storage type','Storage capacity','Display size','Graphics','Operating system','Dimensions','Weight','Condition','Warranty']

type PhotoOffset={x:number;y:number}
type PhotoFrame={width:number;height:number}
export function boundProductPan(offset:PhotoOffset,zoom:number,frame:PhotoFrame):PhotoOffset{
 const excess=(clampProductZoom(zoom)-1)/2
 const maxX=Math.max(0,frame.width)*excess,maxY=Math.max(0,frame.height)*excess
 const bound=(value:number,max:number)=>!max?0:Math.max(-max,Math.min(max,value))
 return {x:bound(offset.x,maxX),y:bound(offset.y,maxY)}
}
export function productGallerySwipe(delta:PhotoOffset,zoom:number): -1|0|1 {
 return zoom===1&&Math.abs(delta.x)>55&&Math.abs(delta.x)>Math.abs(delta.y)?delta.x<0?1:-1:0
}
export function productGalleryKeyboard(key:string,zoom:number):{kind:'photo';direction:-1|1}|{kind:'pan';offset:PhotoOffset}|null {
 const directions:Record<string,PhotoOffset>={ArrowLeft:{x:1,y:0},ArrowRight:{x:-1,y:0},ArrowUp:{x:0,y:1},ArrowDown:{x:0,y:-1}}
 const direction=Object.hasOwn(directions,key)?directions[key]:undefined
 if(!direction)return null
 if(zoom>1)return {kind:'pan',offset:{x:48*direction.x,y:48*direction.y}}
 return direction.x?{kind:'photo',direction:direction.x>0?-1:1}:null
}
