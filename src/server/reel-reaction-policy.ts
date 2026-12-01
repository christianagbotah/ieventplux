export const publicReelWhere={kind:'CLIP',status:'READY',org:{status:'ACTIVE',deletedAt:null},event:{visibility:'PUBLIC',deletedAt:null,status:{in:['PUBLISHED','LIVE','ENDED']},org:{status:'ACTIVE',deletedAt:null}}}
export function reelReactionInput(body:Record<string,unknown>){
 const targetId=body.targetId
 if(body.targetType!=='MEDIA'||typeof targetId!=='string'||!targetId.trim()||targetId.length>128||body.kind!=='HEART')return null
 // Older released clients only offer Love; their retry must not undo it.
 const active=body.active===undefined?true:body.active
 return typeof active==='boolean'?{targetId,active}:null
}
export function lovedReels(rows:readonly {targetId:string;kind:string}[]){
 return new Set(rows.filter(row=>row.kind==='HEART').map(row=>row.targetId))
}
