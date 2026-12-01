import {parseCompareIds} from './public-event-compare'
export function toggleCompareId(ids:string[],id:string){
 if(ids.includes(id))return ids.filter(x=>x!==id)
 try{return parseCompareIds([...ids,id].join(','))}catch{return ids}
}
export function verifiedCompareRows<T extends {id:string}>(ids:string[],rows:T[]){
 const found=new Map<string,T>()
 for(const row of rows)if(ids.includes(row.id)&&!found.has(row.id))found.set(row.id,row)
 return ids.flatMap(id=>{const row=found.get(id);return row?[row]:[]})
}
export function comparePrice(types:{priceMinor:number;currency?:string}[],format:(n:number,currency:string)=>string){
 if(!types.length||types.some(t=>!Number.isSafeInteger(t.priceMinor)||t.priceMinor<0))return 'View ticket options'
 const currencies=new Set(types.map(t=>t.currency??'GHS'))
 const min=Math.min(...types.map(t=>t.priceMinor)),max=Math.max(...types.map(t=>t.priceMinor))
 if(max===0)return 'Free'
 if(currencies.size!==1)return 'View ticket prices'
 if(min===0)return 'Free & paid'
 return (min===max?'':'From ')+format(min,types[0]?.currency??'GHS')
}
