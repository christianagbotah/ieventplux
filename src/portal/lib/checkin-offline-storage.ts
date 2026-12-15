/** Browser-local durable pending scans; never confirmed admission.
 * AES-GCM protects stored credentials, not a compromised same-origin script
 * or an unlocked browser profile. No roster or payment information is stored. */
import {createOfflineScanKey,openScanCredential,pendingCredentialFresh,sealScanCredential,type SealedCredential} from './checkin-offline-crypto'
export type PendingScan={eventId:string;payload:string;clientScanId:string;at:string}
type Context=Omit<PendingScan,'payload'>&{key:string;scope:string}
type LegacyScan=Context&{payload:string}
type ProtectedScan=Context&SealedCredential&{format:'sealed';keyId:string}
type ExpiredScan=Context&{format:'expired'}
type StoredScan=LegacyScan|ProtectedScan|ExpiredScan
type StoredKey={scope:string;id:string;key:CryptoKey}
export type PendingRecovery={scans:PendingScan[];expired:number}
const DB_NAME='ieventplux-checkin-pending-v1',STORE_NAME='pending',INDEX_NAME='scope',KEY_STORE='keys'
export const MAX_PENDING_SCANS=500
const blockedAccounts=new Set<string>()
const purges=new Map<string,Promise<void>>()

