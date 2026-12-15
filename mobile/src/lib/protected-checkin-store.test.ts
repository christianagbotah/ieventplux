import {expect,test} from 'bun:test'
import {createHash} from 'node:crypto'
import {protectedCheckinStore,type ProtectedRecordStore} from './protected-checkin-store'
import type {KVStore} from './kv-store'
const key='ieventplux.checkin.v2.staff-a.queue'
const reportKey='ieventplux.checkin.v2.staff-a.report'
const scan={eventId:'event-a',clientScanId:'scan-a',capturedOfflineAt:new Date(Date.now()-60000).toISOString(),payload:'IEVX1.synthetic.'+'a'.repeat(24)}
function setup(){
 const data=new Map<string,string>(),secrets=new Map<string,string>()
 const index:KVStore={getItem:async k=>data.get(k)??null,setItem:async(k,v)=>{data.set(k,v)},getAllKeys:async()=>[...data.keys()],multiRemove:async keys=>{keys.forEach(k=>data.delete(k))}}
 const vault:ProtectedRecordStore={get:async k=>secrets.get(k)??null,put:async(k,v)=>{secrets.set(k,v)},remove:async k=>{secrets.delete(k)},digest:async v=>createHash('sha256').update(v).digest('hex')}
 return {data,secrets,index,vault,open:()=>protectedCheckinStore(index,vault)}
}
test('legacy owner-scoped credentials migrate without changing scan IDs, and survive reopen',async()=>{
 const f=setup()
 await f.index.setItem(key,JSON.stringify([scan]))
 expect(JSON.parse((await f.open().getItem(key))!)).toEqual([scan])
 expect(f.data.get(key)).not.toContain(scan.payload)
 expect(f.data.get(key)).not.toContain(scan.clientScanId)
 expect(f.secrets.size).toBeGreaterThan(0)
 expect(JSON.parse((await f.open().getItem(key))!)).toEqual([scan])
})
test('protected record chunks round trip unicode without splitting surrogate pairs',async()=>{
 const f=setup(),item={...scan,payload:'🟩'.repeat(1000)}
 await f.open().setItem(key,JSON.stringify([item]))
 expect([...f.secrets.values()].every(x=>Buffer.byteLength(x,'utf8')<=1600)).toBe(true)
 expect(JSON.parse((await f.open().getItem(key))!)).toEqual([item])
})
test('interrupted secret write preserves previous manifest, and recovery removes orphan chunks',async()=>{
 const f=setup(),q=f.open()
 await q.setItem(key,JSON.stringify([scan]))
 const count=f.secrets.size
 const put=f.vault.put
 f.vault.put=async(k,v)=>{await put(k,v);throw Error('device write interrupted')}
 await expect(q.setItem(key,JSON.stringify([scan,{...scan,clientScanId:'scan-b',payload:'another credential'}]))).rejects.toThrow()
 f.vault.put=put
 expect(JSON.parse((await f.open().getItem(key))!)).toEqual([scan])
 expect(f.secrets.size).toBe(count)
 expect(f.data.has(key+'.protected-journal')).toBe(false)
})
test('failed index commit cannot acknowledge a pending credential',async()=>{
 const f=setup(),q=f.open()
 await q.setItem(key,JSON.stringify([scan]))
 const set=f.index.setItem
 f.index.setItem=async(k,v)=>{if(k===key)throw Error('index storage full');await set(k,v)}
 await expect(q.setItem(key,'[]')).rejects.toThrow()
 f.index.setItem=set
 expect(JSON.parse((await f.open().getItem(key))!)).toEqual([scan])
 await q.setItem(key,'[]')
 expect(f.secrets.size).toBe(0)
 expect(await f.open().getItem(key)).toBe('[]')
})
test('cleanup interruption after committed acknowledgement is recovered without resurrecting scans',async()=>{
 const f=setup(),q=f.open()
 await q.setItem(key,JSON.stringify([scan]))
 const remove=f.vault.remove
 f.vault.remove=async()=>{throw Error('cleanup interrupted')}
 await q.setItem(key,'[]')
 expect(f.data.has(key+'.protected-journal')).toBe(true)
 f.vault.remove=remove
 expect(await f.open().getItem(key)).toBe('[]')
 expect(f.secrets.size).toBe(0)
})
test('tampered or cross-account references cannot be interpreted as valid records',async()=>{
 const f=setup(),q=f.open()
 await q.setItem(key,JSON.stringify([scan]))
 const other='ieventplux.checkin.v2.staff-b.queue'
 await f.index.setItem(other,f.data.get(key)!)
 await expect(q.getItem(other)).rejects.toThrow()
 const first=[...f.secrets.keys()][0]!
 f.secrets.set(first,'{}')
 await expect(q.getItem(key)).rejects.toThrow()
})
test('review payloads and holder names stay in protected storage, and explicit removal clears records',async()=>{
 const f=setup(),q=f.open()
 const report={syncedAt:scan.capturedOfflineAt,synced:1,retained:0,droppedAtCap:0,review:[{result:'CONFLICT',holder:'Synthetic person',payload:scan.payload}]}
 await q.setItem(reportKey,JSON.stringify(report))
 expect(f.data.get(reportKey)).not.toContain('Synthetic person')
 expect(f.data.get(reportKey)).not.toContain(scan.payload)
 expect(JSON.parse((await q.getItem(reportKey))!)).toEqual(report)
 await q.multiRemove([reportKey])
 expect(f.secrets.size).toBe(0)
 expect(await q.getItem(reportKey)).toBeNull()
})

