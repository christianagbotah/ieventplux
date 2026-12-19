import sharp from 'sharp'
import {coverRect,parseCoverFrame} from '../../mobile/src/lib/cover-frame'
import {MAX_UPLOAD_BYTES} from './media-storage'

export async function cropEventCover(bytes:Buffer,request:unknown):Promise<Buffer>{
 const frame=parseCoverFrame(request)
 const options={limitInputPixels:15_000_000,failOn:'error' as const}
 const meta=await sharp(bytes,options).metadata()
 if((meta.pages??1)>1)throw Error('Animated covers are not supported.')
 // Decode and orient first so the crop coordinates refer to the actual displayed image.
 const {data,info}=await sharp(bytes,options).rotate().toColourspace('srgb').raw().toBuffer({resolveWithObject:true})
 const rect=coverRect(info.width,info.height,frame)
 const result=await sharp(data,{raw:{width:info.width,height:info.height,channels:info.channels},limitInputPixels:15_000_000})
  .extract(rect).resize({width:1600,height:900,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer()
 if(!result.length||result.length>MAX_UPLOAD_BYTES)throw Error('The cropped cover is too large.')
 return result
}
