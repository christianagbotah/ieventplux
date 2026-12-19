'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {coverRect,moveCover,DEFAULT_COVER_FRAME,type CoverFrame} from '../../../mobile/src/lib/cover-frame'

export function CoverFrameEditor({file,busy,onCancel,onApply}:{file:File;busy:boolean;onCancel:()=>void;onApply:(frame:CoverFrame)=>void}){
 const [url,setUrl]=useState(''),[size,setSize]=useState<{width:number;height:number}|null>(null),[error,setError]=useState(''),[frame,setFrame]=useState(DEFAULT_COVER_FRAME)
 const viewport=useRef<HTMLDivElement>(null)
 const drag=useRef<{x:number;y:number;frame:CoverFrame}|null>(null)
 useEffect(()=>{const objectUrl=URL.createObjectURL(file);setUrl(objectUrl);return()=>URL.revokeObjectURL(objectUrl)},[file])
 const maxZoom=size?Math.min(3,Math.floor(Math.min(size.width/16,size.height/9))):1
 const rect=size?coverRect(size.width,size.height,frame):null
 const move=(dx:number,dy:number)=>{const width=viewport.current?.clientWidth??0;if(size&&width)setFrame(v=>moveCover(v,size.width,size.height,width,dx,dy))}
 return <section aria-label="Adjust event cover" className="space-y-3 rounded-xl border border-border bg-card p-3">
  <h3 className="font-semibold">Adjust event cover</h3>
  <p className="text-sm text-muted-foreground">Drag the photo to position it, or use the zoom and arrow controls. The saved cover is cropped to 16:9.</p>
  {error?<p role="alert" className="text-sm text-destructive">{error}</p>:null}
  {url&&<div ref={viewport} aria-label="Cover crop preview" className="relative aspect-video w-full touch-none overflow-hidden rounded-lg bg-muted"
    onPointerDown={e=>{if(busy||!size||error)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,frame}}}
    onPointerMove={e=>{const start=drag.current;if(start&&size&&e.currentTarget.clientWidth)setFrame(moveCover(start.frame,size.width,size.height,e.currentTarget.clientWidth,e.clientX-start.x,e.clientY-start.y))}}
    onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}>
    <img src={url} alt="Event artwork crop preview" draggable={false} onLoad={e=>{const {naturalWidth:width,naturalHeight:height}=e.currentTarget;if(width<16||height<9||width*height>15_000_000)setError('Choose an image between 16 × 9 pixels and 15 megapixels.');else setSize({width,height})}} onError={()=>setError('This image could not be displayed.')} className="pointer-events-none absolute max-w-none select-none" style={rect&&size?{width:size.width/rect.width*100+'%',height:size.height/rect.height*100+'%',left:-rect.left/rect.width*100+'%',top:-rect.top/rect.height*100+'%'}:{width:'100%',height:'100%',objectFit:'contain'}}/>
  </div>}
  {size&&!error?<><label className="block text-sm font-medium">Zoom: {Math.round(frame.zoom*100)}%<input aria-label="Cover zoom" className="block w-full accent-primary" type="range" min={1} max={maxZoom} step={.05} disabled={busy||maxZoom<=1} value={frame.zoom} onChange={e=>setFrame(v=>({...v,zoom:Number(e.target.value)}))}/></label>
   <div className="flex flex-wrap gap-2">{[{label:'Move left',symbol:'←',dx:-20,dy:0},{label:'Move right',symbol:'→',dx:20,dy:0},{label:'Move up',symbol:'↑',dx:0,dy:-20},{label:'Move down',symbol:'↓',dx:0,dy:20}].map(b=><Button key={b.label} type="button" variant="outline" aria-label={b.label} disabled={busy} onClick={()=>move(b.dx,b.dy)}>{b.symbol}</Button>)}<Button type="button" variant="outline" disabled={busy} onClick={()=>setFrame(DEFAULT_COVER_FRAME)}>Reset</Button></div></>:null}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!size||!!error} loading={busy} onClick={()=>onApply(frame)}>Apply cover</Button><Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button></div>
 </section>
}