import {setOfflineStore,setOfflineTransport,setOfflineCheckinOwner,enqueueOfflineScan,readQueue,syncOfflineQueue,MAX_PENDING_AGE_MS,clearExpiredNativeScans,readSyncReport,REVIEW_RETENTION_MS} from './checkin-offline'
test('actual queue integration persists credentials securely through reconciliation',async()=>{
 const f=setup(),q=f.open()
 setOfflineStore(q);setOfflineCheckinOwner('staff-a')
 setOfflineTransport({roster:async()=>{throw Error('not needed')},sync:async req=>({synced:req.scans.length,results:req.scans.map(s=>({clientScanId:s.clientScanId,result:'CONFLICT',detail:'Synthetic conflict'}))})})
 try{
  await enqueueOfflineScan('staff-a',scan)
  expect(f.data.get(key)).not.toContain(scan.payload)
  expect(await readQueue('staff-a')).toEqual([scan])
  const result=await syncOfflineQueue('staff-a')
  expect(result.synced).toBe(1);expect(result.review.length).toBe(1)
  expect(await readQueue('staff-a')).toEqual([])
  expect(f.data.get(reportKey)).not.toContain('Synthetic conflict')
 }finally{setOfflineStore(null);setOfflineTransport(null);setOfflineCheckinOwner(null)}
})

test('protected expiry removes original secret chunks while preserving reviewed metadata',async()=>{
 const f=setup(),q=f.open(),old={...scan,capturedOfflineAt:new Date(Date.now()-MAX_PENDING_AGE_MS-60000).toISOString()}
 await q.setItem(key,JSON.stringify([old]))
 expect([...f.secrets.values()].join('')).toContain(old.payload)
 setOfflineStore(q);setOfflineCheckinOwner('staff-a')
 try{
  const recovered=await readQueue('staff-a')
  expect(recovered[0]?.expired).toBe(true)
  expect(recovered[0]?.clientScanId).toBe(old.clientScanId)
  expect([...f.secrets.values()].join('')).not.toContain(old.payload)
  expect(JSON.parse((await f.open().getItem(key))!)).toEqual(recovered)
  expect(await clearExpiredNativeScans('staff-a',[old.clientScanId])).toBe(1)
  expect(f.secrets.size).toBe(0)
 }finally{setOfflineStore(null);setOfflineCheckinOwner(null)}
})

test('protected review migration removes legacy personal data and expired secret chunks',async()=>{
 const f=setup(),q=f.open(),now=new Date().toISOString()
 const old=new Date(Date.now()-REVIEW_RETENTION_MS-60000).toISOString()
 await q.setItem(reportKey,JSON.stringify({syncedAt:now,synced:2,retained:0,droppedAtCap:0,review:[
 {clientScanId:'current',eventId:'event-a',result:'CONFLICT',syncedAt:now,payload:'PRIVATE-CODE',holder:'PRIVATE-HOLDER',detail:'PRIVATE-TEXT'},
 {clientScanId:'old',eventId:'event-a',result:'INVALID',syncedAt:old,payload:'PRIVATE-OLD'}
 ]}))
 expect([...f.secrets.values()].join('')).toContain('PRIVATE-HOLDER')
 setOfflineStore(q);setOfflineCheckinOwner('staff-a')
 try{
  expect((await readSyncReport('staff-a'))?.review).toEqual([{clientScanId:'current',eventId:'event-a',result:'CONFLICT',syncedAt:now}])
  expect([...f.secrets.values()].join('')).not.toContain('PRIVATE-')
 }finally{setOfflineStore(null);setOfflineCheckinOwner(null)}
})
