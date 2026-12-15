type Provider={key:string;configured:boolean;mode:string}
export function productionProviderGates(raw:unknown,commercial:boolean){
 if(!Array.isArray(raw)||raw.some(i=>!i||typeof i.key!=='string'||typeof i.configured!=='boolean'||!['real','simulated','unavailable'].includes(i.mode)))throw Error('Production integration status is malformed.')
 const providers=raw as Provider[]
 if(new Set(providers.map(p=>p.key)).size!==providers.length)throw Error('Duplicate production integration status.')
 const byKey=new Map(providers.map(p=>[p.key,p]))
 const unsafe:string[]=[]
 for(const key of ['hubtel-checkout','hubtel-sms','paystack-checkout']){
  const p=byKey.get(key)
  if(!p||p.mode==='simulated')unsafe.push(key)
 }
 // Direct settlement forbids platform-held third-party payouts, even if
 // historical credentials remain configured for reconciliation.
 if(byKey.get('hubtel-sendmoney')?.mode!=='unavailable')unsafe.push('hubtel-sendmoney')
 const required=['paystack-checkout','hubtel-checkout','hubtel-sms','cloudflare-stream','smtp-email']
 const missing=commercial?required.filter(key=>{const p=byKey.get(key);return !p?.configured||p.mode!=='real'}):[]
 return {unsafe,missing}
}
