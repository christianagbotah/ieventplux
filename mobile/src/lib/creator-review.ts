export type CreatorEvent={id:string;title:string;status:string;visibility:string}
export type CreatorClip={id:string;eventId:string|null;caption:string|null;status:string;createdAt:string;event:{title:string;status:string;visibility:string}|null}
export type CreatorReview={enabled:boolean;maxBytes:number;maxPending:number;events:CreatorEvent[];clips:CreatorClip[];counts:{total:number;pending:number;ready:number}}
export function creatorReviewLabel(status:string){
 if(status==='PROCESSING')return 'Pending review'
 if(status==='READY')return 'Ready media'
 if(status==='REJECTED')return 'Rejected'
 if(status==='FAILED')return 'Processing failed'
 return 'Status unavailable'
}
export function canSubmitCreatorClip(state:CreatorReview|null,eventId:string,rights:boolean,consent:boolean,busy:boolean){
 return Boolean(state?.enabled&&!busy&&rights&&consent&&state.events.some(e=>e.id===eventId)&&Number.isSafeInteger(state.counts.pending)&&state.counts.pending>=0&&state.counts.pending<state.maxPending)
}
