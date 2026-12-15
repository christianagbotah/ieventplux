import sharp from 'sharp'
import {MAX_PNG_INPUT_EDGE,type TextureDecoder} from './marketplace-embedded-textures'

/** Decode only admitted embedded PNGs, discard all metadata and keep a small
 * opaque RGB map. The native image parser never sees a remote URL. */
export const decodeServerProductTexture:TextureDecoder=async(png,size)=>{
 const options={limitInputPixels:MAX_PNG_INPUT_EDGE*MAX_PNG_INPUT_EDGE,failOn:'warning' as const}
 const image=sharp(Buffer.from(png),options)
 const meta=await image.metadata()
 if(meta.format!=='png'||meta.width!==size.width||meta.height!==size.height||(meta.pages??1)!==1)throw Error('Texture image mismatch')
 if(meta.hasAlpha){
  const rgba=await image.clone().toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true})
  if(rgba.info.channels!==4)throw Error('Texture alpha format')
  for(let i=3;i<rgba.data.length;i+=4)if(rgba.data[i]!==255)throw Error('Transparent textures are not supported')
 }
 const {data,info}=await image.clone().resize(size.targetWidth,size.targetHeight,{fit:'fill'}).toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true})
 if(info.channels!==3||info.width!==size.targetWidth||info.height!==size.targetHeight)throw Error('Texture RGB format')
 return {width:info.width,height:info.height,rgb:Array.from(data)}
}
