/**
 * Seller ownership, public catalogue visibility and atomic inventory tests.
 * ONLY against disposable seeded GitHub CI PostgreSQL, never live commerce.
 */
import { randomUUID,createHash } from 'node:crypto'
import {prepareSavedProductModel} from '../src/server/marketplace-static-model-policy'
import {unlink} from 'node:fs/promises'
import sharp from 'sharp'
import {mediaFilePath,isPublicUploadName} from '../src/server/media-storage'
import { db } from '../src/lib/db'
import {recordMarketplacePaymentPlan,recordMarketplaceSandboxIntent,revalidateMarketplaceSandboxInitialization} from '../src/server/services/marketplace-payment-plans'
import {prepareSandboxAttempt} from '../src/server/services/platform-sandbox-attempts'
import {prepareMarketplaceCheckout} from '../src/server/services/marketplace-checkout-drafts'
import {reserveMarketplaceRequest,releaseMarketplaceRequest,expireMarketplaceHolds} from '../src/server/services/marketplace-holds'
import { recordPlannedPaymentIntent } from '../src/server/services/platform-payment-intents'

if(process.env.CI!=='true' || process.env.NODE_ENV==='production' ||
   process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes' ||
   !(process.env.DATABASE_URL?.includes('@localhost:5432/ieventplux') ||
     process.env.DATABASE_URL?.includes('@127.0.0.1:5432/ieventplux'))){
  throw new Error('Refusing to run marketplace tests outside isolated seeded CI DB.')
}
const BASE='http://127.0.0.1:3000/api/v1'
type Row=Record<string,any>
function assert(condition:unknown,label:string){
  if(!condition)throw new Error('MARKETPLACE TEST FAILED: '+label)
  console.log('PASS '+label)
}
async function signIn(email:string){
  const login=()=>fetch(BASE+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email,password:'Dev@12345'})})
  let response=await login()
  // Multiple disposable CI smoke suites share the same localhost auth bucket.
  // Honor the real server limit; never reset buckets or retry credential errors.
  if(response.status===429){
    const value=response.headers.get('retry-after')
    const delay=value&&/^\d+$/.test(value)?Number(value):0
    assert(delay>=1&&delay<=60,'valid authentication Retry-After')
    await response.body?.cancel()
    console.log('CI authentication throttled; honoring Retry-After ('+delay+'s)')
    await new Promise(resolve=>setTimeout(resolve,delay*1000+250))
    response=await login()
  }
  assert(response.status===200,'seeded account login '+email+' (HTTP '+response.status+')')
  return (response.headers.getSetCookie?.()[0]??response.headers.get('set-cookie')??'').split(';')[0]
}
async function send(method:string,path:string,cookie?:string,body?:unknown){
  const response=await fetch(BASE+path,{method,headers:{
    ...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})})
  const data=await response.json().catch(()=>({})) as Row
  return {status:response.status,data}
}

