export function textSlot(lines:number,lineHeight:number,fontScale:number){return Math.ceil(lines*lineHeight*Math.max(1,Number.isFinite(fontScale)?fontScale:1))}
