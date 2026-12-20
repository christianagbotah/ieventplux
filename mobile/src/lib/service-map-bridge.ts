/** Accept only the expected HTTPS page and a coarse, Ghana public pin. */
export function serviceMapUrl(base:string|null):string|null{
 if(!base)return null
 try{const u=new URL(base);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash?u.href:null}catch{return null}
}
export function readServiceMapMessage(raw:string,source:string,expected:string){
 if(source!==expected||raw.length>180)return null
 try{
  const v=JSON.parse(raw)
  if(!v||typeof v!=='object'||Array.isArray(v))return null
  if(v.type==='cancel'&&Object.keys(v).length===1)return {type:'cancel' as const}
  const {latitude,longitude}=v
  if(v.type!=='community-pin'||Object.keys(v).length!==3||typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude<4||latitude>12||longitude< -4||longitude>2||Math.abs(latitude*100-Math.round(latitude*100))>1e-7||Math.abs(longitude*100-Math.round(longitude*100))>1e-7)return null
  return {type:'community-pin' as const,latitude,longitude}
 }catch{return null}
}
