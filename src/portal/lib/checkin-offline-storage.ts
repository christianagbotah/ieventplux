/** Browser-local durable pending scans; never confirmed admission.
 * AES-GCM protects stored credentials, not a compromised same-origin script
 * or an unlocked browser profile. Roster snapshots contain fingerprints only;
 * no ticket names, bearer credentials or payment information are retained. */
import {createOfflineScanKey,openScanCredential,pendingCredentialFresh,sealScanCredential,type SealedCredential} from './checkin-offline-crypto'
import {validateProofRoster,MAX_ROSTER_BYTES,type ProofRoster} from './checkin-roster-proof'
export type PendingScan={eventId:string;payload:string;clientScanId:string;at:string;deviceSessionId?:string|null}
type Context=Omit<PendingScan,'payload'>&{key:string;scope:string}
type LegacyScan=Context&{payload:string}
type ProtectedScan=Context&SealedCredential&{format:'sealed';keyId:string}
type ExpiredScan=Context&{format:'expired'}
type StoredScan=LegacyScan|ProtectedScan|ExpiredScan
type StoredKey={scope:string;id:string;key:CryptoKey}
export type PendingRecovery={scans:PendingScan[];expired:number}
const DB_NAME='ieventplux-checkin-pending-v1',STORE_NAME='pending',INDEX_NAME='scope',KEY_STORE='keys',ROSTER_STORE='rosters',REVIEW_STORE='reviews'
export const MAX_PENDING_SCANS=500
const blockedAccounts=new Set<string>()
const purges=new Map<string,Promise<void>>()
const failedPurges=new Set<string>()
// The marker contains only a random authorization generation. Storage
// operations in another tab must match the generation captured when its
// online account bootstrap succeeded. Never adopt a new marker implicitly.
const activeGenerations=new Map<string,string>()
const generationKey=(account:string)=>'ieventplux.checkin.generation.v1.'+encodeURIComponent(account)
function currentGeneration(account:string):string|null{
 try{return localStorage.getItem(generationKey(account))}catch{return null}
}
function rotateGeneration(account:string):string{
 const next=crypto.randomUUID()
 localStorage.setItem(generationKey(account),next)
 if(currentGeneration(account)!==next)throw Error('Scanner authorization changed in another tab.')
 return next
}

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
 if(value.deviceSessionId!==undefined&&value.deviceSessionId!==null&&(typeof value.deviceSessionId!=='string'||!(/^[a-zA-Z0-9_-]{1,128}$/).test(value.deviceSessionId)))throw Error('Invalid original scanner session.')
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
  const request=indexedDB.open(DB_NAME,4)
  let blocked=false
  request.onupgradeneeded=()=>{
   const db=request.result
   if(!db.objectStoreNames.contains(STORE_NAME)){const s=db.createObjectStore(STORE_NAME,{keyPath:'key'});s.createIndex(INDEX_NAME,'scope',{unique:false})}
   if(!db.objectStoreNames.contains(KEY_STORE))db.createObjectStore(KEY_STORE,{keyPath:'scope'})
   if(!db.objectStoreNames.contains(ROSTER_STORE)){const s=db.createObjectStore(ROSTER_STORE,{keyPath:'key'});s.createIndex(INDEX_NAME,'scope',{unique:false})}
   if(!db.objectStoreNames.contains(REVIEW_STORE)){const s=db.createObjectStore(REVIEW_STORE,{keyPath:'key'});s.createIndex(INDEX_NAME,'scope',{unique:false})}
  }
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();if(blocked)db.close();else resolve(db)}
  request.onerror=()=>reject(Error('Cannot open the browser check-in queue.'))
  request.onblocked=()=>{blocked=true;reject(Error('Close old check-in tabs and retry the protected queue upgrade.'))}
 })
}
type TxWork<T>=(rows:IDBObjectStore,keys:IDBObjectStore,done:(value:T)=>void,abort:(message:string)=>void,rosters:IDBObjectStore,reviews:IDBObjectStore)=>void
async function operate<T>(mode:IDBTransactionMode,work:TxWork<T>):Promise<T>{
 const db=await openQueue()
 return new Promise((resolve,reject)=>{
  let result:T,failed:string|undefined
  try{
   const tx=db.transaction([STORE_NAME,KEY_STORE,ROSTER_STORE,REVIEW_STORE],mode)
   tx.oncomplete=()=>{db.close();resolve(result)}
   tx.onabort=()=>{db.close();reject(Error(failed??'Browser could not commit the protected scan queue.'))}
   tx.onerror=()=>{}
   work(tx.objectStore(STORE_NAME),tx.objectStore(KEY_STORE),value=>{result=value},message=>{failed=message;tx.abort()},tx.objectStore(ROSTER_STORE),tx.objectStore(REVIEW_STORE))
  }catch{db.close();reject(Error('Browser storage is unavailable. The scan was not queued.'))}
 })
}
function assertActive(scope:string,mayWrite:()=>boolean=()=>true){
 const account=accountFor(scope),generation=activeGenerations.get(account)
 if(blockedAccounts.has(account)||!mayWrite()||!generation||currentGeneration(account)!==generation)throw Error('Scanner authorization changed. Reload and sign in again before accessing offline records.')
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
function context(row:Context):Context{return {key:row.key,scope:row.scope,eventId:row.eventId,clientScanId:row.clientScanId,at:row.at,...(row.deviceSessionId!==undefined?{deviceSessionId:row.deviceSessionId}:{})}}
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
     try{assertActive(scope,mayWrite)}catch{abort('Account changed. Queue recovery stopped.');return}
     const current=q.result as StoredScan|undefined
     // Never resurrect an acknowledged scan or overwrite another tab's change.
     if(!current||current.scope!==scope||current.at!==pair.before.at||current.eventId!==pair.before.eventId||current.clientScanId!==pair.before.clientScanId||current.deviceSessionId!==pair.before.deviceSessionId)return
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
  const scan={eventId:row.eventId,payload,clientScanId:row.clientScanId,at:row.at,...(row.deviceSessionId!==undefined?{deviceSessionId:row.deviceSessionId}:{})}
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
 activeGenerations.delete(userId)
 let fenced=false
 try{rotateGeneration(userId);fenced=true}catch{/* still attempt local cleanup; report unverifiable cross-tab protection */}
 const work=operate<void>('readwrite',(rows,keys,done,_abort,rosters,reviews)=>{
  let remaining=4
  const clear=(store:IDBObjectStore)=>{
   const q=store.openCursor()
   q.onsuccess=()=>{
    const c=q.result
    if(!c){if(--remaining===0)done(undefined);return}
    try{if(accountFor(c.value.scope)===userId)c.delete()}catch{/* ignore unrelated malformed records */}
    c.continue()
   }
  }
  clear(rows);clear(keys);clear(rosters);clear(reviews)
 })
 const completion=work.then(()=>{if(!fenced)throw Error('Cross-tab scanner sign-out could not be verified.');failedPurges.delete(userId)})
 purges.set(userId,completion)
 void completion.catch(()=>{failedPurges.add(userId);if(purges.get(userId)===completion)purges.delete(userId);blockedAccounts.add(userId);activeGenerations.delete(userId)})
 return completion
}
/** Call only after authenticated online account adoption. Old tabs never
 * refresh this generation on storage reads or writes. */
