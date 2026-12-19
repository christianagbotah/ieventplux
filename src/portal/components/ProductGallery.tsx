'use client'
import {useEffect,useRef,useState} from 'react'
import {Package} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog'
import {clampProductZoom,nextProductPhoto,productPhotos} from '../../../mobile/src/lib/product-detail'
function GalleryImage({url,alt,style,thumbnail=false}:{url:string;alt:string;style?:React.CSSProperties;thumbnail?:boolean}){
 const [failed,setFailed]=useState(false)
 if(failed)return <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted p-2 text-center text-muted-foreground" role={thumbnail?undefined:'status'}><Package aria-hidden className={thumbnail?'size-6':'size-10'}/>{!thumbnail&&<span className="text-sm">Photo unavailable</span>}</div>
 return <img src={url} alt={alt} draggable={false} onError={()=>setFailed(true)} className="h-full w-full object-contain" style={style} loading={thumbnail?'lazy':'eager'}/>
}
export function ProductGallery({images,name}:{images:unknown;name:string}){
 const photos=productPhotos(images),photoKey=JSON.stringify(photos)
 const [index,setIndex]=useState(0),[open,setOpen]=useState(false),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0})
 const viewer=useRef<HTMLDivElement>(null),drag=useRef<{x:number;y:number;px:number;py:number}|null>(null)
 const selected=Math.min(index,Math.max(0,photos.length-1))
 const reset=()=>{setZoom(1);setPan({x:0,y:0})}
 const choose=(i:number)=>{setIndex(nextProductPhoto(i,0,photos.length));reset()}
 useEffect(()=>{setIndex(0);setOpen(false);reset()},[photoKey])
 const moveZoom=(z:number)=>{setZoom(clampProductZoom(z));setPan({x:0,y:0})}
 const thumbs=photos.length>1?<div className="flex min-w-0 gap-2 overflow-x-auto py-1">{photos.map((url,i)=><button key={url} type="button" aria-label={'Show photo '+(i+1)+' of '+photos.length} aria-pressed={selected===i} onClick={()=>choose(i)} className={'size-14 shrink-0 overflow-hidden rounded-md bg-muted focus-visible:outline-2 focus-visible:outline-primary '+(selected===i?'ring-2 ring-primary ring-inset':'')}><GalleryImage key={url} url={url} alt="" thumbnail/></button>)}</div>:null
 return <div className="min-w-0 space-y-2">
  <button type="button" aria-label={'Enlarge '+name+' photo'} disabled={!photos.length} onClick={()=>{reset();setOpen(true)}} className="relative grid aspect-square max-h-[540px] w-full place-items-center overflow-hidden rounded-xl bg-muted focus-visible:outline-2 focus-visible:outline-primary">
   {photos.length?<><GalleryImage key={photos[selected]} url={photos[selected]!} alt={name+' photo '+(selected+1)}/><span className="absolute bottom-2 right-2 rounded-full bg-card px-3 py-2 text-xs font-medium">{selected+1}/{photos.length} · Zoom ⤢</span></>:<Package className="size-12 text-muted-foreground"/>}
  </button>{thumbs}
  <Dialog open={open} onOpenChange={v=>{setOpen(v);reset()}}>
   <DialogContent className="flex max-h-[95dvh] w-[calc(100%-1rem)] max-w-5xl flex-col gap-2 overflow-auto p-3 sm:p-4" onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();choose(selected+(e.key==='ArrowRight'?1:-1))}}}>
    <DialogHeader><DialogTitle className="pr-8 text-left break-words text-base font-semibold">{name} · Gallery</DialogTitle></DialogHeader>
    <div ref={viewer} className="relative grid h-[50dvh] min-h-40 touch-none select-none place-items-center overflow-hidden rounded-xl bg-muted"
     onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y}}}
     onPointerMove={e=>{if(!drag.current||zoom<=1)return;const maxX=e.currentTarget.clientWidth*(zoom-1)/2,maxY=e.currentTarget.clientHeight*(zoom-1)/2;setPan({x:Math.max(-maxX,Math.min(maxX,drag.current.px+e.clientX-drag.current.x)),y:Math.max(-maxY,Math.min(maxY,drag.current.py+e.clientY-drag.current.y))})}}
     onPointerUp={e=>{const start=drag.current;drag.current=null;if(start&&zoom===1&&Math.abs(e.clientX-start.x)>55)choose(selected+(e.clientX<start.x?1:-1))}}
     onPointerCancel={()=>{drag.current=null}}>
      {photos[selected]&&<GalleryImage key={photos[selected]} url={photos[selected]!} alt={name+' enlarged photo '+(selected+1)} style={{transform:'translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')'}}/>}
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2">
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Previous product photo" disabled={selected===0} onClick={()=>choose(selected-1)}>‹</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Zoom out" disabled={zoom<=1} onClick={()=>moveZoom(zoom-.5)}>−</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Reset image zoom" onClick={reset}>{Math.round(zoom*100)}%</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Zoom in" disabled={zoom>=4} onClick={()=>moveZoom(zoom+.5)}>+</Button>
     <Button variant="ghost" className="min-h-11 min-w-11" aria-label="Next product photo" disabled={selected>=photos.length-1} onClick={()=>choose(selected+1)}>›</Button>
    </div>{thumbs}<p className="text-center text-xs text-muted-foreground">{selected+1} of {photos.length} seller photos · Zoom and drag to inspect.</p>
   </DialogContent>
  </Dialog>
 </div>
}
