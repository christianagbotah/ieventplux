import type {TextureDecoder} from '../../server/marketplace-embedded-textures'
export const decodeLocalProductTexture:TextureDecoder=async(png,size)=>{
 const bitmap=await createImageBitmap(new Blob([Uint8Array.from(png)],{type:'image/png'}))
 try{
  if(bitmap.width!==size.width||bitmap.height!==size.height)throw Error('Texture image mismatch')
  const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)throw Error('Texture preview unavailable')
  ctx.drawImage(bitmap,0,0)
  const original=ctx.getImageData(0,0,canvas.width,canvas.height).data
  for(let i=3;i<original.length;i+=4)if(original[i]!==255)throw Error('Transparent textures are not supported')
  canvas.width=size.targetWidth;canvas.height=size.targetHeight
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  const data=ctx.getImageData(0,0,canvas.width,canvas.height).data,rgb:number[]=[]
  for(let i=0;i<data.length;i+=4)rgb.push(data[i],data[i+1],data[i+2])
  return {width:canvas.width,height:canvas.height,rgb}
 }finally{bitmap.close()}
}