export function allowOfflineScanAccount(userId:string){
 if(failedPurges.has(userId))void clearUserPendingScans(userId).catch(()=>{})
 try{
  const generation=currentGeneration(userId)??rotateGeneration(userId)
  if(!generation)throw Error('Scanner authorization unavailable.')
  activeGenerations.set(userId,generation);blockedAccounts.delete(userId)
 }catch{activeGenerations.delete(userId);blockedAccounts.add(userId)}
}

type StoredRoster={key:string;scope:string;eventId:string;expiresAt:string;keyId:string;iv:Uint8Array;ciphertext:ArrayBuffer}
const rosterKey=(scope:string,eventId:string)=>JSON.stringify([scope,eventId])
const rosterAAD=(scope:string,eventId:string,keyId:string,expiresAt:string)=>new TextEncoder().encode(JSON.stringify(['ieventplux-checkin-roster-v1',scope,eventId,keyId,expiresAt]))
const MAX_ROSTERS_PER_SCOPE=3
function validateRosterIdentity(eventId:string){if(!/^[a-zA-Z0-9_-]{1,128}$/.test(eventId))throw Error('Invalid roster event.')}
export async function saveOfflineRoster(scope:string,roster:ProofRoster,mayWrite:()=>boolean=()=>true){
 const verified=validateProofRoster(roster,roster.eventId),eventId=verified.eventId
 await waitForScope(scope,mayWrite)
 const key=await keyFor(scope,true,mayWrite),iv=crypto.getRandomValues(new Uint8Array(12))
 const bytes=new TextEncoder().encode(JSON.stringify(verified))
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:rosterAAD(scope,eventId,key.id,verified.expiresAt),tagLength:128},key.key,bytes)
 const row:StoredRoster={key:rosterKey(scope,eventId),scope,eventId,expiresAt:verified.expiresAt,keyId:key.id,iv,ciphertext}
 return operate<void>('readwrite',(_rows,keys,done,abort,rosters)=>{
  const q=keys.get(scope)
  q.onsuccess=()=>{
   try{assertActive(scope,mayWrite)}catch{abort('Account changed. Roster not saved.');return}
   if((q.result as StoredKey|undefined)?.id!==key.id){abort('Protected storage changed. Download roster again.');return}
   const all=rosters.index(INDEX_NAME).getAll(scope,MAX_ROSTERS_PER_SCOPE+1)
   all.onsuccess=()=>{
    try{assertActive(scope,mayWrite)}catch{abort('Account changed. Roster not saved.');return}
    const current=(all.result as StoredRoster[]).filter(r=>r.key!==row.key)
    let count=0
    for(const r of current){if(!(Date.parse(r.expiresAt)>Date.now()))rosters.delete(r.key);else count++}
    if(count>=MAX_ROSTERS_PER_SCOPE){abort('Three current rosters are already saved for this organization. Remove an unused roster first.');return}
    rosters.put(row);done(undefined)
   }
  }
 })
}
export async function clearOfflineRoster(scope:string,eventId:string,mayWrite:()=>boolean=()=>true){
 validateRosterIdentity(eventId)
 await waitForScope(scope,mayWrite)
 return operate<void>('readwrite',(_rows,_keys,done,abort,rosters)=>{
  try{assertActive(scope,mayWrite)}catch{abort('Account changed. Roster cleanup stopped.');return}
  rosters.delete(rosterKey(scope,eventId));done(undefined)
 })
}
export async function loadOfflineRoster(scope:string,eventId:string,mayWrite:()=>boolean=()=>true):Promise<ProofRoster|null>{
 validateRosterIdentity(eventId)
 await waitForScope(scope,mayWrite)
 const row=await operate<StoredRoster|undefined>('readonly',(_rows,_keys,done,_abort,rosters)=>{const q=rosters.get(rosterKey(scope,eventId));q.onsuccess=()=>done(q.result as StoredRoster|undefined)})
 if(!row)return null
 if(!(Date.parse(row.expiresAt)>Date.now())){
  // Do not delete a newer snapshot another tab may have installed.
  await operate<void>('readwrite',(_rows,_keys,done,abort,rosters)=>{
   const q=rosters.get(row.key)
   q.onsuccess=()=>{
    try{assertActive(scope,mayWrite)}catch{abort('Account changed. Roster cleanup stopped.');return}
    const current=q.result as StoredRoster|undefined
    if(current&&current.expiresAt===row.expiresAt)rosters.delete(row.key)
    done(undefined)
   }
  })
  return null
 }
 if(row.scope!==scope||row.eventId!==eventId||row.key!==rosterKey(scope,eventId)||!(row.iv instanceof Uint8Array)||row.iv.length!==12||!(row.ciphertext instanceof ArrayBuffer)||row.ciphertext.byteLength<16||row.ciphertext.byteLength>MAX_ROSTER_BYTES+16)throw Error('Protected roster is unreadable. Download a fresh snapshot.')
 const key=await keyFor(scope,false,mayWrite)
 if(key.id!==row.keyId)throw Error('Protected roster key mismatch.')
 const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(row.iv),additionalData:rosterAAD(scope,eventId,key.id,row.expiresAt),tagLength:128},key.key,row.ciphertext)
 const roster=validateProofRoster(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decoded)),eventId)
 assertActive(scope,mayWrite)
 return roster
}

