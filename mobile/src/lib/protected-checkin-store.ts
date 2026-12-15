import type {KVStore} from './kv-store'

/** Native SecureStore keeps each bounded record in the OS protected store.
 * AsyncStorage holds only a manifest, non-sensitive report counters and a
 * recovery journal. The OS, not application code, supplies cryptography.
 * This is not protection from an unlocked or compromised device. */
export interface ProtectedRecordStore {
 get(key:string):Promise<string|null>
 put(key:string,value:string):Promise<void>
 remove(key:string):Promise<void>
 digest(value:string):Promise<string>
}
type Ref={id:string;chunks:number}
type Header={syncedAt:string;synced:number;retained:number;droppedAtCap:number}
type Manifest={format:'protected-v1';kind:'queue'|'report';refs:Ref[];header?:Header}
const MAX_ROWS=500,MAX_CHUNKS=40,CHUNK_POINTS=400
const managed=(key:string)=>key.startsWith('ieventplux.checkin.v2.')&&(key.endsWith('.queue')||key.endsWith('.report'))
const journal=(key:string)=>key+'.protected-journal'
const secret=(ref:Ref,i:number)=>'ieventplux.checkin.record.'+ref.id+'.'+i
const err=()=>Error('Protected scan storage is unavailable or unreadable. Existing records were not acknowledged.')
function refs(value:unknown,max=MAX_ROWS):Ref[]{
 if(!Array.isArray(value)||value.length>max)throw err()
 const result:Ref[]=value.map(r=>{
  if(!r||typeof r.id!=='string'||!/^[a-f0-9]{64}$/.test(r.id)||!Number.isInteger(r.chunks)||r.chunks<1||r.chunks>MAX_CHUNKS)throw err()
  return {id:r.id,chunks:r.chunks}
 })
 if(new Set(result.map(r=>r.id)).size!==result.length)throw err()
 return result
}
function reportHeader(value:unknown):Header{
 if(!value||typeof value!=='object')throw err()
 const x=value as Header
 if(typeof x.syncedAt!=='string'||!Number.isFinite(Date.parse(x.syncedAt))||![x.synced,x.retained,x.droppedAtCap].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_ROWS))throw err()
 return {syncedAt:x.syncedAt,synced:x.synced,retained:x.retained,droppedAtCap:x.droppedAtCap}
}
function manifest(raw:string|null,key:string):Manifest|null{
 if(raw===null)return null
 const x=JSON.parse(raw)
 if(x?.format!=='protected-v1')return null
 const kind=key.endsWith('.queue')?'queue':'report'
 if(x.kind!==kind)throw err()
 return {format:'protected-v1',kind,refs:refs(x.refs),...(kind==='report'?{header:reportHeader(x.header)}:{})}
}
function split(text:string):string[]{
 const points=Array.from(text),parts:string[]=[]
 for(let i=0;i<points.length;i+=CHUNK_POINTS)parts.push(points.slice(i,i+CHUNK_POINTS).join(''))
 if(!parts.length||parts.length>MAX_CHUNKS)throw err()
 return parts
}
function recordList(raw:string,key:string){
 const value=JSON.parse(raw),kind=key.endsWith('.queue')?'queue':'report'
 const records=kind==='queue'?value:value?.review
 if(!Array.isArray(records)||records.length>MAX_ROWS||!records.every(r=>r&&typeof r==='object'&&!Array.isArray(r)))throw err()
 return {kind,records:records as object[],header:kind==='report'?reportHeader(value):undefined} as const
}
export function protectedCheckinStore(index:KVStore,vault:ProtectedRecordStore):KVStore{
 let tail:Promise<unknown>=Promise.resolve()
 function serial<T>(task:()=>Promise<T>):Promise<T>{
  const work=tail.then(task,task)
  tail=work.then(()=>undefined,()=>undefined)
  return work
 }
 async function removeRef(ref:Ref){for(let i=0;i<ref.chunks;i++)await vault.remove(secret(ref,i))}
 async function recover(key:string){
  const raw=await index.getItem(journal(key))
  if(!raw)return
  const candidates=refs(JSON.parse(raw),MAX_ROWS*2)
  const current=manifest(await index.getItem(key),key)
  const live=new Set(current?.refs.map(r=>r.id)??[])
  for(const ref of candidates)if(!live.has(ref.id))await removeRef(ref)
  await index.multiRemove([journal(key)])
 }
 async function write(key:string,value:string){
  await recover(key)
  const old=manifest(await index.getItem(key),key)
  const {kind,records,header}=recordList(value,key)
  const previous=new Set(old?.refs.map(r=>r.id)??[])
  const next:Ref[]=[],pending:{ref:Ref;parts:string[]}[]=[]
  for(const row of records){
   const text=JSON.stringify(row)
   const id=await vault.digest(JSON.stringify([key,text]))
   if(!/^[a-f0-9]{64}$/.test(id))throw err()
   const parts=split(text),ref={id,chunks:parts.length}
   next.push(ref)
   if(!previous.has(id))pending.push({ref,parts})
  }
  refs(next)
  const all=new Map<string,Ref>()
  for(const r of [...(old?.refs??[]),...next])all.set(r.id,r)
  // Persist the cleanup intent BEFORE any secret writes. Interrupted writes
  // never replace the previous manifest, and orphan chunks can be reclaimed.
  await index.setItem(journal(key),JSON.stringify([...all.values()]))
  for(const {ref,parts} of pending)for(let i=0;i<parts.length;i++)await vault.put(secret(ref,i),parts[i]!)
  const committed:Manifest={format:'protected-v1',kind,refs:next,...(header?{header}:{})}
  await index.setItem(key,JSON.stringify(committed))
  // The committed manifest is the acknowledgement boundary. Cleanup can be
  // retried after restart without rolling back an already acknowledged scan.
  await recover(key).catch(()=>{})
 }
 async function read(key:string):Promise<string|null>{
  await recover(key)
  const raw=await index.getItem(key)
  if(raw===null)return null
  let m=manifest(raw,key)
  if(!m){
   // Migrate only owner-scoped legacy records, preserving exact contents.
   // The old index remains intact until the protected manifest is committed.
   await write(key,raw)
   m=manifest(await index.getItem(key),key)
   if(!m)throw err()
  }
  const records:object[]=[]
  for(const ref of m.refs){
   let text=''
   for(let i=0;i<ref.chunks;i++){
    const part=await vault.get(secret(ref,i))
    if(part===null||Array.from(part).length>CHUNK_POINTS)throw err()
    text+=part
   }
   if(await vault.digest(JSON.stringify([key,text]))!==ref.id)throw err()
   const row=JSON.parse(text)
   if(!row||typeof row!=='object'||Array.isArray(row))throw err()
   records.push(row)
  }
  return JSON.stringify(m.kind==='queue'?records:{...m.header,review:records})
 }
 async function remove(key:string){
  await recover(key)
  const old=manifest(await index.getItem(key),key)
  if(old)await index.setItem(journal(key),JSON.stringify(old.refs))
  await index.multiRemove([key])
  await recover(key)
 }
 return {
  getItem:key=>managed(key)?serial(()=>read(key)):index.getItem(key),
  setItem:(key,value)=>managed(key)?serial(()=>write(key,value)):index.setItem(key,value),
  getAllKeys:async()=> (await index.getAllKeys()).filter(key=>!key.endsWith('.protected-journal')),
  multiRemove:keys=>serial(async()=>{for(const key of keys){if(managed(key))await remove(key);else await index.multiRemove([key])}}),
 }
}
let defaultStore:KVStore|undefined
export async function loadProtectedCheckinStore(index:KVStore):Promise<KVStore>{
 if(defaultStore)return defaultStore
 const SecureStore=await import('expo-secure-store')
 const Crypto=await import('expo-crypto')
 if(!await SecureStore.isAvailableAsync())throw Error('Device-protected storage unavailable. Offline check-in is disabled.')
 const options={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}
 defaultStore??=protectedCheckinStore(index,{
  get:key=>SecureStore.getItemAsync(key,options),
  put:(key,value)=>SecureStore.setItemAsync(key,value,options),
  remove:key=>SecureStore.deleteItemAsync(key,options),
  digest:value=>Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,value),
 })
 return defaultStore
}
