/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS CI harness. */
/* Isolated Chromium storage rehearsal. No production API calls or real QR data. */
const {chromium}=require(process.env.IEVX_PLAYWRIGHT_MODULE)
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'checkin-storage-qa-')),bundle=path.join(dir,'queue.mjs')
 execFileSync('bun',['build','src/portal/lib/checkin-offline-storage.ts','--target=browser','--format=esm','--outfile='+bundle],{stdio:'inherit'})
 const browser=await chromium.launch({headless:true})
 try{
  const context=await browser.newContext(),page=await context.newPage()
  const origin='http://127.0.0.1:3000',entry=origin+'/isolated-checkin-qa'
  await context.route(entry,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated offline queue QA</title>'}))
  await context.route(entry+'/queue.mjs',route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(bundle,'utf8')}))
  await page.goto(entry)
  const initial=await page.evaluate(async()=>{
   const dbName='ieventplux-checkin-pending-v1',scope=JSON.stringify(['staff-a','org-a'])
   const at=new Date().toISOString(),old=new Date(Date.now()-73*3600000).toISOString()
   // Rehearse a real version-one database, including a stale credential.
   await new Promise((resolve,reject)=>{
    const r=indexedDB.open(dbName,1)
    r.onupgradeneeded=()=>{const store=r.result.createObjectStore('pending',{keyPath:'key'});store.createIndex('scope','scope')}
    r.onerror=()=>reject(r.error)
    r.onsuccess=()=>{const db=r.result,tx=db.transaction('pending','readwrite')
     for(const [clientScanId,payload,stamp] of [['web-legacy','TKT-SYNTHETIC-LEGACY',at],['web-expired','TKT-SYNTHETIC-EXPIRED',old]])tx.objectStore('pending').add({key:scope+':'+clientScanId,scope,eventId:'event-a',clientScanId,payload,at:stamp})
     tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)
    }
   })
   const q=await import('/isolated-checkin-qa/queue.mjs')
   q.allowOfflineScanAccount('staff-a')
   const result=await q.loadPendingScans(scope)
   await q.savePendingScan(scope,{eventId:'event-b',clientScanId:'web-new',payload:'IEVX1.Synthetic.Token',at,deviceSessionId:'original-device'})
   const roster={eventId:'event-a',format:'proof-v1',salt:'0123456789abcdef0123456789abcdef',rosterVersion:'proof-0123456789abcdef0123456789abcdef',savedAt:at,expiresAt:new Date(Date.now()+3600000).toISOString(),count:1,tickets:[{qrDigest:'a'.repeat(64),codeDigest:null,status:'VALID'}]}
   await q.saveOfflineRoster(scope,roster)
   const other=q.offlineScanScope('staff-b','org-a')
   q.allowOfflineScanAccount('staff-b')
   await q.savePendingScan(other,{eventId:'event-a',clientScanId:'web-other',payload:'TKT-SYNTHETIC-OTHER',at})
   const raw=await new Promise((resolve,reject)=>{
    const r=indexedDB.open(dbName,4)
    r.onerror=()=>reject(r.error)
    r.onsuccess=()=>{const db=r.result,tx=db.transaction(['pending','keys','rosters']),rows=tx.objectStore('pending').getAll(),keys=tx.objectStore('keys').getAll(),rosters=tx.objectStore('rosters').getAll()
     tx.oncomplete=()=>{db.close();resolve({records:rows.result.map(v=>({format:v.format,hasPlain:'payload' in v,sealed:v.ciphertext instanceof ArrayBuffer})),keys:keys.result.map(v=>({extractable:v.key.extractable,id:v.id})),rosters:rosters.result.map(v=>({sealed:v.ciphertext instanceof ArrayBuffer,hasPlain:'tickets' in v}))})}
     tx.onabort=()=>reject(tx.error)
    }
   })
   return {result,raw,other:(await q.loadPendingScans(other)).scans.map(s=>s.clientScanId)}
  })
  assert.equal(initial.result.scans[0].clientScanId,'web-legacy');assert.equal(initial.result.expired,1)
  assert.equal(initial.raw.records.length,4);assert(initial.raw.records.every(r=>!r.hasPlain))
  assert.equal(initial.raw.records.filter(r=>r.format==='sealed'&&r.sealed).length,3)
  assert.equal(initial.raw.records.filter(r=>r.format==='expired').length,1)
  assert.equal(initial.raw.keys.length,2);assert(initial.raw.keys.every(k=>!k.extractable))
  assert.deepEqual(initial.raw.rosters,[{sealed:true,hasPlain:false}])
  assert.deepEqual(initial.other,['web-other'])
  await page.reload()
  const recovered=await page.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs'),scope=q.offlineScanScope('staff-a','org-a'),other=q.offlineScanScope('staff-b','org-a')
   q.allowOfflineScanAccount('staff-a');q.allowOfflineScanAccount('staff-b')
   const before=await q.loadPendingScans(scope)
   const roster=await q.loadOfflineRoster(scope,'event-a'),otherRoster=await q.loadOfflineRoster(other,'event-a'),wrongEvent=await q.loadOfflineRoster(scope,'event-b')
   let refused=false
   try{await q.savePendingScan(scope,{eventId:'event-a',clientScanId:'web-denied',payload:'TKT-SYNTHETIC-DENIED',at:new Date().toISOString()},()=>false)}catch{refused=true}
   await q.acknowledgePendingScans(scope,['web-legacy'])
   await q.clearExpiredScans(scope)
   const after=await q.loadPendingScans(scope)
   await q.clearUserPendingScans('staff-a')
   q.allowOfflineScanAccount('staff-a')
   const empty=await q.loadPendingScans(scope)
   return {before,after,empty,other:await q.loadPendingScans(other),refused,roster,otherRoster,wrongEvent,afterPurge:await q.loadOfflineRoster(scope,'event-a')}
  })
  assert.deepEqual(recovered.before.scans.map(s=>s.clientScanId).sort(),['web-legacy','web-new'])
  assert.equal(recovered.roster.count,1);assert.equal(recovered.otherRoster,null);assert.equal(recovered.wrongEvent,null);assert.equal(recovered.afterPurge,null)
  assert.equal(recovered.before.scans.find(s=>s.clientScanId==='web-new').deviceSessionId,'original-device')
  assert.equal(recovered.before.scans.find(s=>s.clientScanId==='web-legacy').deviceSessionId,undefined)
  assert.equal(recovered.before.expired,1);assert.equal(recovered.refused,true)
  assert.deepEqual(recovered.after.scans.map(s=>s.clientScanId),['web-new']);assert.equal(recovered.after.expired,0)
  assert.deepEqual(recovered.empty,{scans:[],expired:0});assert.equal(recovered.other.scans[0].clientScanId,'web-other')
  // Acknowledgement and exception history commit together, surviving reload.
  const history=await page.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs'),scope=q.offlineScanScope('staff-a','org-a'),other=q.offlineScanScope('staff-b','org-a')
   const at=new Date().toISOString()
   const batch=[{eventId:'event-a',clientScanId:'review-a',payload:'PRIVATE-SYNTHETIC-QR-A',at,deviceSessionId:'original-device'},{eventId:'event-a',clientScanId:'review-b',payload:'PRIVATE-SYNTHETIC-QR-B',at,deviceSessionId:'original-device'}]
   for(const row of batch)await q.savePendingScan(scope,row)
   let refused=false
   try{await q.commitScanReconciliation(scope,batch,1,[{clientScanId:'wrong-id',result:'CONFLICT'}])}catch{refused=true}
   const preserved=(await q.loadPendingScans(scope)).scans.length
   let fenced=false
   try{await q.commitScanReconciliation(scope,batch,1,[{clientScanId:'review-a',result:'CONFLICT'}],()=>false)}catch{fenced=true}
   await q.commitScanReconciliation(scope,batch,2,[{clientScanId:'review-a',result:'CONFLICT',detail:'PRIVATE-SYNTHETIC-NAME',ticket:{holderName:'PRIVATE-SYNTHETIC-NAME'}},{clientScanId:'review-b',result:'ADMITTED'}])
   await q.commitScanReconciliation(scope,batch,2,[{clientScanId:'review-a',result:'CONFLICT'},{clientScanId:'review-b',result:'ADMITTED'}])
   const stored=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('ieventplux-checkin-pending-v1',4)
    r.onerror=()=>reject(r.error)
    r.onsuccess=()=>{const db=r.result,tx=db.transaction('reviews'),all=tx.objectStore('reviews').getAll();tx.oncomplete=()=>{db.close();resolve(all.result)};tx.onabort=()=>reject(tx.error)}
   })
   return {refused,fenced,preserved,pending:(await q.loadPendingScans(scope)).scans.length,reviews:await q.loadScanReviews(scope),otherReviews:await q.loadScanReviews(other),stored}
  })
  assert(history.refused&&history.fenced)
  assert.equal(history.preserved,2);assert.equal(history.pending,0)
  assert.equal(history.reviews.length,1);assert.equal(history.reviews[0].result,'CONFLICT')
  assert.equal(history.reviews[0].clientScanId,'review-a');assert.equal(history.otherReviews.length,0)
  assert.equal(history.stored.length,1);assert(!JSON.stringify(history.stored).includes('PRIVATE-SYNTHETIC'))
  assert.deepEqual(Object.keys(history.stored[0]).sort(),['at','clientScanId','eventId','key','reconciledAt','result','scope'].sort())
  await page.reload()
  const cleared=await page.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs'),scope=q.offlineScanScope('staff-a','org-a')
   q.allowOfflineScanAccount('staff-a')
   const recovered=await q.loadScanReviews(scope)
   await q.clearScanReviews(scope,'event-b',['review-a'])
   const afterWrongEvent=await q.loadScanReviews(scope)
   await q.clearScanReviews(scope,'event-a',['review-a'])
   const afterReview=await q.loadScanReviews(scope)
   const scan={eventId:'event-a',clientScanId:'review-c',payload:'TKT-SYNTHETIC',at:new Date().toISOString()}
   await q.savePendingScan(scope,scan)
   await q.commitScanReconciliation(scope,[scan],1,[{clientScanId:'review-c',result:'INVALID'}])
   await q.clearUserPendingScans('staff-a');q.allowOfflineScanAccount('staff-a')
   return {recovered,afterWrongEvent,afterReview,afterSignout:await q.loadScanReviews(scope)}
  })
  assert.equal(cleared.recovered.length,1);assert.equal(cleared.afterWrongEvent.length,1)
  assert.equal(cleared.afterReview.length,0);assert.equal(cleared.afterSignout.length,0)
  console.log('CHECKIN_REVIEW_ATOMIC_RECOVERY_PASS')
  // Both tabs initially have verified account context. Once one signs out,
  // the stale tab must not recover credentials or recreate keys/queue records.
  const stale=await context.newPage()
  await stale.goto(entry)
  await stale.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs')
   q.allowOfflineScanAccount('staff-a')
   window.scannerInvalidated=false
   q.subscribeOfflineScanInvalidation(q.offlineScanScope('staff-a','org-a'),()=>{window.scannerInvalidated=true})
   await q.savePendingScan(q.offlineScanScope('staff-a','org-a'),{eventId:'event-a',clientScanId:'cross-tab-before',payload:'TKT-SYNTHETIC-CROSS-TAB',at:new Date().toISOString()})
  })
  await page.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs')
   await q.clearUserPendingScans('staff-a')
  })
  await stale.waitForFunction(()=>window.scannerInvalidated===true)
  const blocked=await stale.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs'),scope=q.offlineScanScope('staff-a','org-a')
   const attempt=async(fn)=>{try{await fn();return false}catch{return true}}
   return {
    read:await attempt(()=>q.loadPendingScans(scope)),
    write:await attempt(()=>q.savePendingScan(scope,{eventId:'event-a',clientScanId:'stale-after-logout',payload:'TKT-SYNTHETIC-STALE',at:new Date().toISOString()})),
    review:await attempt(()=>q.loadScanReviews(scope)),
    roster:await attempt(()=>q.loadOfflineRoster(scope,'event-a')),
   }
  })
  assert.deepEqual(blocked,{read:true,write:true,review:true,roster:true})
  const fresh=await page.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs'),scope=q.offlineScanScope('staff-a','org-a')
   q.allowOfflineScanAccount('staff-a')
   const before=await q.loadPendingScans(scope)
   await q.savePendingScan(scope,{eventId:'event-a',clientScanId:'fresh-after-login',payload:'TKT-SYNTHETIC-FRESH',at:new Date().toISOString()})
   return {before,after:(await q.loadPendingScans(scope)).scans.map(s=>s.clientScanId)}
  })
  assert.deepEqual(fresh.before,{scans:[],expired:0});assert.deepEqual(fresh.after,['fresh-after-login'])
  assert(await stale.evaluate(async()=>{
   const q=await import('/isolated-checkin-qa/queue.mjs')
   try{await q.loadPendingScans(q.offlineScanScope('staff-a','org-a'));return false}catch{return true}
  }),'New sign-in does not implicitly reactivate stale tab')
  await stale.close()
  console.log('CHECKIN_CROSS_TAB_SIGNOUT_FENCE_PASS')
  await context.close()
  console.log('PROTECTED_CHECKIN_QUEUE_BROWSER_RECOVERY_PASS')
 }finally{await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