export function offlineScanScope(userId:string,orgId:string):string{
 if(!userId||!orgId)throw Error('Offline check-in requires an authenticated organizer.')
 return JSON.stringify([userId,orgId])
}
function accountFor(scope:string):string{
 try{const pair=JSON.parse(scope);if(Array.isArray(pair)&&pair.length===2&&pair.every(v=>typeof v==='string'&&v.length>0))return pair[0]}catch{}
 throw Error('Invalid offline scan scope.')
}
export function scanKey(scope:string,clientScanId:string){return scope+':'+clientScanId}
function credentialIdentity(payload:string):string{
 const trimmed=payload.trim()
 return /^TKT-/i.test(trimmed)?trimmed.toUpperCase():trimmed
}
export function isAlreadyPending(scans:PendingScan[],eventId:string,payload:string){
 const normalized=credentialIdentity(payload)
 return scans.some(scan=>scan.eventId===eventId&&credentialIdentity(scan.payload)===normalized)
}
export function validatePendingScan(value:PendingScan):void{
 if(!value.eventId||!(/^[a-zA-Z0-9_-]{1,128}$/).test(value.eventId))throw Error('Invalid event context.')
 if(!value.clientScanId||!(/^[a-zA-Z0-9_-]{1,128}$/).test(value.clientScanId))throw Error('Invalid scan identifier.')
 if(typeof value.payload!=='string'||!value.payload.trim()||value.payload.length>2048)throw Error('Ticket code cannot be stored safely.')
 if(!Number.isFinite(Date.parse(value.at)))throw Error('Scan timestamp is invalid.')
}
export function acknowledgedScanIds<T extends {clientScanId:string}>(batch:T[],synced:number,results:unknown):string[]{
 if(!Number.isSafeInteger(synced)||synced<0||synced>batch.length||!Array.isArray(results)||results.length!==synced||
 !results.every((entry,i)=>entry&&typeof entry==='object'&&(entry as {clientScanId?:string}).clientScanId===batch[i]?.clientScanId&&['ADMITTED','DUPLICATE','INVALID','CONFLICT'].includes((entry as {result?:string}).result??'')))
 throw Error('The server returned an incomplete reconciliation. Scans are kept for retry.')
 return batch.slice(0,synced).map(scan=>scan.clientScanId)
}
function openQueue():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(Error('Browser storage is not available. Offline queueing is disabled.'));return}
  const request=indexedDB.open(DB_NAME,2)
  let blocked=false
  request.onupgradeneeded=()=>{
   const db=request.result
   if(!db.objectStoreNames.contains(STORE_NAME)){const s=db.createObjectStore(STORE_NAME,{keyPath:'key'});s.createIndex(INDEX_NAME,'scope',{unique:false})}
   if(!db.objectStoreNames.contains(KEY_STORE))db.createObjectStore(KEY_STORE,{keyPath:'scope'})
  }
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();if(blocked)db.close();else resolve(db)}
  request.onerror=()=>reject(Error('Cannot open the browser check-in queue.'))
  request.onblocked=()=>{blocked=true;reject(Error('Close old check-in tabs and retry the protected queue upgrade.'))}
 })
}
type TxWork<T>=(rows:IDBObjectStore,keys:IDBObjectStore,done:(value:T)=>void,abort:(message:string)=>void)=>void
async function operate<T>(mode:IDBTransactionMode,work:TxWork<T>):Promise<T>{
 const db=await openQueue()
 return new Promise((resolve,reject)=>{
  let result:T,failed:string|undefined
  try{
   const tx=db.transaction([STORE_NAME,KEY_STORE],mode)
   tx.oncomplete=()=>{db.close();resolve(result)}
   tx.onabort=()=>{db.close();reject(Error(failed??'Browser could not commit the protected scan queue.'))}
   tx.onerror=()=>{}
   work(tx.objectStore(STORE_NAME),tx.objectStore(KEY_STORE),value=>{result=value},message=>{failed=message;tx.abort()})
  }catch{db.close();reject(Error('Browser storage is unavailable. The scan was not queued.'))}
 })
}
function assertActive(scope:string,mayWrite:()=>boolean=()=>true){
 if(blockedAccounts.has(accountFor(scope))||!mayWrite())throw Error('Your account changed. The scan was not saved.')
}
async function waitForScope(scope:string,mayWrite:()=>boolean=()=>true){
 const account=accountFor(scope)
 await purges.get(account)
 assertActive(scope,mayWrite)
}
function keyFor(scope:string,allowCreate:boolean,mayWrite:()=>boolean=()=>true):Promise<StoredKey>{
 return (async()=>{
  await waitForScope(scope,mayWrite)
  const existing=await operate<StoredKey|undefined>('readonly',(_,keys,done)=>{const q=keys.get(scope);q.onsuccess=()=>done(q.result as StoredKey|undefined)})
  if(existing)return existing
  if(!allowCreate)throw Error('The protected queue key is missing. Do not clear browser data before contacting your administrator.')
  const candidate:StoredKey={scope,id:crypto.randomUUID(),key:await createOfflineScanKey()}
  assertActive(scope,mayWrite)
  return operate<StoredKey>('readwrite',(_,keys,done,abort)=>{
   const q=keys.get(scope)
   q.onsuccess=()=>{
    try{assertActive(scope,mayWrite)}catch{abort('Your account changed. The scan was not saved.');return}
    const prior=q.result as StoredKey|undefined
    if(prior){done(prior);return}
    keys.add(candidate);done(candidate)
   }
  })
 })()
}
function context(row:Context):Context{return {key:row.key,scope:row.scope,eventId:row.eventId,clientScanId:row.clientScanId,at:row.at}}
function expired(row:Context):ExpiredScan{return {...context(row),format:'expired'}}
function isSealed(row:StoredScan):row is ProtectedScan{return 'format' in row&&row.format==='sealed'}
function isExpired(row:StoredScan):row is ExpiredScan{return 'format' in row&&row.format==='expired'}
function checkedContext(row:StoredScan,scope:string){
 if(row.scope!==scope||row.key!==scanKey(scope,row.clientScanId))throw Error('Stored scan scope mismatch.')
 validatePendingScan({...context(row),payload:'placeholder'})
}
async function replaceRows(scope:string,replacements:{before:StoredScan;after:StoredScan}[],key:StoredKey|undefined,mayWrite:()=>boolean){
 if(!replacements.length)return
 await operate<void>('readwrite',(rows,keys,done,abort)=>{
  const apply=()=>{
   try{assertActive(scope,mayWrite)}catch{abort('Your account changed. Queue recovery stopped.');return}
   for(const pair of replacements){
    const q=rows.get(pair.before.key)
    q.onsuccess=()=>{
     const current=q.result as StoredScan|undefined
     // Never resurrect an acknowledged scan or overwrite another tab's change.
     if(!current||current.scope!==scope||current.at!==pair.before.at||current.eventId!==pair.before.eventId||current.clientScanId!==pair.before.clientScanId)return
     if(isExpired(current))return
     if(isExpired(pair.after)){rows.put(pair.after);return}
     if(!isSealed(current)&&!isExpired(current)&&!isSealed(pair.before)&&!isExpired(pair.before)&&current.payload===pair.before.payload)rows.put(pair.after)
    }
   }
   done(undefined)
  }
  if(!key){apply();return}
  const q=keys.get(scope);q.onsuccess=()=>{if((q.result as StoredKey|undefined)?.id!==key.id){abort('Protected queue changed. Reload to recover scans.');return}apply()}
 })
}
export async function loadPendingScans(scope:string,mayWrite:()=>boolean=()=>true):Promise<PendingRecovery>{
 await waitForScope(scope,mayWrite)
 const records=await operate<StoredScan[]>('readonly',(rows,_,done)=>{const q=rows.index(INDEX_NAME).getAll(scope,MAX_PENDING_SCANS+1);q.onsuccess=()=>done(q.result as StoredScan[])})
 if(records.length>MAX_PENDING_SCANS)throw Error('Offline queue exceeds its recovery limit.')
 const now=Date.now(),changes:{before:StoredScan;after:StoredScan}[]=[],scans:PendingScan[]=[]
 let expiredCount=0,key:StoredKey|undefined
 for(const row of records)checkedContext(row,scope)
 const fresh=records.filter(row=>!isExpired(row)&&pendingCredentialFresh(row.at,now))
 if(fresh.length)key=await keyFor(scope,!fresh.some(isSealed),mayWrite)
 for(const row of records){
  assertActive(scope,mayWrite)
  if(isExpired(row)){expiredCount++;continue}
  if(!pendingCredentialFresh(row.at,now)){expiredCount++;changes.push({before:row,after:expired(row)});continue}
  if(!key)throw Error('Protected queue key unavailable.')
  let payload:string
  if(isSealed(row)){
   if(row.keyId!==key.id)throw Error('Protected queue key mismatch.')
   payload=await openScanCredential(key.key,scope,key.id,row,row)
  }else{
   payload=row.payload
   // Recover old plaintext records in place without changing their scan IDs.
   validatePendingScan({...row,payload})
   changes.push({before:row,after:{...context(row),format:'sealed',keyId:key.id,...await sealScanCredential(key.key,scope,key.id,row,payload)}})
  }
  const scan={eventId:row.eventId,payload,clientScanId:row.clientScanId,at:row.at}
  validatePendingScan(scan);scans.push(scan)
 }
 await replaceRows(scope,changes,key,mayWrite)
 assertActive(scope,mayWrite)
 return {scans:scans.sort((a,b)=>a.at.localeCompare(b.at)),expired:expiredCount}
}
export async function savePendingScan(scope:string,scan:PendingScan,mayWrite:()=>boolean=()=>true):Promise<void>{
 validatePendingScan(scan)
 if(!pendingCredentialFresh(scan.at))throw Error('This scan is outside the offline capture window.')
 await waitForScope(scope,mayWrite)
 const key=await keyFor(scope,true,mayWrite)
 const row:ProtectedScan={...context({...scan,scope,key:scanKey(scope,scan.clientScanId)}),format:'sealed',keyId:key.id,...await sealScanCredential(key.key,scope,key.id,scan,scan.payload)}
 assertActive(scope,mayWrite)
 return operate<void>('readwrite',(rows,keys,done,abort)=>{
  const q=keys.get(scope)
  q.onsuccess=()=>{
   if((q.result as StoredKey|undefined)?.id!==key.id){abort('Protected queue changed. Reload before scanning.');return}
   const count=rows.index(INDEX_NAME).count(scope)
   count.onsuccess=()=>{
    try{assertActive(scope,mayWrite)}catch{abort('Your account changed. The scan was not saved.');return}
    if(count.result>=MAX_PENDING_SCANS){abort('This device has 500 pending or expired scan records. Reconcile or clear expired records before scanning.');return}
    rows.add(row);done(undefined)
   }
  }
 })
}
export async function acknowledgePendingScans(scope:string,scanIds:string[],mayWrite:()=>boolean=()=>true){
 if(!scanIds.length)return
 await waitForScope(scope,mayWrite)
 return operate<void>('readwrite',(rows,_,done,abort)=>{
  try{assertActive(scope,mayWrite)}catch{abort('Account changed. Reconciliation stopped.');return}
  for(const id of scanIds)rows.delete(scanKey(scope,id))
  done(undefined)
 })
}
export async function clearExpiredScans(scope:string,mayWrite:()=>boolean=()=>true){
 await waitForScope(scope,mayWrite)
 return operate<void>('readwrite',(rows,_,done,abort)=>{
  const q=rows.index(INDEX_NAME).openCursor(IDBKeyRange.only(scope))
  q.onsuccess=()=>{
   try{assertActive(scope,mayWrite)}catch{abort('Account changed. Queue cleanup stopped.');return}
   const cursor=q.result;if(!cursor){done(undefined);return}
   if(isExpired(cursor.value as StoredScan))cursor.delete()
   cursor.continue()
  }
 })
}
/** Count without exposing or decrypting credentials, including other org scopes. */
export async function countUserPendingScans(userId:string):Promise<number>{
 return operate<number>('readonly',(rows,_,done)=>{
  let count=0
  const q=rows.openCursor()
  q.onsuccess=()=>{
   const c=q.result;if(!c){done(count);return}
   try{if(accountFor(c.value.scope)===userId&&!isExpired(c.value as StoredScan))count++}catch{}
   c.continue()
  }
 })
}
/** Sign-out or account switch discards local credentials and their keys.
 * This does not change the server admission ledger. */
export function clearUserPendingScans(userId:string):Promise<void>{
 const previous=purges.get(userId)
 if(blockedAccounts.has(userId)&&previous)return previous
 blockedAccounts.add(userId)
 const work=operate<void>('readwrite',(rows,keys,done)=>{
  let remaining=2
  const clear=(store:IDBObjectStore)=>{
   const q=store.openCursor()
   q.onsuccess=()=>{
    const c=q.result
    if(!c){if(--remaining===0)done(undefined);return}
    try{if(accountFor(c.value.scope)===userId)c.delete()}catch{/* ignore unrelated malformed records */}
    c.continue()
   }
  }
  clear(rows);clear(keys)
 })
 purges.set(userId,work)
 return work
}
export function allowOfflineScanAccount(userId:string){blockedAccounts.delete(userId)}
