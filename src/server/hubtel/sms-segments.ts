/** Estimate standard concatenated SMS segments, not a carrier invoice.
 * The GSM extension table consumes two septets. Unicode messages use UTF-16
 * code units under the customary UCS-2 label. A multi-unit character is
 * never split across segments. Actual provider encoding may differ. */
const basic=new Set([...'\x40£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'])
const extension=new Set([...'\f^{}\\[~]|€'])
export function estimateSegments(body:string):{segments:number;encoding:'GSM-7'|'UCS-2';chars:number}{
 const chars=[...body]
 const gsm=chars.every(c=>basic.has(c)||extension.has(c))
 const units=chars.map(c=>gsm?(extension.has(c)?2:1):c.length)
 const total=units.reduce((sum,n)=>sum+n,0)
 const single=gsm?160:70
 const multipart=gsm?153:67
 let segments=total===0?0:1
 if(total>single){
  let occupied=0
  for(const n of units){
   if(occupied+n>multipart){segments++;occupied=0}
   occupied+=n
  }
 }
 return {segments,encoding:gsm?'GSM-7':'UCS-2',chars:chars.length}
}
