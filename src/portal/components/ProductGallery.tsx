'use client'
import {useEffect,useId,useRef,useState} from 'react'
import {Package} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogTrigger} from '@/components/ui/dialog'
import {boundProductPan,clampProductZoom,nextProductPhoto,productGalleryKeyboard,productGallerySwipe,productPhotos,productThumbnailWindow,revealProductThumbnail} from '../../../mobile/src/lib/product-detail'
function GalleryImage({url,alt,style,thumbnail=false}:{url:string;alt:string;style?:React.CSSProperties;thumbnail?:boolean}){
 const [failed,setFailed]=useState(false)
 if(failed)return <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted p-2 text-center text-muted-foreground" role={thumbnail?undefined:'status'}><Package aria-hidden className={thumbnail?'size-6':'size-10'}/>{!thumbnail&&<span className="text-sm">Photo unavailable</span>}</div>
 return <img src={url} alt={alt} draggable={false} onError={()=>setFailed(true)} className="h-full w-full object-contain" style={style} loading={thumbnail?'lazy':'eager'}/>
}
export function ProductGallery({images,name}:{images:unknown;name:string}){
 const photos=productPhotos(images),photoKey=JSON.stringify(photos)
 const [index,setIndex]=useState(0),[thumbOffset,setThumbOffset]=useState(0),[open,setOpen]=useState(false),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0})
 const instructionsId=useId()
 const viewer=useRef<HTMLDivElement>(null),drag=useRef<{x:number;y:number;px:number;py:number}|null>(null)
 const selected=Math.min(index,Math.max(0,photos.length-1))
 const reset=()=>{setZoom(1);setPan({x:0,y:0})}
 const choose=(i:number)=>{const next=nextProductPhoto(i,0,photos.length);setIndex(next);setThumbOffset(prev=>revealProductThumbnail(prev,next,photos.length));reset()}
 useEffect(()=>{setIndex(0);setThumbOffset(0);setOpen(false);reset()},[photoKey])
 const moveZoom=(z:number)=>{setZoom(clampProductZoom(z));setPan({x:0,y:0})}
 const strip=productThumbnailWindow(thumbOffset,photos.length)
 const shift=(direction:number)=>setThumbOffset(prev=>productThumbnailWindow(prev+direction,photos.length).start)
 const thumbs=photos.length>1?<div role="group" aria-label="Product thumbnails" className="flex w-full min-w-0 max-w-96 items-center gap-1 py-1 sm:gap-2">
  {photos.length>5&&<Button type="button" variant="outline" size="icon" aria-label="Previous thumbnails" className="size-11 shrink-0 text-xl" disabled={!strip.previous} onClick={()=>shift(-1)}>‹</Button>}
  <div className="flex min-w-0 flex-1 gap-1 sm:gap-2">
   {photos.slice(strip.start,strip.end).map((url,position)=>{const i=strip.start+position;return <button key={url} type="button" aria-label={'Show photo '+(i+1)+' of '+photos.length} aria-pressed={selected===i} onClick={()=>choose(i)} className={'aspect-square min-w-0 max-w-14 flex-1 overflow-hidden rounded-md border-2 bg-muted focus-visible:outline-2 focus-visible:outline-primary '+(selected===i?'border-primary':'border-transparent')}><GalleryImage url={url} alt="" thumbnail/></button>})}
  </div>
  {photos.length>5&&<Button type="button" variant="outline" size="icon" aria-label="Next thumbnails" className="size-11 shrink-0 text-xl" disabled={!strip.next} onClick={()=>shift(1)}>›</Button>}
 </div>:null
 return <div className="min-w-0 space-y-2">
  <Dialog open={open} onOpenChange={v=>{setOpen(v);reset()}}>
   <DialogTrigger asChild>
  <button type="button" aria-label={'Enlarge '+name+' photo'} disabled={!photos.length} className="relative grid aspect-square max-h-[540px] w-full place-items-center overflow-hidden rounded-xl bg-muted focus-visible:outline-2 focus-visible:outline-primary">
   {photos.length?<><GalleryImage key={photos[selected]} url={photos[selected]!} alt={name+' photo '+(selected+1)}/><span className="absolute bottom-2 right-2 rounded-full bg-card px-3 py-2 text-xs font-medium">{selected+1}/{photos.length} · Zoom ⤢</span></>:<Package className="size-12 text-muted-foreground"/>}
  </button>
   </DialogTrigger>{thumbs}
   <DialogContent className="flex max-h-[95dvh] w-[calc(100%-1rem)] max-w-5xl flex-col gap-2 overflow-auto p-3 sm:p-4" onOpenAutoFocus={e=>{if(viewer.current){e.preventDefault();viewer.current.focus()}}}>
    <DialogHeader><DialogTitle className="pr-8 text-left break-words text-base font-semibold">{name} · Gallery</DialogTitle><DialogDescription className="sr-only">Enlarge and inspect the seller’s product photos.</DialogDescription></DialogHeader>
    <div ref={viewer} tabIndex={0} role="group" aria-label="Enlarged product photo" aria-describedby={instructionsId}
     className="relative grid h-[50dvh] min-h-40 touch-none select-none place-items-center overflow-hidden rounded-xl bg-muted focus-visible:outline-2 focus-visible:outline-primary"
     onKeyDown={e=>{
      const frame=e.currentTarget,action=productGalleryKeyboard(e.key,zoom)
      if(!action||e.altKey||e.ctrlKey||e.metaKey)return
      e.preventDefault()
      if(action.kind==='photo'){choose(selected+action.direction);return}
      const size={width:frame.clientWidth,height:frame.clientHeight}
      setPan(prev=>boundProductPan({x:prev.x+action.offset.x,y:prev.y+action.offset.y},zoom,size))
     }}
     onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y}}}
     onPointerMove={e=>{if(!drag.current||zoom<=1)return;setPan(boundProductPan({x:drag.current.px+e.clientX-drag.current.x,y:drag.current.py+e.clientY-drag.current.y},zoom,{width:e.currentTarget.clientWidth,height:e.currentTarget.clientHeight}))}}
     onPointerUp={e=>{const start=drag.current;drag.current=null;if(start){const step=productGallerySwipe({x:e.clientX-start.x,y:e.clientY-start.y},zoom);if(step)choose(selected+step)}}}
     onPointerCancel={()=>{drag.current=null}}>
      {photos[selected]&&<GalleryImage key={photos[selected]} url={photos[selected]!} alt={name+' enlarged photo '+(selected+1)} style={{transform:'translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')'}}/>}
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2">
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Previous product photo" disabled={selected===0} onClick={()=>choose(selected-1)}>‹</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Zoom out" disabled={zoom<=1} onClick={()=>moveZoom(zoom-.5)}>−</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Reset image zoom" onClick={reset}>{Math.round(zoom*100)}%</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Zoom in" disabled={zoom>=4} onClick={()=>moveZoom(zoom+.5)}>+</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Next product photo" disabled={selected>=photos.length-1} onClick={()=>choose(selected+1)}>›</Button>
    </div>{thumbs}<p role="status" className="text-center text-xs text-muted-foreground">{selected+1} of {photos.length} seller photos · {Math.round(zoom*100)}% zoom</p><p id={instructionsId} className="text-center text-xs text-muted-foreground">{zoom>1?'Drag or use arrow keys on the photo to pan.':'Swipe or use left and right arrows on the photo to change angles.'}</p>
   </DialogContent>
  </Dialog>
 </div>
}
