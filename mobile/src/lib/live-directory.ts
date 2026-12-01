export type DirectoryBroadcast = {
 id:string;title:string;status:string;recordingStatus:string;accessPolicy:string;
 priceMinor?:number|null;replayPriceMinor?:number|null;currency:string;
 startedAt?:string|null;endedAt?:string|null;minutesUsed?:number|null;viewerCapacity?:number;
 event:{id:string;slug:string;title:string;coverImageUrl?:string|null;org:{name:string;slug:string}}
}
export function liveDirectory(data:{live:DirectoryBroadcast[];replays:DirectoryBroadcast[]}){
 if(!Array.isArray(data.live)||!Array.isArray(data.replays))throw Error('Invalid broadcast directory.')
 const seen=new Set<string>()
 const keep=(b:DirectoryBroadcast)=>{if(!b.id||seen.has(b.id))return false;seen.add(b.id);return true}
 return {live:data.live.filter(b=>b.status==='LIVE').filter(keep),
 replays:data.replays.filter(b=>b.status==='ENDED'&&b.recordingStatus==='AVAILABLE').filter(keep)}
}
export function broadcastDirectoryStatus(ready:boolean,failed:boolean,liveCount:number){
 if(failed)return {label:'Refresh needed',count:null,onAir:false}
 if(!ready)return {label:'Checking live',count:null,onAir:false}
 return {label:liveCount>0?'On air':'Live hub',count:liveCount,onAir:liveCount>0}
}
export function broadcastAccessLabel(b:DirectoryBroadcast,format:(minor:number,currency:string)=>string){
 if(b.accessPolicy==='PAID'){
  const price=b.status==='ENDED'?(b.replayPriceMinor??b.priceMinor):b.priceMinor
  return Number.isSafeInteger(price)&&typeof price==='number'&&price>0&&typeof b.currency==='string'&&/^[A-Z]{3}$/.test(b.currency)?'Pass '+format(price,b.currency):'Paid pass'
 }
 if(b.accessPolicy==='FREE')return 'Free stream'
 if(b.accessPolicy==='TICKET_HOLDERS')return 'Ticket holders'
 return 'Invitation / access review'
}
