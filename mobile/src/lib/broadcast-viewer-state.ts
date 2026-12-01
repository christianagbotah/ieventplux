export function broadcastPhase(status:string,recordingAvailable:boolean){
 if(status==='LIVE')return {label:'Live',canPreview:true,isLive:true}
 if(status==='ENDED')return {label:recordingAvailable?'Replay':'Ended',canPreview:recordingAvailable,isLive:false}
 if(status==='SCHEDULED')return {label:'Scheduled',canPreview:false,isLive:false}
 return {label:status==='FAILED'?'Unavailable':'Not live',canPreview:false,isLive:false}
}
export function previewSessionAllowed(status:string,recordingAvailable:boolean,authenticated:boolean,allowed:boolean,delivery:string){
 return authenticated&&allowed&&delivery==='SYNTHETIC'&&broadcastPhase(status,recordingAvailable).canPreview
}
