/**
 * Offline ticket wallet — AsyncStorage cache of the signed-in user's ticket
 * list and the QR credentials they have opened. Mobile mirror of the web
 * portal's src/portal/lib/ticket-cache.ts (same honesty contract):
 *
 *  - Only what was actually fetched is cached — the app never invents
 *    tickets, and every cached view is labelled with the time it was saved.
 *  - The list cache is written on every successful load; QR details are
 *    written the moment they are fetched (that is what makes a ticket
 *    scannable when venue connectivity dies at the door).
 *  - All reads degrade to "no cache" instead of crashing (AsyncStorage
 *    failures on exotic targets are swallowed, never fatal).
 *  - signOut() clears the wallet — credentials do not outlive the session.
 *
 * Test seam: storage is injectable via setWalletStore() so the pure logic can
 * run under `bun test` without react-native; with no override every call
 * lazily resolves the real AsyncStorage (src/lib/kv-store.ts) — the app's
 * runtime behavior is byte-for-byte what it was before the seam.
 */

import type { TicketDetail, TicketSummary } from '../api/client'
import { loadDefaultKVStore, type KVStore } from './kv-store'

const LEGACY_LIST_KEY = 'ieventplux.mobile.tickets.v1'
const LEGACY_DETAIL_PREFIX = 'ieventplux.mobile.ticket.'
const WALLET_PREFIX = 'ieventplux.mobile.wallet.v2.'
const ownerPrefix = (owner:string) => WALLET_PREFIX+encodeURIComponent(owner)+'.'
const listKey = (owner:string) => ownerPrefix(owner)+'list'
const detailPrefix = (owner:string) => ownerPrefix(owner)+'detail.'
let currentOwner:string|null=null
let epoch=0
export function setTicketWalletOwner(owner:string|null){
 if(currentOwner!==owner){currentOwner=owner;epoch++}
}
export function ticketWalletScope(owner:string){return owner&&owner===currentOwner?epoch:null}
export function isTicketWalletScope(owner:string,scope:number|null){return scope!==null&&owner===currentOwner&&scope===epoch}
let tail:Promise<unknown>=Promise.resolve()
function serialize<T>(task:()=>Promise<T>):Promise<T>{
 const result=tail.then(task,task)
 tail=result.then(()=>undefined,()=>undefined)
 return result
}
const MAX_DETAILS = 30

let storeOverride: KVStore | null = null

/** Swap the backing store. Pass null to restore the React Native default. */
export function setWalletStore(store: KVStore | null): void {
  storeOverride = store
}

async function getStore(): Promise<KVStore> {
  return storeOverride ?? loadDefaultKVStore()
}

export interface CachedTicketList {
  savedAt: string
  rows: TicketSummary[]
}

export interface CachedTicketDetail {
  row: TicketDetail
  savedAt: string
}

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const store = await getStore()
    const raw = await store.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    const store = await getStore()
    await store.setItem(key, JSON.stringify(value))
  } catch {
    // Quota / unavailable storage — the wallet is resilience, never critical.
  }
}

/** Legacy unscoped entries are never imported or displayed. */
export async function cacheTicketList(owner:string,scope:number|null,rows: TicketSummary[]): Promise<void> {
 await serialize(async()=>{if(isTicketWalletScope(owner,scope))await writeJson(listKey(owner),{savedAt:new Date().toISOString(),rows})})
}
export async function readCachedTicketList(owner:string,scope:number|null): Promise<CachedTicketList | null> {
 if(!isTicketWalletScope(owner,scope))return null
 const cached=await readJson<CachedTicketList>(listKey(owner))
 return isTicketWalletScope(owner,scope)&&cached&&Array.isArray(cached.rows)&&Number.isFinite(Date.parse(cached.savedAt))?cached:null
}
export async function cacheTicketDetail(owner:string,scope:number|null,detail: TicketDetail): Promise<void> {
 await serialize(async()=>{
  if(!isTicketWalletScope(owner,scope))return
  const prefix=detailPrefix(owner)
  await writeJson(prefix+encodeURIComponent(detail.id), {row:detail,savedAt:new Date().toISOString()} satisfies CachedTicketDetail)
  try{
   const store=await getStore(),keys=(await store.getAllKeys()).filter(k=>k.startsWith(prefix))
   if(keys.length<=MAX_DETAILS)return
   const entries=await Promise.all(keys.map(async key=>({key,savedAt:(await readJson<CachedTicketDetail>(key))?.savedAt??''})))
   entries.sort((a,b)=>a.savedAt.localeCompare(b.savedAt))
   await store.multiRemove(entries.slice(0,entries.length-MAX_DETAILS).map(e=>e.key))
  }catch{/* storage unavailable */}
 })
}
export async function readCachedTicketDetail(owner:string,scope:number|null,id: string): Promise<CachedTicketDetail | null> {
 if(!isTicketWalletScope(owner,scope))return null
 const cached=await readJson<CachedTicketDetail>(detailPrefix(owner)+encodeURIComponent(id))
 return isTicketWalletScope(owner,scope)&&cached?.row?.id===id&&Number.isFinite(Date.parse(cached.savedAt))?cached:null
}
/** Sign-out invalidates in-flight operations before clearing only this wallet. */
export async function clearTicketWallet(): Promise<void> {
 setTicketWalletOwner(null)
 await serialize(async()=>{
  try{
   const store=await getStore()
   const keys=await store.getAllKeys()
   const stale=keys.filter(k=>k===LEGACY_LIST_KEY||k.startsWith(LEGACY_DETAIL_PREFIX)||k.startsWith(WALLET_PREFIX))
   if(stale.length)await store.multiRemove(stale)
  }catch{/* scoped reads remain disabled even when storage fails */}
 })
}
