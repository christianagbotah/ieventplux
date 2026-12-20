export type CoverFrame={x:number;y:number;zoom:number}
export const DEFAULT_COVER_FRAME:CoverFrame={x:.5,y:.5,zoom:1}
export function parseCoverFrame(value:unknown):CoverFrame{
 if(typeof value!=='string'||value.length>200)throw Error('Invalid cover framing.')
 const v=JSON.parse(value) as Partial<CoverFrame>|null
 if(!v||typeof v.x!=='number'||!Number.isFinite(v.x)||v.x<0||v.x>1||typeof v.y!=='number'||!Number.isFinite(v.y)||v.y<0||v.y>1||typeof v.zoom!=='number'||!Number.isFinite(v.zoom)||v.zoom<1||v.zoom>3)throw Error('Invalid cover framing.')
 return {x:v.x,y:v.y,zoom:v.zoom}
}
export function coverRect(width:number,height:number,frame:CoverFrame){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<16||height<9)throw Error('Image is too small for a cover.')
 const units=Math.floor(Math.min(width/16,height/9)/frame.zoom)
 if(units<1)throw Error('Image is too small for this zoom.')
 const w=units*16,h=units*9
 return {left:Math.round((width-w)*frame.x),top:Math.round((height-h)*frame.y),width:w,height:h}
}
export function moveCover(frame:CoverFrame,width:number,height:number,viewportWidth:number,dx:number,dy:number):CoverFrame{
 const r=coverRect(width,height,frame),scale=viewportWidth/r.width
 const clamp=(n:number)=>Math.max(0,Math.min(1,n))
 return {...frame,x:width===r.width?frame.x:clamp(frame.x-dx/((width-r.width)*scale)),y:height===r.height?frame.y:clamp(frame.y-dy/((height-r.height)*scale))}
}