/** Preserve original scanner identity; legacy records retain the previous
 * selected-session behavior because their original device was never recorded. */
export function nextDeviceScanBatch(scans:PendingScan[],eventId:string,legacyDevice:string|null|undefined){
 const candidates=scans.filter(scan=>scan.eventId===eventId)
 const deviceFor=(scan:PendingScan)=>scan.deviceSessionId===undefined?(legacyDevice??null):scan.deviceSessionId
 const deviceSessionId=candidates.length?deviceFor(candidates[0]):null
 return {deviceSessionId,batch:candidates.filter(scan=>deviceFor(scan)===deviceSessionId).slice(0,200)}
}

export type ScanReview={eventId:string;clientScanId:string;at:string;reconciledAt:string;result:'DUPLICATE'|'INVALID'|'CONFLICT'}
type StoredReview=ScanReview&{key:string;scope:string}
export const MAX_SCAN_REVIEWS=500
const REVIEW_TTL=7*24*60*60*1000
const reviewFresh=(row:ScanReview,now=Date.now())=>Number.isFinite(Date.parse(row.reconciledAt))&&Date.parse(row.reconciledAt)<=now+5*60_000&&now-Date.parse(row.reconciledAt)<=REVIEW_TTL
export function projectScanReviews(batch:PendingScan[],synced:number,results:unknown,now=Date.now()):ScanReview[]{
 acknowledgedScanIds(batch,synced,results)
 return (results as {result:string}[]).flatMap((r,i)=>{
  if(r.result==='ADMITTED')return []
  const scan=batch[i]
  validatePendingScan(scan)
  return [{eventId:scan.eventId,clientScanId:scan.clientScanId,at:scan.at,reconciledAt:new Date(now).toISOString(),result:r.result as ScanReview['result']}]
 })
}
function reviewProjection(row:StoredReview,scope:string):ScanReview{
 if(row.scope!==scope||row.key!==scanKey(scope,row.clientScanId)||!['DUPLICATE','INVALID','CONFLICT'].includes(row.result))throw Error('Invalid stored reconciliation review.')
 validatePendingScan({eventId:row.eventId,clientScanId:row.clientScanId,at:row.at,payload:'placeholder'})
 return {eventId:row.eventId,clientScanId:row.clientScanId,at:row.at,reconciledAt:row.reconciledAt,result:row.result}
}
/** Commit exception metadata and remove only the acknowledged queue records
 * in ONE IndexedDB transaction. Server text, ticket data and credentials
 * never enter the review store. A full review store leaves scans replayable. */