let storeId:string|undefined
let notificationLink:string|undefined
let intentSource:string|undefined
let plannedSource:string|undefined
let sandboxSource:string|undefined
const testMedia:string[]=[]
try{
 const owner=await signIn('pastor@lightworld.dev')
 const stranger=await signIn('ama@example.dev')
 const unique=randomUUID().slice(0,10).toLowerCase()
 const slug='ci-marketplace-'+unique
 const draft={name:'CI Ghanaian Arts and Crafts',slug,category:'Handmade apparel',tagline:'Synthetic CI seller'}
 assert((await send('POST','/marketplace/stores',undefined,draft)).status===401,'anonymous cannot create seller storefront')
 const made=await send('POST','/marketplace/stores',owner,draft)
 assert(made.status===201&&typeof made.data.store?.id==='string','seller creates independent draft store')
 storeId=made.data.store.id
 assert((await send('GET','/marketplace/stores/'+slug)).status===404,'public cannot enumerate unpublished stores')
 assert((await send('GET','/marketplace/stores/'+slug,owner)).data.canManage===true,'owner accesses private draft')
 assert((await send('PATCH','/marketplace/stores/'+slug,stranger,{status:'ACTIVE'})).status===403,'another user cannot publish store')
 const activate=await send('PATCH','/marketplace/stores/'+slug,owner,{status:'ACTIVE'})
 assert(activate.status===200,'verified seeded seller publishes store')
 const location={gpsAddress:'GA-123-4567',latitude:5.603717,longitude:-0.186964}
 assert((await send('PATCH','/marketplace/stores/'+slug,stranger,location)).status===403,'non-owner cannot change store location')
 assert((await send('PATCH','/marketplace/stores/'+slug,owner,{latitude:100,longitude:0})).status===400,'invalid coordinates rejected')
 assert((await send('PATCH','/marketplace/stores/'+slug,owner,location)).status===200,'seller saves GPS and coordinates')
 const located=await send('GET','/marketplace/stores/'+slug,owner)
 assert(located.data.store.gpsAddress===location.gpsAddress&&located.data.store.latitude===location.latitude,'owner location persists')
 const nearbyPath='/marketplace/stores/nearby'
 const far=await db.marketplaceStore.create({data:{ownerId:(await db.marketplaceStore.findUniqueOrThrow({where:{id:storeId}})).ownerId,name:'CI farther '+unique,slug:slug+'-far',category:'Handmade apparel',latitude:5.703717,longitude:-0.186964,status:'ACTIVE'}})
 const hidden=await db.marketplaceStore.create({data:{ownerId:far.ownerId,name:'CI hidden '+unique,slug:slug+'-hidden',category:'Handmade apparel',latitude:5.603717,longitude:-0.186964,status:'DRAFT'}})
 try{
  const near=await send('POST',nearbyPath,undefined,{latitude:location.latitude,longitude:location.longitude,q:'Handmade apparel'})
  assert(near.status===200&&near.data.stores.some((x:Row)=>x.slug===slug)&&near.data.stores.some((x:Row)=>x.slug===far.slug)&&near.data.stores.findIndex((x:Row)=>x.slug===slug)<near.data.stores.findIndex((x:Row)=>x.slug===far.slug),'nearby search ranks real coordinates nearest first')
  assert(!near.data.stores.some((x:Row)=>x.slug===hidden.slug)&&near.data.stores.every((x:Row)=>x.latitude===undefined&&x.longitude===undefined),'nearby excludes drafts and exact coordinates')
  assert((await send('POST',nearbyPath,undefined,{latitude:5.6})).status===400,'incomplete search origin rejected')
 }finally{await db.marketplaceStore.deleteMany({where:{id:{in:[far.id,hidden.id]}}})}
 const uploadBrand=async(cookie:string,purpose:string)=>{
  const bytes=await sharp({create:{width:32,height:32,channels:3,background:'#09776d'}}).png().toBuffer()
  const form=new FormData()
  form.append('file',new Blob([Uint8Array.from(bytes)],{type:'image/png'}),'synthetic.png')
  form.append('purpose',purpose)
  const response=await fetch(BASE+'/marketplace/stores/'+slug+'/images',{method:'POST',headers:{Cookie:cookie},body:form})
  const data=await response.json()
  if(response.ok&&typeof data.url==='string'&&data.url.startsWith('/uploads/')){
    const filename=data.url.slice('/uploads/'.length)
    if(isPublicUploadName(filename))testMedia.push(filename)
  }
  return {status:response.status,data}
 }
 assert((await uploadBrand(stranger,'logo')).status===403,'non-owner cannot upload store branding')
 const logo=await uploadBrand(owner,'logo'),cover=await uploadBrand(owner,'cover')
 assert(logo.status===201&&cover.status===201&&logo.data.url!==cover.data.url,'owner uploads distinct logo and banner')
 const branded=await send('GET','/marketplace/stores/'+slug,owner)
 assert(branded.data.store.logoUrl===logo.data.url&&branded.data.store.coverUrl===cover.data.url,'branding persists on catalogue')
 assert((await send('PATCH','/marketplace/stores/'+slug,owner,{gpsAddress:'GA-123-4568'})).status===200,'location-only edit preserves branded store')
 const brandedAgain=await send('GET','/marketplace/stores/'+slug)
 assert(brandedAgain.data.store.logoUrl===logo.data.url&&brandedAgain.data.store.coverUrl===cover.data.url,'public storefront preserves branding after update')
 const settingsPath='/marketplace/stores/'+slug+'/payment-settings'
 const onboardingPath='/marketplace/stores/'+slug+'/settlement-onboarding'
 const pref={mobileMoney:true,card:true,cash:true,destination:'BANK'}
 assert((await send('GET',settingsPath)).status===401,'anonymous cannot read seller payment settings')
 assert((await send('GET',settingsPath,stranger)).status===403,'unrelated buyer cannot read seller payment preferences')
 const initialSettings=await send('GET',settingsPath,owner)
 assert(initialSettings.status===200&&initialSettings.data.checkoutEnabled===false&&initialSettings.data.settlementStatus==='NOT_CONFIGURED'&&initialSettings.data.preferences.mobileMoney===false,'new store has no activated payment or settlement credentials')
 assert((await send('POST',onboardingPath,owner,{})).status===400,'settlement request requires saved online methods and bank preference')
 assert((await send('PATCH',settingsPath,stranger,pref)).status===403,'buyer cannot change merchant payment preferences')
 assert((await send('PATCH',settingsPath,owner,{...pref,verified:true})).status===400,'merchant cannot forge settlement verification')
 assert((await send('PATCH',settingsPath,owner,{...pref,subaccountCode:'ACCT_invalid'})).status===400,'merchant cannot inject recipient account')
 const saved=await send('PATCH',settingsPath,owner,pref)
 assert(saved.status===200&&saved.data.preferences.mobileMoney===true&&saved.data.checkoutEnabled===false,'seller preferences persist without enabling checkout')
 assert((await send('POST',onboardingPath,stranger,{})).status===403,'unrelated user cannot request onboarding')
 const momo={...pref,destination:'MOMO'}
 assert((await send('PATCH',settingsPath,owner,momo)).status===200,'seller can save mobile money destination')
 const momoRequest=await send('POST',onboardingPath,owner,{})
 assert(momoRequest.status===201&&momoRequest.data.settlementStatus==='MOMO_REVIEW_REQUIRED'&&!momoRequest.data.checkoutEnabled,'MoMo preference review is accepted but not activated')
 assert((await send('PATCH',settingsPath,owner,pref)).status===200,'unlinked seller can change to bank for test review')
 const requested=await send('GET',settingsPath,owner)

 assert(requested.status===200&&requested.data.settlementStatus==='REQUESTED'&&requested.data.checkoutEnabled===false,'seller requests sandbox onboarding only')
 assert((await send('POST',onboardingPath,owner,{})).status===409,'duplicate onboarding is rejected')
 const afterRequest=await send('GET',settingsPath,owner)
 assert(afterRequest.data.settlementStatus==='REQUESTED'&&afterRequest.data.settlementAccount?.maskedAccount===null,'onboarding request contains no approved recipient')
 assert((await send('GET','/marketplace/commission-settings',owner)).status===403,'seller cannot access finance commission administration')
 assert((await send('POST','/marketplace/settlement-reviews',owner,{storeSlug:slug,subaccountCode:'ACCT_invalid',ownerReviewed:true})).status===403,'seller cannot call finance settlement verification')
 const safePublic=await send('GET','/marketplace/stores/'+slug)
 assert(safePublic.status===200&&!JSON.stringify(safePublic.data).includes('settlementAccount')&&!JSON.stringify(safePublic.data).includes('preferences'),'public catalogue never exposes private payment onboarding')
 intentSource='ci-intent-'+unique
 const intentInput={purpose:'MARKETPLACE_GOODS' as const,sourceId:intentSource,reference:'CI-PAY-'+unique,currency:'GHS' as const,totalMinor:10000,commissionMinor:1000,beneficiary:{kind:'STORE' as const,id:storeId!},pricingVersion:'ci-rate-v1'}
 const intents=await Promise.all([recordPlannedPaymentIntent(intentInput),recordPlannedPaymentIntent(intentInput)])
 assert(intents[0].id===intents[1].id&&intents[0].status==='PLANNED'&&intents[0].beneficiaryGrossMinor===9000,'concurrent identical purchase snapshots persist once without charging')
 let changedRejected=false
 try{await recordPlannedPaymentIntent({...intentInput,commissionMinor:500})}catch{changedRejected=true}
 assert(changedRejected,'persisted transaction commission cannot change on replay')
 assert(await db.platformPaymentIntent.count({where:{sourceId:intentSource}})===1,'only one durable payment intent exists')

 const product={
   name:'Handwoven Ghanaian Kente Cloth',slug:'handwoven-kente-ci',
   category:'Textiles',description:'Synthetic locally-made ceremonial fabric with documented material, size and origin.',
   productKind:'GOODS',brand:'CI Artisan Workshop',images:[],
   specifications:{Material:'Cotton',Origin:'Ghana'},
   variants:[{title:'Large, gold',sku:'CI-KENTE-'+unique.toUpperCase(),priceMinor:35000,optionValues:{Size:'Large'}}],
 }
 assert((await send('POST','/marketplace/stores/'+slug+'/products',stranger,product)).status===403,
   'unrelated account cannot add product')
 const created=await send('POST','/marketplace/stores/'+slug+'/products',owner,product)
 assert(created.status===201,'seller creates product draft with SKU')
 const productId=created.data.product.id as string
 const cataloguePath='/marketplace/catalogue?q='+encodeURIComponent('handwoven ghanaian')
 const draftSearch=await send('GET',cataloguePath)
 assert(draftSearch.status===200&&!draftSearch.data.items.some((item:Row)=>item.product.id===productId),'public marketplace search never exposes drafts')
 let publicData=await send('GET','/marketplace/stores/'+slug)
 assert(publicData.status===200&&publicData.data.products.length===0,'public cannot see product drafts')
 assert((await send('PATCH','/marketplace/products/'+productId,stranger,{status:'ACTIVE'})).status===403,
   'unrelated account cannot publish product')
 assert((await send('PATCH','/marketplace/products/'+productId,owner,{status:'ACTIVE'})).status===200,
   'seller publishes item independently of any event')
 const publishedSearch=await send('GET',cataloguePath)
 const matching=publishedSearch.data.items?.find((item:Row)=>item.product.id===productId)
 assert(publishedSearch.status===200&&matching?.storeSlug===slug&&matching.product.variants[0].priceMinor===35000,
   'public catalogue finds published products by case-insensitive name and projects the real price')
 const byCategory=await send('GET','/marketplace/catalogue?q=Textiles')
 assert(byCategory.status===200&&byCategory.data.items.some((item:Row)=>item.product.id===productId),'public catalogue search finds published product categories')
 assert(!JSON.stringify(matching).includes('stockOnHand')&&!JSON.stringify(matching).includes('ownerId')&&!JSON.stringify(matching).includes('sku'),
   'product grid data omits private seller and inventory fields')
 assert((await send('GET','/marketplace/catalogue?cursor=not-a-cursor')).status===400,
   'public catalogue rejects malformed pagination cursors')
 const owned=await send('GET','/marketplace/stores/'+slug,owner)
 const variantId=owned.data.products[0].variants[0].id as string
 const key='stock-received-'+unique
 assert((await send('POST','/marketplace/variants/'+variantId+'/stock',stranger,
   {delta:12,reason:'Supplier restock',requestKey:key})).status===403,
   'non-owner cannot adjust inventory')
 const receive=await send('POST','/marketplace/variants/'+variantId+'/stock',owner,
   {delta:12,reason:'Supplier restock',requestKey:key})
 assert(receive.status===201&&receive.data.stock.stockOnHand===12,'seller receives 12 physical units')
 const replay=await send('POST','/marketplace/variants/'+variantId+'/stock',owner,
   {delta:12,reason:'Supplier restock',requestKey:key})
 assert(replay.status===200&&replay.data.stock.applied===false,'duplicate stock request is idempotent')
 assert((await send('POST','/marketplace/variants/'+variantId+'/stock',owner,
   {delta:-13,reason:'Large mistaken write-off',requestKey:'stock-negative-'+unique})).status===409,
   'inventory cannot be reduced below available units')
 const history=await send('GET','/marketplace/variants/'+variantId+'/stock',owner)
 assert(history.status===200&&history.data.movements.length===1,
   'movement ledger has one append-only adjustment')
 assert((await send('GET','/marketplace/variants/'+variantId+'/stock',stranger)).status===403,
   'stock movement ledger is private to seller')
 publicData=await send('GET','/marketplace/stores/'+slug)
 const listed=publicData.data.products[0]
 assert(publicData.status===200&&listed.variants[0].available===12&&
   listed.variants[0].priceMinor===35000&&publicData.data.checkoutEnabled===false,
   'public customer sees accurate price and availability without unverified checkout')
 // Exercise real API against isolated CI rows: details-only edit may not
 // change stock, pricing, SKU, status or owner identity.
 const detailsPath='/marketplace/products/'+productId+'/details'
 const ownerId=(await db.marketplaceStore.findUniqueOrThrow({where:{id:storeId}})).ownerId
 const metadata={name:product.name,category:product.category,description:'Synthetic textile with verified material, size and care information.',brand:product.brand,images:[],specifications:{Material:'Cotton',Origin:'Ghana',Dimensions:'150 × 90 cm'},expectedUserId:ownerId,expectedRevision:owned.data.products[0].detailsRevision}
 assert(typeof metadata.expectedRevision==='string'&&!('detailsRevision' in listed),'metadata edit revision is owner-only')
 assert((await send('PATCH',detailsPath,undefined,metadata)).status===401,'anonymous metadata edit denied')
 const other=(await send('GET','/auth/me',stranger)).data.user.id
 assert((await send('PATCH',detailsPath,stranger,{...metadata,expectedUserId:other})).status===403,'foreign owner metadata edit denied')
 assert((await send('PATCH',detailsPath,owner,{...metadata,expectedUserId:'wrong-account'})).status===409,'stale account denied')
 assert((await send('PATCH',detailsPath,owner,{...metadata,priceMinor:1})).status===400,'metadata endpoint rejects price injection')
 assert((await send('PATCH',detailsPath,owner,metadata)).status===200,'seller edits existing public product')
 assert((await send('PATCH',detailsPath,owner,metadata)).status===409,'stale metadata revision denied')
 const changedDetails=(await send('GET','/marketplace/stores/'+slug)).data.products.find((p:Row)=>p.id===productId)
 assert(changedDetails.description===metadata.description&&changedDetails.specifications.Dimensions==='150 × 90 cm'&&changedDetails.status==='ACTIVE'&&changedDetails.variants[0].id===variantId&&changedDetails.variants[0].priceMinor===35000&&changedDetails.variants[0].available===12,'public product details update without changing price, publication or stock')

 // Model publication is independent of product publication and only exposes
 // the sanitized numeric packet, never the original seller file.
 const modelPath='/marketplace/products/'+productId+'/model'
 const modelProductRevision=(await send('GET','/marketplace/stores/'+slug,owner)).data.products.find((p:Row)=>p.id===productId).detailsRevision as string
 // Default-disabled reconstruction must not reserve or submit any work.
 const reconstructionPath=modelPath+'/reconstruct'
 const approvalsBefore=await db.auditLog.count({where:{entityId:productId,action:{startsWith:'marketplace.product.model.ai.'}}})
 assert((await send('GET',reconstructionPath+'?expectedUserId='+encodeURIComponent(ownerId))).status===401,'anonymous AI reconstruction denied')
 assert((await send('GET',reconstructionPath+'?expectedUserId='+encodeURIComponent(ownerId),stranger)).status===409,'AI reconstruction denies stale account')
 const disabledStatus=await send('GET',reconstructionPath+'?expectedUserId='+encodeURIComponent(ownerId),owner)
 assert(disabledStatus.status===200&&disabledStatus.data.state==='UNAVAILABLE','AI reconstruction defaults to unavailable without approved credentials')
 const deniedReconstruction=await fetch(BASE+reconstructionPath+'?action=start',{method:'POST',headers:{Cookie:owner,'Content-Type':'application/json','x-expected-user-id':ownerId,'x-expected-product-revision':modelProductRevision,'x-expected-model-revision':'none'},body:JSON.stringify({consent:true,images:[]})})
 assert(deniedReconstruction.status===403,'disabled AI reconstruction refuses even an owner request')
 assert(await db.auditLog.count({where:{entityId:productId,action:{startsWith:'marketplace.product.model.ai.'}}})===approvalsBefore,'disabled AI requests create no reservations or receipts')
 const modelJson=new TextEncoder().encode(JSON.stringify({asset:{version:'2.0',generator:'private fixture metadata'},buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0}))
 const jsonLength=Math.ceil(modelJson.length/4)*4
 const glb=new Uint8Array(28+jsonLength+36),glbView=new DataView(glb.buffer)
 glbView.setUint32(0,0x46546c67,true);glbView.setUint32(4,2,true);glbView.setUint32(8,glb.length,true);glbView.setUint32(12,jsonLength,true);glbView.setUint32(16,0x4e4f534a,true)
 glb.fill(32,20,20+jsonLength);glb.set(modelJson,20)
 glbView.setUint32(20+jsonLength,36,true);glbView.setUint32(24+jsonLength,0x004e4942,true)
 glbView.setFloat32(28+jsonLength+12,1,true);glbView.setFloat32(28+jsonLength+28,1,true)
 const modelHeaders=(who:string,revision:string)=>({'x-expected-user-id':who,'x-expected-product-revision':modelProductRevision,'x-expected-model-revision':revision})
 const modelRequest=async(method:string,cookie:string|undefined,headers:Record<string,string>,body?:BodyInit)=>{
  const response=await fetch(BASE+modelPath,{method,headers:{...headers,...(cookie?{Cookie:cookie}:{})},body})
  return {status:response.status,data:await response.json().catch(()=>({})) as Row}
 }
 const saveModel=(cookie:string|undefined,who:string,revision:string,bytes=glb,origin='SELLER_SUPPLIED')=>modelRequest('POST',cookie,{...modelHeaders(who,revision),'x-model-origin':origin,'Content-Type':'model/gltf-binary'},bytes)
 assert((await saveModel(undefined,ownerId,'none')).status===401,'anonymous model write rejected')
 assert((await saveModel(stranger,other,'none')).status===403,'foreign seller model write rejected')
 assert((await saveModel(owner,ownerId,'none',new Uint8Array(36))).status===400,'invalid model cannot be persisted')
 assert((await saveModel(owner,ownerId,'none',glb,'VERIFIED_BY_PLATFORM')).status===400,'unsupported model provenance rejected')
 const savedModel=await saveModel(owner,ownerId,'none')
 assert(savedModel.status===200&&savedModel.data.model.status==='DRAFT'&&savedModel.data.model.origin==='SELLER_SUPPLIED','validated static model saved as private draft')
 const draftRevision=savedModel.data.model.revision as string
 assert((await send('GET',modelPath)).data.model===null&&(await send('GET',modelPath+'?preview=1',stranger)).data.packet===null,'private draft unavailable to buyers')
 assert((await send('GET',modelPath+'?view=public',owner)).data.model===null&&(await send('GET',modelPath+'?view=public&preview=1',owner)).data.packet===null,'owner buyer-facing view never returns private draft metadata or geometry')
 const privateModel=await send('GET',modelPath+'?preview=1',owner)
 assert(privateModel.data.packet.meshes[0][0].indices.length===3&&!JSON.stringify(privateModel.data).includes('private fixture metadata'),'owner preview contains sanitized numeric geometry only')
 const publishModel=(revision:string,published:boolean,reviewedApproximation=false)=>modelRequest('PATCH',owner,{'x-expected-user-id':ownerId,'Content-Type':'application/json'},JSON.stringify({expectedUserId:ownerId,expectedProductRevision:modelProductRevision,expectedModelRevision:revision,published,reviewedApproximation}))
 assert((await modelRequest('PATCH',owner,{'x-expected-user-id':ownerId,'Content-Type':'application/json'},' '.repeat(4097))).status===400,'oversized publication JSON rejected')
 assert((await modelRequest('PATCH',owner,{'x-expected-user-id':ownerId,'Content-Type':'text/plain'},'{}')).status===400,'wrong publication content type rejected')
 const publishedModel=await publishModel(draftRevision,true)
 assert(publishedModel.status===200&&publishedModel.data.model.status==='PUBLISHED','owner explicitly publishes saved model')
 assert((await publishModel(draftRevision,false)).status===409,'stale model publication fence denied')
 assert((await send('GET',modelPath+'?preview=1')).data.packet.meshes[0][0].indices.length===3,'public published model visible')
 assert((await send('GET',modelPath+'?view=public&preview=1',owner)).data.model.revision===publishedModel.data.model.revision,'published model visible in owner buyer-facing view')
 const replacement=await saveModel(owner,ownerId,publishedModel.data.model.revision,glb,'AI_ASSISTED')
 assert(replacement.status===200&&replacement.data.model.status==='DRAFT'&&replacement.data.model.origin==='AI_ASSISTED'&&(await send('GET',modelPath)).data.model===null,'replacement hides previously published model until review')
 assert((await publishModel(replacement.data.model.revision,true)).status===400,'AI-assisted draft cannot be published without exact review')
 const reviewed=await publishModel(replacement.data.model.revision,true,true)
 assert(reviewed.status===200&&reviewed.data.model.origin==='AI_ASSISTED','seller explicitly reviews and publishes AI approximation')
 const publicApproximation=await send('GET',modelPath+'?preview=1')
 assert(publicApproximation.data.model.origin==='AI_ASSISTED'&&publicApproximation.data.packet.meshes.length===1,'public model includes declared approximation provenance')
 assert((await publishModel(replacement.data.model.revision,true,true)).status===409,'stale reviewed revision cannot publish again')
 const cleanupPath=modelPath+'?view=cleanup&expectedUserId='+encodeURIComponent(ownerId)
 assert((await send('GET',cleanupPath)).status===401,'anonymous cleanup metadata denied')
 assert((await send('GET',cleanupPath,stranger)).status===409,'stale cleanup account denied')
 const foreignCleanup=await send('GET',modelPath+'?view=cleanup&expectedUserId='+encodeURIComponent(other),stranger)
 assert(foreignCleanup.status===200&&foreignCleanup.data.model===null,'foreign seller receives no cleanup metadata')
 assert((await send('GET',cleanupPath+'&preview=1',owner)).status===400,'cleanup mode cannot return geometry')
 // Synthetic isolated CI product: retiring a listing must not trap its model slot.
 await db.marketplaceProduct.update({where:{id:productId},data:{status:'ARCHIVED'}})
 let removedModel:{status:number;data:Row}
 try{
  assert((await send('GET',modelPath+'?view=public')).data.model===null,'archived product model hidden from public')
  assert((await send('GET',modelPath+'?preview=1',owner)).data.packet===null,'archived product model geometry unavailable even to owner')
  const cleanup=await send('GET',cleanupPath,owner)
  assert(cleanup.status===200&&cleanup.data.model.revision===reviewed.data.model.revision&&!('packet' in cleanup.data),'owner can find archived model revision without geometry')
  const retiredRevision=(await db.marketplaceProduct.findUniqueOrThrow({where:{id:productId},select:{updatedAt:true}})).updatedAt.toISOString()
  const retiredHeaders={'x-expected-user-id':ownerId,'x-expected-product-revision':retiredRevision,'x-expected-model-revision':reviewed.data.model.revision}
  assert((await modelRequest('POST',owner,{...retiredHeaders,'Content-Type':'model/gltf-binary','x-model-origin':'SELLER_SUPPLIED'},glb)).status===409,'archived product cannot replace model')
  assert((await modelRequest('PATCH',owner,{'x-expected-user-id':ownerId,'Content-Type':'application/json'},JSON.stringify({expectedUserId:ownerId,expectedProductRevision:retiredRevision,expectedModelRevision:reviewed.data.model.revision,published:true,reviewedApproximation:true}))).status===409,'archived product cannot publish model')
  assert((await modelRequest('DELETE',owner,modelHeaders(ownerId,reviewed.data.model.revision))).status===409,'stale product revision cannot remove archived model')
  removedModel=await modelRequest('DELETE',owner,retiredHeaders)
  assert((await send('GET',cleanupPath,owner)).data.model===null,'removed archived model releases its slot')
 }finally{
  await db.marketplaceProduct.update({where:{id:productId},data:{status:'ACTIVE'}})
 }
 assert(removedModel.status===200&&removedModel.data.model===null&&(await send('GET',modelPath,owner)).data.model===null,'owner removes exact saved model')
 const search=await send('GET','/marketplace/stores?q='+encodeURIComponent('CI Ghanaian'))
 assert(search.status===200&&search.data.stores.some((x:Row)=>x.slug===slug),
   'published store appears in public marketplace discovery')
 assert(!JSON.stringify(publicData.data).includes('ownerId')&&
   !JSON.stringify(publicData.data).includes('stockReserved'),
   'public storefront never exposes private owner and inventory reservation fields')
 // The owner's model inventory also includes soft-deleted products that are
 // intentionally absent from normal catalogue reads. Use only a CI fixture.
 if(!storeId)throw Error('Missing isolated CI store fixture.')
 const retired=await db.marketplaceProduct.create({data:{storeId,slug:'retired-model-'+unique,name:'Synthetic retired model',description:'CI-only fixture',category:product.category,status:'ARCHIVED',deletedAt:new Date()}})
 try{
  const bytes=await prepareSavedProductModel(glb),revision=randomUUID()
  await db.marketplaceStaticModel.create({data:{productId:retired.id,revision,bytes:Uint8Array.from(bytes),byteSize:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}})
  const inventoryPath='/marketplace/models?expectedUserId='+encodeURIComponent(ownerId)
  assert((await send('GET',inventoryPath)).status===401,'anonymous saved model inventory denied')
  assert((await send('GET',inventoryPath,stranger)).status===409,'stale account saved model inventory denied')
  const foreign=await send('GET','/marketplace/models?expectedUserId='+encodeURIComponent(other),stranger)
  assert(foreign.status===200&&!foreign.data.models.some((row:Row)=>row.productId===retired.id),'foreign owner cannot enumerate retired saved model')
  const inventory=await send('GET',inventoryPath,owner)
  const record=inventory.data.models.find((row:Row)=>row.productId===retired.id)
  assert(inventory.status===200&&inventory.data.limit===8&&record?.inactive&&record.revision===revision&&record.productRevision===retired.updatedAt.toISOString()&&!('bytes' in record)&&!('sha256' in record),'owner inventory includes retired model metadata without geometry')
  assert(!(await send('GET','/marketplace/stores/'+slug,owner)).data.products.some((row:Row)=>row.id===retired.id),'soft-deleted product remains absent from catalogue')
  const response=await fetch(BASE+'/marketplace/products/'+retired.id+'/model',{method:'DELETE',headers:{Cookie:owner,'x-expected-user-id':ownerId,'x-expected-product-revision':record.productRevision,'x-expected-model-revision':record.revision}})
  assert(response.ok&&!(await send('GET',inventoryPath,owner)).data.models.some((row:Row)=>row.productId===retired.id),'owner removes retired saved model through revision-fenced inventory action')
 }finally{await db.marketplaceProduct.delete({where:{id:retired.id}})}
 const third=await signIn('kojo@example.dev')
 const requestPath='/marketplace/stores/'+slug+'/requests'
 assert((await send('GET',requestPath+'?expectedUserId=stale-account',stranger)).status===409,'stale storefront request history rejected')
 assert((await send('POST',requestPath+'?expectedUserId=stale-account',stranger,{})).status===409,'stale storefront submission rejected before mutation')
 const orderBody={requestKey:'purchase-request-'+unique,expectedTotalMinor:70000,
   items:[{variantId,quantity:2,expectedUnitPriceMinor:35000}]}
 // Public synthetic catalogue listings must remain visible but transactionally read-only.
 const demoStore=await db.marketplaceStore.create({data:{
   id:'qa-ievx-v1-catalog-v2-store-ci-'+unique,slug:'ci-demo-catalogue-'+unique,
   ownerId:(await db.marketplaceStore.findUniqueOrThrow({where:{id:storeId}})).ownerId,
   name:'[DEMO] CI catalogue',category:'Electronics',status:'ACTIVE'
 }})
 try{
   const demoPhotos=Array.from({length:7},(_,i)=>'/images/qa-catalogue-v2/headphones/0'+(i+1)+'.jpg')
   const demoProduct=await db.marketplaceProduct.create({data:{storeId:demoStore.id,slug:'demo-headphones',name:'[DEMO] headphones',
     description:'Synthetic display-only fixture',category:'Electronics',status:'ACTIVE',images:JSON.stringify(demoPhotos),
     specifications:JSON.stringify({Connectivity:'Bluetooth 5.3'})}})
   const demoVariant=await db.marketplaceVariant.create({data:{storeId:demoStore.id,productId:demoProduct.id,sku:'QA-DEMO-'+unique,
     title:'Standard',priceMinor:18500,stockOnHand:18}})
   const demoView=await send('GET','/marketplace/stores/'+demoStore.slug)
   assert(demoView.status===200&&demoView.data.products[0].images.length===7&&demoView.data.products[0].specifications.Connectivity==='Bluetooth 5.3','public QA product exposes all seven images and specifications')
   for(const photo of demoPhotos){
     const result=await fetch('http://127.0.0.1:3000'+photo)
     assert(result.status===200&&result.headers.get('content-type')?.startsWith('image/jpeg')&&((await result.arrayBuffer()).byteLength>1000),'QA gallery JPEG '+photo)
   }
   const demoRequest=await send('POST','/marketplace/stores/'+demoStore.slug+'/requests',stranger,{
     requestKey:'demo-block-'+unique,expectedTotalMinor:18500,items:[{variantId:demoVariant.id,quantity:1,expectedUnitPriceMinor:18500}]})
   assert(demoRequest.status===403,'demo catalogue refuses purchase from real-account fixture')
   assert(await db.marketplacePurchaseRequest.count({where:{storeId:demoStore.id}})===0,'demo request created no records')
 }finally{await db.marketplaceStore.delete({where:{id:demoStore.id}})}
 assert((await send('POST',requestPath,undefined,orderBody)).status===401,'anonymous purchase request denied')
 assert((await send('POST',requestPath,owner,orderBody)).status===403,'seller cannot request own products')
 const submitted=await send('POST',requestPath,stranger,orderBody)
 assert(submitted.status===201&&submitted.data.request.status==='REQUESTED'&&submitted.data.checkoutEnabled===false&&submitted.data.inventoryReserved===false,
   'buyer persists an explicitly non-binding purchase request')
 notificationLink='#/purchase-requests/'+submitted.data.request.id
 const exactPath='/marketplace/requests/'+submitted.data.request.id
 const buyerDetail=await send('GET',exactPath,stranger)
 assert(typeof buyerDetail.data.stockHoldEnabled==='boolean'&&typeof buyerDetail.data.checkoutDraftEnabled==='boolean','detail exposes authoritative pilot capabilities')
 assert((await send('GET',exactPath+'?expectedUserId=stale-account',stranger)).status===409,'stale account cannot open request details')
 assert((await send('PATCH',exactPath+'?expectedUserId=stale-account',owner,{status:'ACKNOWLEDGED'})).status===409,'stale seller decision rejected')
 assert((await send('POST',exactPath+'/hold?expectedUserId=stale-account',owner,{})).status===409,'stale stock hold rejected before pilot action')

 assert(buyerDetail.status===200&&buyerDetail.data.request.id===submitted.data.request.id&&buyerDetail.data.request.totalMinor===70000&&buyerDetail.data.request.items[0].quantity===2&&!buyerDetail.data.seller&&!buyerDetail.data.paymentCollected,'buyer opens exact immutable request details')
 const sellerDetail=await send('GET',exactPath,owner)
 assert(sellerDetail.status===200&&sellerDetail.data.seller,'store owner opens incoming request')
 assert(!('buyerId' in buyerDetail.data.request)&&!('ownerId' in buyerDetail.data.request.store),'request detail excludes account identifiers')
 assert((await send('GET',exactPath,third)).status===404,'unrelated buyer cannot access exact request')
 assert((await send('GET',exactPath)).status===401,'anonymous exact request lookup denied')
 assert((await send('GET','/marketplace/requests/missing-request',stranger)).status===404,'missing request has same unavailable response')
 const duplicate=await send('POST',requestPath,stranger,orderBody)
 assert(duplicate.status===200&&duplicate.data.replayed===true&&duplicate.data.request.id===submitted.data.request.id,'duplicate purchase request is idempotent')
 const initialNotices=await db.notification.findMany({where:{link:notificationLink,type:'MARKETPLACE_REQUEST'}})
 const sellerUser=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'},select:{id:true}})
 const buyerUser=await db.user.findUniqueOrThrow({where:{email:'ama@example.dev'},select:{id:true}})
 assert(initialNotices.length===1&&initialNotices[0].userId===sellerUser.id,'request replay creates exactly one private seller notification')
 const changed={...orderBody,expectedTotalMinor:35000,items:[{variantId,quantity:1,expectedUnitPriceMinor:35000}]}
 assert((await send('POST',requestPath,stranger,changed)).status===409,'request key cannot be reused with different selection')
 const stale={...orderBody,requestKey:'stale-purchase-'+unique,expectedTotalMinor:60000,items:[{variantId,quantity:2,expectedUnitPriceMinor:30000}]}
 assert((await send('POST',requestPath,stranger,stale)).status===409,'stale reviewed price cannot create a request')
 assert((await send('GET',requestPath,owner)).data.requests.length===1,'seller views incoming purchase request')
 assert((await send('GET',requestPath,stranger)).data.requests.length===1,'buyer views their purchase request')
 assert((await send('GET',requestPath,third)).data.requests.length===0,'other buyer cannot see private requests')
 assert((await send('GET',requestPath)).status===401,'anonymous purchase history denied')
 const activity='/marketplace/activity'
 assert((await send('GET',activity+'?expectedUserId=stale-account',stranger)).status===409,'stale cross-store activity account rejected')
 assert((await send('GET',activity)).status===401,'anonymous cross-store activity denied')
 assert((await send('GET',activity+'?role=admin',stranger)).status===400,'unknown marketplace activity role rejected')
 const buyerActivity=await send('GET',activity+'?role=buyer',stranger)
 const sellerActivity=await send('GET',activity+'?role=seller',owner)
 assert(buyerActivity.status===200&&buyerActivity.data.requests.some((r:Row)=>r.id===submitted.data.request.id&&r.store.slug===slug),'buyer cross-store activity includes own request and store')
 assert(sellerActivity.status===200&&sellerActivity.data.requests.some((r:Row)=>r.id===submitted.data.request.id),'seller cross-store activity includes incoming request')
 for(const role of ['buyer','seller']){
  const other=await send('GET',activity+'?role='+role,third)
  assert(other.status===200&&!other.data.requests.some((r:Row)=>r.id===submitted.data.request.id),'unrelated '+role+' activity excludes private request')
 }
 assert(!JSON.stringify(buyerActivity.data).includes('buyerId')&&!JSON.stringify(buyerActivity.data).includes('ownerId'),'cross-store history does not expose participant account IDs')
 const scopedCursor=encodeURIComponent(submitted.data.request.id)
 assert((await send('GET',activity+'?role=buyer&cursor='+scopedCursor,stranger)).status===200,'buyer can page using own request cursor')
 assert((await send('GET',activity+'?role=seller&cursor='+scopedCursor,owner)).status===200,'seller can page using incoming request cursor')
 assert((await send('GET',activity+'?role=buyer&cursor='+scopedCursor,third)).status===400,'foreign cursor cannot cross buyer scope')
 assert((await send('GET',activity+'?role=seller&cursor='+scopedCursor,third)).status===400,'foreign cursor cannot cross seller scope')
 assert((await send('GET',activity+'?role=buyer&cursor=%25',stranger)).status===400,'malformed activity cursor denied')
 assert((await send('GET',activity+'?role=buyer&cursor='+scopedCursor,stranger)).data.requests.every((r:Row)=>r.id!==submitted.data.request.id),'cursor anchor excluded from next page')
 const decisionPath='/marketplace/requests/'+submitted.data.request.id
 assert((await send('PATCH',decisionPath,third,{status:'ACKNOWLEDGED'})).status===404,'third party cannot change purchase request')
 assert((await send('PATCH',decisionPath,stranger,{status:'ACKNOWLEDGED'})).status===403,'buyer cannot acknowledge as seller')
 assert((await send('PATCH',decisionPath,owner,{status:'WITHDRAWN'})).status===403,'seller cannot withdraw for buyer')
 const acknowledged=await send('PATCH',decisionPath,owner,{status:'ACKNOWLEDGED'})
 assert(acknowledged.status===200&&acknowledged.data.request.status==='ACKNOWLEDGED'&&acknowledged.data.inventoryReserved===false&&acknowledged.data.checkoutEnabled===false,'seller acknowledges without confirming order')
 assert((await send('PATCH',decisionPath,owner,{status:'ACKNOWLEDGED'})).status===200,'same decision replay is safe')
 assert((await send('GET',requestPath,stranger)).data.requests[0].status==='ACKNOWLEDGED','buyer sees seller response')
 const responseActivity=await send('GET',activity+'?role=buyer',stranger)
 assert(responseActivity.data.requests.some((r:Row)=>r.id===submitted.data.request.id&&r.status==='ACKNOWLEDGED'),'cross-store history reflects seller response')
 assert((await send('PATCH',decisionPath,stranger,{status:'WITHDRAWN'})).data.request.status==='WITHDRAWN','buyer can withdraw acknowledged request')
 assert((await send('PATCH',decisionPath,owner,{status:'DECLINED'})).status===409,'withdrawn request cannot be changed')
 const notices=await db.notification.findMany({where:{link:notificationLink,type:'MARKETPLACE_REQUEST'}})
 assert(notices.length===3&&notices.filter(n=>n.userId===sellerUser.id).length===2&&notices.filter(n=>n.userId===buyerUser.id).length===1,'request transitions notify only participants without replay duplicates')
 const buyerInbox=await send('GET','/notifications?pageSize=50',stranger)
 const sellerInbox=await send('GET','/notifications?pageSize=50',owner)
 const otherInbox=await send('GET','/notifications?pageSize=50',third)
 const ids=new Set(notices.map(n=>n.id))
 assert(buyerInbox.data.items.filter((n:Row)=>ids.has(n.id)).length===1&&sellerInbox.data.items.filter((n:Row)=>ids.has(n.id)).length===2&&!otherInbox.data.items.some((n:Row)=>ids.has(n.id)),'notification API exposes only the intended recipient alerts')
 const unchanged=await send('GET','/marketplace/stores/'+slug)
 assert(unchanged.data.products[0].variants[0].available===12,'non-binding request does not reserve inventory')
 const holdBody={...orderBody,requestKey:'hold-purchase-'+unique}
 const hReq=await send('POST',requestPath,stranger,holdBody)
 assert(hReq.status===201,'hold test request created')
 const hId=hReq.data.request.id
 assert((await send('PATCH','/marketplace/requests/'+hId,owner,{status:'ACKNOWLEDGED'})).status===200,'hold request acknowledged')
 assert((await send('POST','/marketplace/requests/'+hId+'/hold',owner,{})).status===503,'stock hold creation disabled by default')
 process.env.IEVENTPLUX_MARKETPLACE_STOCK_HOLD_ENABLED='true'
 const denied=await reserveMarketplaceRequest(hId,buyerUser.id).then(()=>false,e=>e.status===404)
 assert(denied,'buyer cannot reserve as seller')
 const held=await reserveMarketplaceRequest(hId,sellerUser.id)
 assert(held.hold.status==='HELD'&&held.checkoutEnabled===false,'seller reserves stock without payment')
 const repeat=await reserveMarketplaceRequest(hId,sellerUser.id)
 assert(repeat.hold.id===held.hold.id,'hold replay is idempotent')
 assert((await db.marketplaceVariant.findUniqueOrThrow({where:{id:variantId}})).stockReserved===2,'exact quantities held once')
 const reviewPath='/marketplace/requests/'+hId+'/checkout-review'
 assert((await send('GET',reviewPath)).status===401,'anonymous review denied')
 assert((await send('GET',reviewPath,third)).status===404,'unrelated account cannot review checkout')
 const buyerReview=await send('GET',reviewPath,stranger)
 assert(buyerReview.status===200&&buyerReview.data.totalMinor===70000&&!buyerReview.data.checkoutEnabled&&!('allocation' in buyerReview.data)&&!('sandboxRecipientVerified' in buyerReview.data),'buyer review hides private seller allocation and verification')
 const sellerReview=await send('GET',reviewPath,owner)
 assert(sellerReview.status===200&&sellerReview.data.holdValid&&!sellerReview.data.checkoutEnabled&&('allocation' in sellerReview.data),'seller sees read-only allocation readiness')

 assert((await send('POST','/marketplace/requests/'+hId+'/checkout-draft',stranger,{expectedTotalMinor:70000})).status===503,'checkout draft disabled by default')
 process.env.IEVENTPLUX_MARKETPLACE_CHECKOUT_DRAFT_ENABLED='true'
 assert(await prepareMarketplaceCheckout(hId,sellerUser.id,{expectedTotalMinor:70000}).then(()=>false,e=>e.status===404),'seller cannot prepare buyer checkout')
 assert(await prepareMarketplaceCheckout(hId,buyerUser.id,{expectedTotalMinor:60000}).then(()=>false,e=>e.status===409),'stale buyer total rejected')
 const prepared=await prepareMarketplaceCheckout(hId,buyerUser.id,{expectedTotalMinor:70000})
 const certificationPath='/marketplace/requests/'+hId+'/sandbox-certification'
 assert((await send('GET',certificationPath)).status===401,'anonymous test checkout status denied')
 const disabledCertification=await send('GET',certificationPath+'?expectedUserId='+buyerUser.id,stranger)
 assert(disabledCertification.status===200&&disabledCertification.data.available===false,'test checkout disabled by default')
 assert((await send('GET',certificationPath+'?expectedUserId=other-account',stranger)).status===409,'stale test checkout account denied')
 assert((await send('POST',certificationPath,stranger,{expectedUserId:buyerUser.id,action:'INITIALIZE',acknowledgeTest:true,expectedTotalMinor:70000})).status===404,'disabled test checkout cannot contact provider')
 assert(prepared.draft.status==='PREPARED'&&!prepared.paymentCollected&&!prepared.checkoutEnabled,'buyer review persists without payment')
 const preparedActivity=await send('GET',activity+'?role=buyer',stranger)
 assert(preparedActivity.data.requests.some((r:Row)=>r.id===hId&&r.stockHold?.checkoutDraft?.status==='PREPARED'),'cross-store activity includes active reservation and checkout draft')
 const checkoutReplay=await prepareMarketplaceCheckout(hId,buyerUser.id,{expectedTotalMinor:70000})
 assert(checkoutReplay.replayed&&checkoutReplay.draft.id===prepared.draft.id,'checkout replay returns original draft')
 await db.marketplaceVariant.update({where:{id:variantId},data:{priceMinor:35001}})
 try{
  assert(await prepareMarketplaceCheckout(hId,buyerUser.id,{expectedTotalMinor:70000}).then(()=>false,e=>e.status===409),'existing draft replay revalidates current catalogue price')
 }finally{await db.marketplaceVariant.update({where:{id:variantId},data:{priceMinor:35000}})}
 await db.marketplaceCheckoutDraft.update({where:{id:prepared.draft.id},data:{status:'RELEASED',closedAt:new Date()}})
 try{
  assert(await prepareMarketplaceCheckout(hId,buyerUser.id,{expectedTotalMinor:70000}).then(()=>false,e=>e.status===409),'closed draft cannot be replayed as active checkout')
 }finally{await db.marketplaceCheckoutDraft.update({where:{id:prepared.draft.id},data:{status:'PREPARED',closedAt:null}})}
 assert(await db.platformPaymentIntent.count({where:{sourceId:prepared.draft.id}})===0,'review never creates a payment intent')
 plannedSource=prepared.draft.id
 assert(await recordMarketplacePaymentPlan(prepared.draft.id,buyerUser.id).then(()=>false,e=>e.status===503),'payment planning independently gated')
 process.env.IEVENTPLUX_MARKETPLACE_PAYMENT_PLAN_ENABLED='true'
 assert(await recordMarketplacePaymentPlan(prepared.draft.id,sellerUser.id).then(()=>false,e=>e.status===404),'seller cannot plan buyer checkout')
 // Isolated fixture approval only; no provider request or real account.
 await db.user.update({where:{id:buyerUser.id},data:{emailVerifiedAt:new Date()}})
 assert(await recordMarketplacePaymentPlan(prepared.draft.id,buyerUser.id).then(()=>false,e=>e.status===409),'unverified recipient mapping rejected')
 const testCode='ACCT_ci'+unique.replace(/-/g,'')
 await db.marketplaceSettlementOnboarding.update({where:{storeId},data:{state:'SANDBOX_VERIFIED',testSubaccountCode:testCode}})
 await db.sandboxSettlementClaim.create({data:{code:testCode,beneficiaryKind:'STORE',beneficiaryId:storeId!}})
 await db.marketplaceCommissionRule.create({data:{key:'store:'+storeId,basisPoints:250,updatedBy:sellerUser.id}})
 assert((await send('PATCH',settingsPath,owner,{...pref,destination:'MOMO'})).status===409,'seller cannot redirect a linked recipient without finance review')
 const plan=await recordMarketplacePaymentPlan(prepared.draft.id,buyerUser.id)
 assert(plan.totalMinor===70000&&plan.platformMinor===1750&&plan.sellerMinor===68250&&!plan.executionEnabled,'server records immutable commission split without collection')
 const planReplay=await recordMarketplacePaymentPlan(prepared.draft.id,buyerUser.id)
 assert(planReplay.replayed&&planReplay.intentId===plan.intentId,'plan is idempotent')
 assert(await prepareSandboxAttempt(plan.intentId,'buyer@example.invalid').then(()=>false,()=>true),'PLAN reference cannot enter sandbox execution')
 assert(await db.platformSandboxAttempt.count({where:{intentId:plan.intentId}})===0,'planning produces no provider attempt')
 assert(await recordMarketplaceSandboxIntent(prepared.draft.id,buyerUser.id).then(()=>false,e=>e.status===503),'test intent independently gated')
 process.env.IEVENTPLUX_MARKETPLACE_SANDBOX_INTENT_ENABLED='true'
 assert(await recordMarketplaceSandboxIntent(prepared.draft.id,buyerUser.id).then(()=>false,e=>e.status===409),'test intent requires independent recipient review')
 await db.marketplaceSettlementOnboarding.update({where:{storeId},data:{recipientFingerprint:'a'.repeat(64),bankName:'Synthetic bank',maskedAccount:'•••• 1234',reviewedBy:buyerUser.id,reviewedAt:new Date()}})
 assert(await recordMarketplaceSandboxIntent(prepared.draft.id,sellerUser.id).then(()=>false,e=>e.status===404),'seller cannot create buyer test intent')
 sandboxSource='sandbox:'+prepared.draft.id
 const testIntent=await recordMarketplaceSandboxIntent(prepared.draft.id,buyerUser.id)
 const sandboxRecord=await db.platformPaymentIntent.findUniqueOrThrow({where:{id:testIntent.intentId}})
 assert(testIntent.intentId!==plan.intentId&&sandboxRecord.sourceId===sandboxSource&&sandboxRecord.reference.startsWith('TEST-MARKET-')&&!testIntent.executionEnabled,'test intent does not convert planning record')
 assert((await recordMarketplaceSandboxIntent(prepared.draft.id,buyerUser.id)).replayed,'test intent replay is idempotent')
 const buyerEmail=(await db.user.findUniqueOrThrow({where:{id:buyerUser.id},select:{email:true}})).email
 if (!buyerEmail) throw new Error('Synthetic buyer fixture has no email')
 await revalidateMarketplaceSandboxInitialization(testIntent.intentId,buyerEmail)
 assert(await revalidateMarketplaceSandboxInitialization(testIntent.intentId,'unrelated@example.invalid').then(()=>false,()=>true),'test initialization requires verified buyer email')
 assert(await db.platformSandboxAttempt.count({where:{intentId:testIntent.intentId}})===0,'test preparation creates no provider attempt')

 await db.marketplaceCommissionRule.update({where:{key:'store:'+storeId},data:{basisPoints:300}})
 assert(await recordMarketplacePaymentPlan(prepared.draft.id,buyerUser.id).then(()=>false,e=>e.status===409),'changed commission cannot overwrite immutable plan')


 assert((await send('PATCH','/marketplace/requests/'+hId,stranger,{status:'WITHDRAWN'})).status===409,'request cannot be withdrawn while stock held')
 assert((await send('GET',requestPath,stranger)).data.requests.some((r:Row)=>r.id===hId&&r.stockHold?.status==='HELD'),'buyer sees own hold')
 const blocked=await send('POST','/marketplace/variants/'+variantId+'/stock',owner,{delta:-11,reason:'Would consume reserved stock',requestKey:'hold-stock-'+unique})
 assert(blocked.status===409,'stock adjustment cannot consume held units')
 const r=await releaseMarketplaceRequest(hId,buyerUser.id)
 assert(r.hold.status==='RELEASED','buyer can release their hold')
 assert(await recordMarketplacePaymentPlan(prepared.draft.id,buyerUser.id).then(()=>false,e=>e.status===409),'released hold cannot be planned')
 assert(await revalidateMarketplaceSandboxInitialization(testIntent.intentId,buyerEmail).then(()=>false,()=>true),'released reservation cannot initialize a sandbox payment')
 delete process.env.IEVENTPLUX_MARKETPLACE_SANDBOX_INTENT_ENABLED
 delete process.env.IEVENTPLUX_MARKETPLACE_PAYMENT_PLAN_ENABLED
 assert((await db.marketplaceCheckoutDraft.findUniqueOrThrow({where:{id:prepared.draft.id}})).status==='RELEASED','release closes checkout draft atomically')
 const holdAlerts=await db.notification.findMany({where:{link:'#/purchase-requests/'+hId,type:'MARKETPLACE_REQUEST'}})
 assert(holdAlerts.some(n=>n.title==='Temporary stock reservation'&&n.userId===buyerUser.id)&&holdAlerts.some(n=>n.title==='Buyer reviewed reserved items'&&n.userId===sellerUser.id)&&holdAlerts.some(n=>n.title==='Stock reservation released'&&n.userId===sellerUser.id),'hold, checkout review and release notify exact request and intended participant')
 await releaseMarketplaceRequest(hId,buyerUser.id)
 assert((await db.marketplaceVariant.findUniqueOrThrow({where:{id:variantId}})).stockReserved===0,'replay release restores stock exactly once')
 const h2=await send('POST',requestPath,stranger,{...orderBody,requestKey:'expiry-purchase-'+unique})
 await send('PATCH','/marketplace/requests/'+h2.data.request.id,owner,{status:'ACKNOWLEDGED'})
 const expiry=await reserveMarketplaceRequest(h2.data.request.id,sellerUser.id)
 const preparedExpiry=await prepareMarketplaceCheckout(h2.data.request.id,buyerUser.id,{expectedTotalMinor:70000})
 // Advance only the injected sweep clock, avoiding competition with the real CI worker.
 const sweep=await expireMarketplaceHolds(new Date(expiry.hold.expiresAt.getTime()+1000))
 assert(sweep.released===1&&sweep.conflicts===0,'expired hold released by sweep')
 assert((await db.marketplaceCheckoutDraft.findUniqueOrThrow({where:{id:preparedExpiry.draft.id}})).status==='EXPIRED','expiry closes checkout draft atomically')
 assert((await db.marketplaceVariant.findUniqueOrThrow({where:{id:variantId}})).stockReserved===0,'expiry restores stock')
 // Competing buyers each review eight of twelve units before either hold is made.
 const competingBody={items:[{variantId,quantity:8,expectedUnitPriceMinor:35000}],expectedTotalMinor:280000}
 const competingA=await send('POST',requestPath,stranger,{...competingBody,requestKey:'race-a-'+unique})
 const competingB=await send('POST',requestPath,third,{...competingBody,requestKey:'race-b-'+unique})
 assert(competingA.status===201&&competingB.status===201,'two independent reviewed requests exist before reservation')
 const requests=[competingA.data.request.id,competingB.data.request.id]
 for(const id of requests)assert((await send('PATCH','/marketplace/requests/'+id,owner,{status:'ACKNOWLEDGED'})).status===200,'competing request acknowledged')
 const races=await Promise.allSettled(requests.map(id=>reserveMarketplaceRequest(id,sellerUser.id)))
 assert(races.filter(x=>x.status==='fulfilled').length===1&&races.filter(x=>x.status==='rejected'&&x.reason?.status===409).length===1,'competing reservations cannot oversell')
 const winner=requests[races.findIndex(x=>x.status==='fulfilled')]
 const loser=requests.find(x=>x!==winner)!
 const inventory=await db.marketplaceVariant.findUniqueOrThrow({where:{id:variantId}})
 assert(inventory.stockReserved===8&&inventory.stockOnHand===12,'exactly eight units held with physical stock unchanged')
 assert(await db.marketplaceStockHold.count({where:{requestId:loser}})===0,'losing transaction leaves no hold')
 const outsider=await db.marketplacePurchaseRequest.findUniqueOrThrow({where:{id:loser},select:{buyerId:true}})
 assert(await releaseMarketplaceRequest(winner,outsider.buyerId).then(()=>false,e=>e.status===404),'other buyer cannot release winning hold')
 await releaseMarketplaceRequest(winner,sellerUser.id)
 assert((await db.marketplaceVariant.findUniqueOrThrow({where:{id:variantId}})).stockReserved===0,'winning hold releases exactly eight units')
 const staleHold=await send('POST',requestPath,stranger,{...orderBody,requestKey:'hold-price-stale-'+unique})
 assert(staleHold.status===201,'reviewed request saved before price change')
 await send('PATCH','/marketplace/requests/'+staleHold.data.request.id,owner,{status:'ACKNOWLEDGED'})
 await db.marketplaceVariant.update({where:{id:variantId},data:{priceMinor:36000}})
 try{const staleReview=await send('GET','/marketplace/requests/'+staleHold.data.request.id+'/checkout-review',stranger);assert(staleReview.status===200&&staleReview.data.catalogueCurrent===false,'readiness review identifies stale catalogue');assert(await reserveMarketplaceRequest(staleHold.data.request.id,sellerUser.id).then(()=>false,e=>e.status===409),'stale price cannot reserve stock');assert(await db.marketplaceStockHold.count({where:{requestId:staleHold.data.request.id}})===0,'stale price creates no hold')}finally{await db.marketplaceVariant.update({where:{id:variantId},data:{priceMinor:35000}})}


 delete process.env.IEVENTPLUX_MARKETPLACE_CHECKOUT_DRAFT_ENABLED
 delete process.env.IEVENTPLUX_MARKETPLACE_STOCK_HOLD_ENABLED
 // The fixture store is disposable and cleaned up in the existing finally block.
 const exemplar=await db.marketplacePurchaseRequest.findUniqueOrThrow({where:{id:submitted.data.request.id}})
 const fixed=new Date(Date.now()+1000),prefix='ci-page-'+unique+'-'
 await db.marketplacePurchaseRequest.createMany({data:Array.from({length:52},(_,i)=>({id:prefix+String(i).padStart(2,'0'),storeId:exemplar.storeId,buyerId:exemplar.buyerId,requestKey:prefix+i,fingerprint:exemplar.fingerprint,currency:exemplar.currency,totalMinor:exemplar.totalMinor,unitCount:exemplar.unitCount,items:exemplar.items as import('@prisma/client').Prisma.InputJsonValue,status:'REQUESTED',createdAt:fixed}))})
 for(const [role,cookie] of [['buyer',stranger],['seller',owner]] as const){
  const first=await send('GET',activity+'?role='+role,cookie)
  assert(first.status===200&&first.data.requests.length===50&&first.data.hasMore===true&&typeof first.data.nextCursor==='string','bounded first page for '+role)
  const second=await send('GET',activity+'?role='+role+'&cursor='+encodeURIComponent(first.data.nextCursor),cookie)
  assert(second.status===200&&second.data.requests.length>0,'older page accessible for '+role)
  const ids=[...first.data.requests,...second.data.requests].map((r:Row)=>r.id)
  assert(new Set(ids).size===ids.length,'no duplicates across pages for '+role)
  assert(ids.filter((id:string)=>id.startsWith(prefix)).length===52,'same-time fixture entries preserved across pages for '+role)
 }
 console.log('MARKETPLACE_FOUNDATION_SMOKE_PASS')
}finally{
 if(notificationLink)await db.notification.deleteMany({where:{link:notificationLink,type:'MARKETPLACE_REQUEST'}})
 if(intentSource)await db.platformPaymentIntent.deleteMany({where:{sourceId:intentSource,purpose:'MARKETPLACE_GOODS'}})
 if(sandboxSource)await db.platformPaymentIntent.deleteMany({where:{sourceId:sandboxSource,purpose:'MARKETPLACE_GOODS'}})
 if(plannedSource)await db.platformPaymentIntent.deleteMany({where:{sourceId:plannedSource,purpose:'MARKETPLACE_GOODS'}})
 if(storeId){
   const requestIds=await db.marketplacePurchaseRequest.findMany({where:{storeId},select:{id:true}})
   await db.notification.deleteMany({where:{type:'MARKETPLACE_REQUEST',link:{in:requestIds.map(r=>'#/purchase-requests/'+r.id)}}})
   await db.sandboxSettlementClaim.deleteMany({where:{beneficiaryKind:'STORE',beneficiaryId:storeId}})
   await db.marketplaceCommissionRule.deleteMany({where:{key:'store:'+storeId}})
   await db.marketplaceCheckoutDraft.deleteMany({where:{hold:{request:{storeId}}}})
   await db.marketplaceStockHoldLine.deleteMany({where:{hold:{request:{storeId}}}})
   await db.marketplaceStockHold.deleteMany({where:{request:{storeId}}})
   await db.marketplacePurchaseRequest.deleteMany({where:{storeId}})
   await db.marketplaceStore.delete({where:{id:storeId}})
   console.log('Synthetic seller and stock ledger deleted from disposable CI DB.')
 }
 for(const filename of testMedia)await unlink(mediaFilePath(filename)).catch(()=>{})
 await db.$disconnect()
}

