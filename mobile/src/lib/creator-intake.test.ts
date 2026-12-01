import {test,expect} from 'bun:test'
import {validCreatorVideo,isCreatorCacheFile,canSubmitNativeCreator,acceptedCreatorClip} from './creator-intake'
import type {CreatorReview} from './creator-review'
const cache='file:///cache/',file={uri:cache+'clip.mp4',name:'clip.mp4',mimeType:'video/mp4',size:100}
const state:CreatorReview={enabled:true,maxBytes:25*1024*1024,maxPending:12,events:[{id:'e',title:'Event',status:'PUBLISHED',visibility:'PUBLIC'}],clips:[],counts:{total:1,pending:1,ready:0}}
test('bounded local video and explicit current event consent are required',()=>{
 expect(canSubmitNativeCreator(state,'e',file,true,true,false,cache)).toBe(true)
 for(const candidate of [{...file,size:0},{...file,size:26*1024*1024},{...file,mimeType:'image/png'},{...file,uri:'file:///outside/clip.mp4'}])expect(validCreatorVideo(candidate,state.maxBytes,cache)).toBe(false)
 expect(canSubmitNativeCreator({...state,enabled:false},'e',file,true,true,false,cache)).toBe(false)
 expect(canSubmitNativeCreator(state,'other',file,true,true,false,cache)).toBe(false)
 expect(canSubmitNativeCreator(state,'e',file,true,false,false,cache)).toBe(false)
 expect(canSubmitNativeCreator(state,'e',file,true,true,true,cache)).toBe(false)
 expect(canSubmitNativeCreator({...state,counts:{total:12,pending:12,ready:0}},'e',file,true,true,false,cache)).toBe(false)
})
test('upload acknowledgement must be a pending clip for the selected event',()=>{
 const asset={id:'c',eventId:'e',kind:'CLIP',status:'PROCESSING'}
 expect(acceptedCreatorClip({asset},'e')).toBe(true)
 for(const patch of [{id:''},{eventId:'other'},{status:'READY'},{kind:'GALLERY'}])expect(acceptedCreatorClip({asset:{...asset,...patch}},'e')).toBe(false)
})

test('cache-only cleanup refuses traversal, malformed escapes and outside URIs',()=>{
 expect(isCreatorCacheFile(cache+'DocumentPicker/clip.mp4',cache)).toBe(true)
 for(const uri of [cache,cache+'../clip.mp4',cache+'%2e%2e/clip.mp4',cache+'folder%2fclip.mp4',cache+'%252e%252e/clip.mp4',cache+'clip.mp4?x=1','content://other/clip.mp4','file:///outside/clip.mp4'])expect(isCreatorCacheFile(uri,cache)).toBe(false)
})