export async function commitScanReconciliation(scope:string,batch:PendingScan[],synced:number,results:unknown,mayWrite:()=>boolean=()=>true){
 const ids=acknowledgedScanIds(batch,synced,results)
 if(!ids.length)return
 const exceptions=new Map(projectScanReviews(batch,synced,results).map(row=>[row.clientScanId,row]))
 await waitForScope(scope,mayWrite)
 return operate<void>('readwrite',(rows,_keys,done,abort,_rosters,reviews)=>{
  const existing=reviews.index(INDEX_NAME).getAll(scope,MAX_SCAN_REVIEWS+1)
  existing.onsuccess=()=>{
   try{assertActive(scope,mayWrite)}catch{abort('Account changed. Reconciliation stopped.');return}
   const live=new Set<string>()
   for(const row of existing.result as StoredReview[]){
    if(reviewFresh(row))live.add(row.key);else reviews.delete(row.key)
   }
   // Validate each still-present queue record, then update both stores.
   // Concurrent tabs that already acknowledged a scan cannot resurrect it.
   let remaining=ids.length
   for(let i=0;i<ids.length;i++){
    const scan=batch[i],key=scanKey(scope,ids[i]),q=rows.get(key)
    q.onsuccess=()=>{
     try{assertActive(scope,mayWrite)}catch{abort('Account changed. Reconciliation stopped.');return}
     const current=q.result as StoredScan|undefined
     if(current){
      if(current.scope!==scope||current.clientScanId!==scan.clientScanId||current.eventId!==scan.eventId||current.at!==scan.at||current.deviceSessionId!==scan.deviceSessionId){abort('Pending scan changed. Reconciliation must be retried.');return}
      const exception=exceptions.get(scan.clientScanId)
      if(exception&&!live.has(key)){
       if(live.size>=MAX_SCAN_REVIEWS){abort('Review history is full. Review and clear previous outcomes, then retry synchronization.');return}
       reviews.put({...exception,key,scope});live.add(key)
      }
      rows.delete(key)
     }
     if(--remaining===0)done(undefined)
    }
   }
  }
 })
}
export async function loadScanReviews(scope:string,mayWrite:()=>boolean=()=>true):Promise<ScanReview[]>{
 await waitForScope(scope,mayWrite)
 return operate<ScanReview[]>('readwrite',(_rows,_keys,done,abort,_rosters,reviews)=>{
  const q=reviews.index(INDEX_NAME).getAll(scope,MAX_SCAN_REVIEWS+1)
  q.onsuccess=()=>{
   try{
    assertActive(scope,mayWrite)
    if(q.result.length>MAX_SCAN_REVIEWS)throw Error('Review storage exceeds its limit.')
    const result:ScanReview[]=[]
    for(const row of q.result as StoredReview[]){
     if(!reviewFresh(row)){reviews.delete(row.key);continue}
     result.push(reviewProjection(row,scope))
    }
    done(result.sort((a,b)=>b.reconciledAt.localeCompare(a.reconciledAt)||a.clientScanId.localeCompare(b.clientScanId)))
   }catch{abort('Review history is unavailable. Existing pending scans are preserved.')}
  }
 })
}
/** Only explicit reviewed scan IDs for the current event are removed. */
export async function clearScanReviews(scope:string,eventId:string,ids:string[],mayWrite:()=>boolean=()=>true){
 validateRosterIdentity(eventId)
 if(ids.length>MAX_SCAN_REVIEWS||ids.some(id=>!(/^[a-zA-Z0-9_-]{1,128}$/).test(id)))throw Error('Invalid review selection.')
 await waitForScope(scope,mayWrite)
 return operate<void>('readwrite',(_rows,_keys,done,abort,_rosters,reviews)=>{
  try{assertActive(scope,mayWrite)}catch{abort('Account changed. Review cleanup stopped.');return}
  for(const id of new Set(ids)){
   const q=reviews.get(scanKey(scope,id))
   q.onsuccess=()=>{
    try{assertActive(scope,mayWrite)}catch{abort('Account changed. Review cleanup stopped.');return}
    const row=q.result as StoredReview|undefined
    if(row?.scope===scope&&row.eventId===eventId)reviews.delete(row.key)
   }
  }
  done(undefined)
 })
}

/** Remove in-memory scanner data promptly in tabs that were invalidated.
 * The synchronous generation check remains the authoritative storage fence
 * even if a sleeping tab has not yet received its storage event. */
export function subscribeOfflineScanInvalidation(scope:string,onInvalidated:()=>void){
 const account=accountFor(scope)
 const listener=(event:StorageEvent)=>{
  if(event.key!==null&&event.key!==generationKey(account))return
  const generation=activeGenerations.get(account)
  if(generation&&currentGeneration(account)===generation&&!blockedAccounts.has(account))return
  onInvalidated()
 }
 window.addEventListener('storage',listener)
 return ()=>window.removeEventListener('storage',listener)
}
