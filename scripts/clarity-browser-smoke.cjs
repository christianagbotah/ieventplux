/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS CI harness. */
// Browser-only CI checks. Uses disposable seeded stack, no live credentials.
// Playwright is installed at a pinned version in runner temporary storage.
const {chromium}=require(process.env.IEVX_PLAYWRIGHT_MODULE)
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:3000'
const output=path.resolve('ui-qa')
async function verifyShell(page,width,route){
 const shell=page.locator('#main > div.ievx-page-shell')
 await shell.waitFor({state:'visible'})
 const box=await shell.boundingBox()
 assert(box&&box.width<=1153,'Shared shell exceeds 1152px: '+route+' '+width)
 if(width>=1024)assert(box.x>=39&&Math.abs(width-box.x-box.width-box.x)<=3,'Shared shell not centered: '+route+' '+width+' '+JSON.stringify(box))
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 assert(overflow<=2,'Page overflow: '+route+' '+width+' '+overflow)
 return box
}
async function main(){
 fs.mkdirSync(output,{recursive:true})
 const catalogue=await fetch(base+'/api/v1/events?pageSize=12').then(r=>r.json())
 const event=catalogue.items?.find(row=>row.slug)
 assert(event,'Seeded event required for browser QA')
 const browser=await chromium.launch({headless:true})
 try{
  // Exercise the actual meeting stylesheet independently of media permissions.
  const meetingCss=fs.readFileSync(path.resolve('src/portal/views/meeting-workspace.css'),'utf8')
  const framePage=await browser.newPage()
  await framePage.setContent('<style>'+meetingCss+'</style><div class="ievx-meeting-stage"><div class="ievx-meeting-grid" data-count="2"><div class="ievx-meeting-tile"></div><div class="ievx-meeting-tile"></div></div><div class="ievx-meeting-controls"><button class="lk-button">Camera</button></div></div>')
  for(const [width,height] of [[390,844],[1024,640],[1366,768],[1440,1000]]){
   await framePage.setViewportSize({width,height})
   const actual=await framePage.locator('.ievx-meeting-tile').first().boundingBox()
   const expected=width>=1024?Math.max(160,Math.min(height*.31,280)):Math.max(96,Math.min(height*.24,220))
   assert(actual&&Math.abs(actual.height-expected)<1,'Meeting frame height '+width+': '+JSON.stringify(actual))
   const toolbar=await framePage.locator('.ievx-meeting-controls').boundingBox()
   assert(toolbar&&toolbar.height<80,'Meeting toolbar unexpectedly enlarged')
  }
  await framePage.close()
  for(const [width,height] of [[320,740],[360,800],[390,844],[430,932],[768,1024],[1440,1000]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',deviceScaleFactor:1})
   await page.route('**/api/v1/discovery/products',route=>route.fulfill({json:{items:[{storeSlug:'qa-store',storeName:'QA Store',product:{id:'p1',name:'QA Bag',images:[],variants:[{priceMinor:4500,currency:'GHS',active:true}]}},{storeSlug:'qa-store',storeName:'Longer independent store title',product:{id:'p2',name:'Professional International Conference Equipment and Accessories',images:[],variants:[{priceMinor:7000,currency:'GHS',active:true}]}}]}}))
   await page.route('**/api/v1/service-providers/discover?*',route=>route.fulfill({json:{items:[{id:'s1',displayName:'QA Cleaning',category:'CLEANING',community:'Accra'},{id:'s2',displayName:'Professional Conference Event Equipment and Production Services',category:'EVENT_EQUIPMENT',community:'Kumasi Metropolitan Community'}],categories:[]}}))
   await page.goto(base+'/#/',{waitUntil:'domcontentloaded'})
   await page.locator('h1').first().waitFor({state:'visible',timeout:45000})
   const search=page.locator('#browse input[type=search]')
   await search.waitFor({state:'visible',timeout:45000})
   await page.locator('.ievx-event-card').first().waitFor({state:'visible',timeout:45000})
   await page.screenshot({path:path.join(output,'discover-'+width+'.png'),fullPage:true,animations:'disabled'})
   await verifyShell(page,width,'discover')
   const check=await page.evaluate(()=>{
    const input=document.querySelector('#browse input[type=search]')
    const card=document.querySelector('.ievx-event-card h3')
    const nav=document.querySelector('nav[aria-label="Mobile primary"]')
    const labels=nav&&getComputedStyle(nav).display!=='none'?Array.from(nav.querySelectorAll('button span')).map(el=>({text:el.textContent,overflow:el.scrollWidth-el.clientWidth})):[]
    const overflow=document.documentElement.scrollWidth-innerWidth
    const offenders=overflow>2?Array.from(document.querySelectorAll('body *')).filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.right>innerWidth+2&&getComputedStyle(el).position!=='fixed'}).slice(0,15).map(el=>({tag:el.tagName,classes:typeof el.className==='string'?el.className.slice(0,180):'',right:Math.round(el.getBoundingClientRect().right)})):[]
    return {overflow,offenders,labels,inputFont:parseFloat(getComputedStyle(input).fontSize),inputHeight:input.getBoundingClientRect().height,inputTop:input.getBoundingClientRect().top,titleFont:parseFloat(getComputedStyle(card).fontSize)}
   })
   assert(check.overflow<=2,'Discovery viewport overflow '+width+': '+check.overflow+' '+JSON.stringify(check.offenders))
   assert(check.inputFont>=(width<768?16:14),'Search font too small '+width)
   assert(check.inputHeight>=(width<768?44:36)&&check.inputHeight<=52,'Search control outside compact usable range '+width+': '+check.inputHeight)
   assert(check.inputTop<180,'Search not near the top of viewport '+width+': '+check.inputTop)
   assert(check.labels.every(label=>label.overflow<=1),'Mobile nav label clipped '+width+': '+JSON.stringify(check.labels))
   assert(check.titleFont>=14,'Event card title too small '+width)
   const teaserGeometry=await page.locator('.ievx-event-teaser').evaluateAll(cards=>cards.map(c=>({height:c.getBoundingClientRect().height,footer:c.querySelector('.ievx-event-footer').getBoundingClientRect().bottom-c.getBoundingClientRect().top})))
   if(teaserGeometry.length>1)assert(teaserGeometry.every(c=>Math.abs(c.height-teaserGeometry[0].height)<1&&Math.abs(c.footer-teaserGeometry[0].footer)<1),'Teaser geometry differs: '+JSON.stringify(teaserGeometry))
   await page.getByRole('region',{name:'Recently published products'}).waitFor({state:'visible'})
   await page.getByRole('region',{name:'Find local services'}).waitFor({state:'visible'})
   for(const label of ['Recently published products','Find local services']){
    const rows=await page.getByRole('region',{name:label}).locator('.ievx-catalogue-teaser').evaluateAll(cards=>cards.map(c=>({height:c.getBoundingClientRect().height,footer:c.querySelector('.ievx-teaser-footer').getBoundingClientRect().bottom-c.getBoundingClientRect().top})))
    assert(rows.length===2&&rows.every(c=>Math.abs(c.height-rows[0].height)<1&&Math.abs(c.footer-rows[0].footer)<1),'Catalogue baseline '+label+': '+JSON.stringify(rows))
   }
   console.log('PASS catalogue title and footer geometry '+width)
   await page.goto(base+'/#/event/'+encodeURIComponent(event.slug),{waitUntil:'domcontentloaded'})
   await page.getByRole('heading',{level:1,name:event.title,exact:true}).waitFor({state:'visible',timeout:45000})
   await verifyShell(page,width,'event')
   const detail=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,titleSize:parseFloat(getComputedStyle(document.querySelector('h1')).fontSize)}))
   assert(detail.overflow<=2,'Event detail viewport overflow '+width+': '+detail.overflow)
   assert(detail.titleSize>=(width<640?26:28),'Event heading too small '+width)
   const share=page.getByRole('button',{name:'Share event',exact:true})
   const calendar=page.getByRole('link',{name:'Add to calendar',exact:true})
   assert.equal((await share.innerText()).trim(),'Share Event')
   assert.equal((await calendar.innerText()).trim(),'Add to Calendar')
   for(const action of [share,calendar]){
    const b=await action.boundingBox()
    assert(b&&b.height>=44&&b.width>=44&&b.x>=0&&b.x+b.width<=width+1,'Event action geometry '+width)
   }
   await page.screenshot({path:path.join(output,'event-'+width+'.png'),fullPage:true,animations:'disabled'})
   console.log('PASS clarity viewport '+width,check,detail)
   await page.close()
  }
  // Exercise actual preview rendering with deterministic 3/2/1-item sections.
  const preview=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  const fixture=(id,title,status,categorySlug)=>({...event,id,slug:'qa-preview-'+id,title,status,categorySlug,org:{name:'QA Organizer'},ticketTypes:[{priceMinor:1500,currency:'GHS'}]})
  const category={slug:'qa-preview',name:'QA preview category',icon:'calendar'}
  const upcoming=[fixture('a','Short title','PUBLISHED',category.slug),fixture('b','A longer event title for responsive wrapping','PUBLISHED','other')]
  const liveNow=[fixture('c','Live one','LIVE','other'),fixture('d','Live two with a longer title','LIVE','other'),fixture('e','Live three','LIVE','other')]
  await preview.route('**/api/v1/discovery/home',route=>route.fulfill({json:{featured:[],upcoming,liveNow,categories:[category],cities:[],sponsored:[],stats:{upcomingEvents:2,organizers:1,liveNow:3}}}))
  await preview.goto(base+'/#/',{waitUntil:'domcontentloaded'})
  const rail=preview.getByRole('region',{name:'Live now',exact:true}).locator('.ievx-discovery-preview--rail')
  const landscape=preview.locator('.ievx-discovery-preview--landscape').filter({has:preview.locator('.ievx-event-card', {hasText:'A longer event title for responsive wrapping'})})
  const single=preview.getByRole('region',{name:'QA preview category',exact:true}).locator('.ievx-discovery-preview--landscape')
  await rail.waitFor({state:'visible',timeout:45000})
  await landscape.waitFor({state:'visible'})
  await single.waitFor({state:'visible'})
  for(const width of [320,360,390,430,768,1440]){
   await preview.setViewportSize({width,height:844})
   const geometry=await rail.evaluate(el=>({display:getComputedStyle(el).display,overflow:getComputedStyle(el).overflowX,scroll:el.scrollWidth-el.clientWidth,cards:[...el.children].map(c=>({width:c.getBoundingClientRect().width,y:c.getBoundingClientRect().y,height:c.getBoundingClientRect().height,art:c.querySelector('.ievx-event-art').getBoundingClientRect().height}))}))
   assert.equal(geometry.cards.length,3)
   assert.equal(await landscape.locator('.ievx-event-card').count(),2)
   assert.equal(await single.locator('.ievx-event-card').count(),1)
   if(width<640){
    assert.equal(geometry.display,'flex')
    assert.equal(geometry.overflow,'auto')
    assert(geometry.scroll>0,'Rail must be horizontally scrollable '+width)
    assert(geometry.cards.every(c=>Math.abs(c.width-148)<1&&Math.abs(c.art-86)<1&&Math.abs(c.y-geometry.cards[0].y)<1),'Compact rail geometry '+width+' '+JSON.stringify(geometry))
    const rows=await landscape.evaluate(el=>[...el.children].map(c=>({direction:getComputedStyle(c).flexDirection,width:c.getBoundingClientRect().width,y:c.getBoundingClientRect().y,container:el.clientWidth})))
    assert(rows.every(c=>c.direction==='row'&&Math.abs(c.width-c.container)<2)&&rows[1].y>rows[0].y,'Landscape rows '+width+' '+JSON.stringify(rows))
    await rail.evaluate(el=>{el.scrollLeft=el.scrollWidth})
    assert(await rail.evaluate(el=>el.scrollLeft>0),'Rail scroll interaction '+width)
   }else assert.equal(geometry.display,'grid')
   await verifyShell(preview,width,'preview layout')
   await preview.screenshot({path:path.join(output,'discovery-preview-'+width+'.png'),fullPage:true,animations:'disabled'})
  }
  await preview.close()
  console.log('DISCOVERY_PREVIEW_LAYOUT_BROWSER_PASS')
  // Verify country selection, filtering and reset from the actual discovery page.
  for(const width of [320,390,1440]){
  const geography=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'})
  await geography.route('**/api/v1/discovery/locations',route=>route.fulfill({json:{countries:[{code:'GH',count:4},{code:'JP',count:2}],categories:[]}}))
  // Wait for the client-only location fetch before interacting with the
  // server-rendered trigger. A click before hydration can be lost.
  const countryResponse=geography.waitForResponse(response=>response.url().endsWith('/api/v1/discovery/locations')&&response.ok())
  await geography.goto(base+'/#/',{waitUntil:'domcontentloaded'})
  await countryResponse
  if(width<640){
   await geography.getByRole('button',{name:'Open event filters',exact:true}).click()
   await geography.getByRole('dialog',{name:'Refine events',exact:true}).waitFor({state:'visible'})
  }
  const picker=geography.getByRole('button',{name:width<640?'Country or worldwide':'Discover events by country',exact:true})
  await picker.click()
  const countryInput=geography.getByRole('textbox',{name:'Search countries',exact:true})
  await countryInput.fill('invalid country')
  await geography.getByText('No matching event countries.',{exact:true}).waitFor()
  await countryInput.fill('JP')
  await geography.getByRole('button',{name:'Japan (2)',exact:true}).waitFor()
  assert.equal(await geography.getByRole('button',{name:'Ghana (4)',exact:true}).count(),0)
  await geography.getByRole('button',{name:'Japan (2)',exact:true}).click()
  assert((await picker.innerText()).includes('Japan'),'Country selection at '+width)
  await picker.click()
  await geography.getByRole('button',{name:'Worldwide',exact:true}).click()
  assert((await picker.innerText()).includes('Worldwide'),'Worldwide reset at '+width)
  await geography.screenshot({path:path.join(output,'country-picker-'+width+'.png'),animations:'disabled'})
  await geography.close()
  }
  console.log('DISCOVERY_COUNTRY_SELECTION_PASS')
  // First-time discovery must expose the most useful choices without opening a modal.
  for(const width of [320,390,1440]){
   const entry=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'})
   const ready=entry.waitForResponse(response=>response.url().endsWith('/api/v1/discovery/locations')&&response.ok())
   await entry.goto(base+'/#/',{waitUntil:'domcontentloaded'})
   await ready
   const rail=entry.getByRole('navigation',{name:'Explore events',exact:true})
   const home=rail.getByRole('button',{name:'For you',exact:true})
   const all=rail.getByRole('button',{name:'All events',exact:true})
   const free=rail.getByRole('button',{name:'Free',exact:true})
   await home.waitFor()
   assert.equal(await home.getAttribute('aria-pressed'),'true')
   await rail.getByRole('button',{name:'Join online',exact:true}).waitFor({state:'visible'})
   const first=await rail.getByRole('button').allTextContents()
   assert.deepEqual(first.slice(0,6),['For you','All events','Today','This weekend','Free','Join online'])
   await all.click()
   await entry.getByRole('region',{name:'Search results',exact:true}).waitFor()
   assert.equal(await all.getAttribute('aria-pressed'),'true')
   await free.click()
   await entry.getByRole('button',{name:'Remove filter: Free entry',exact:true}).waitFor()
   assert.equal(await free.getAttribute('aria-pressed'),'true')
   await home.click()
   await entry.getByRole('region',{name:'Discover events worldwide',exact:true}).waitFor()
   assert.equal(await home.getAttribute('aria-pressed'),'true')
   assert.equal(await free.getAttribute('aria-pressed'),'false')
   assert(await entry.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=2),'Discovery rail overflow '+width)
   await entry.screenshot({path:path.join(output,'discovery-first-'+width+'.png'),animations:'disabled'})
   await entry.close()
  }
  console.log('DISCOVERY_FIRST_NAVIGATION_PASS')

  // Exercise actual shopper controls with a deterministic catalogue fixture.
  const shopper=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  // Use actual PNG bytes served by the public media route, not intercepted
  // image requests. This writes only disposable CI media, never live data.
  if(process.env.CI!=='true'||process.env.NODE_ENV==='production')throw Error('Refusing product fixture media outside disposable CI.')
  const sharp=require('sharp'),{randomUUID}=require('node:crypto')
  const mediaDir=process.env.IEVENTPLUX_UPLOADS_DIR?.trim()||path.join(process.cwd(),'storage','uploads')
  assert(path.isAbsolute(mediaDir),'CI media directory must be absolute')
  fs.mkdirSync(mediaDir,{recursive:true})
  const photoUrls=[]
  for(const color of ['#527b71','#9a634b','#456bac','#bc7910','#663f62','#929347','#224256']){
   const filename=randomUUID()+'.png',url='/uploads/'+filename
   const bytes=await sharp({create:{width:200,height:200,channels:3,background:color}}).png().toBuffer()
   fs.writeFileSync(path.join(mediaDir,filename),bytes,{flag:'wx',mode:0o600})
   const served=await fetch(base+url)
   assert(served.ok&&served.headers.get('content-type')==='image/png','Actual public media route must serve fixture '+served.status)
   assert(Buffer.from(await served.arrayBuffer()).equals(bytes),'Public media bytes must match fixture')
   photoUrls.push(url)
  }
  const shopSlug='ci-cart-fixture'
  const variant=(id,available)=>({id,sku:id,title:'Standard',priceMinor:1500,available,currency:'GHS',active:true})
  const product=(id,name,available)=>({id,slug:id,name,description:'Cart test fixture',shortDesc:null,brand:null,category:'Event supplies',productKind:'GOODS',specifications:{},images:[],status:'ACTIVE',variants:[variant(id+'-variant',available)]})
  await shopper.route('**/api/v1/marketplace/stores/'+shopSlug,route=>route.fulfill({json:{store:{id:shopSlug,slug:shopSlug,name:'Cart QA store',tagline:null,description:null,category:'Event supplies',status:'ACTIVE',verificationState:'UNVERIFIED',logoUrl:null,coverUrl:null,website:null,country:'GH',city:'Accra',currency:'GHS'},products:[{...product('badge','QA Badge',2),description:'Full technical description with front and rear views, verified by the synthetic fixture seller.',brand:'QA Brand',specifications:{RAM:'16 GB','Storage type':'SSD',Processor:'Core i5',Dimensions:'32 × 22 cm'},images:photoUrls},product('ribbon','QA Ribbon',0),product('case','QA Case',4)],canManage:false,checkoutEnabled:false}}))
  let quoted
  await shopper.route('**/api/v1/marketplace/stores/'+shopSlug+'/quote',async route=>{
   quoted=route.request().postDataJSON()
   await route.fulfill({json:{storeSlug:shopSlug,currency:'GHS',unitCount:2,totalMinor:3000,quotedAt:new Date().toISOString(),checkoutEnabled:false,inventoryReserved:false,notice:'QA quote only',items:[{variantId:'badge-variant',sku:'badge-variant',variantTitle:'Standard',productName:'QA Badge',quantity:2,unitPriceMinor:1500,lineMinor:3000,available:2,currency:'GHS'}]}})
  })
  await shopper.goto(base+'/#/shop/'+shopSlug,{waitUntil:'domcontentloaded'})
  const add=shopper.getByRole('button',{name:'Add to cart: QA Badge, Standard',exact:true})
  const unavailable=shopper.getByRole('button',{name:'Add to cart: QA Ribbon, Standard',exact:true})
  await add.waitFor({state:'visible'})
  assert(await unavailable.isDisabled(),'Out-of-stock product cannot be added')
  const buyerBanner=shopper.locator('div.relative.overflow-hidden.rounded-xl.bg-gradient-to-br').filter({has:shopper.getByRole('button',{name:'Marketplace',exact:true})})
  for(const [width,expected] of [[390,96],[640,144],[768,216],[1440,216]]){
   await shopper.setViewportSize({width,height:900})
   const b=await buyerBanner.boundingBox()
   assert(b&&Math.abs(b.height-expected)<1,'Buyer storefront banner height '+width+': '+JSON.stringify(b))
   await buyerBanner.scrollIntoViewIfNeeded()
   await shopper.screenshot({path:path.join(output,'buyer-storefront-banner-'+width+'.png'),animations:'disabled'})
  }
  await shopper.setViewportSize({width:390,height:844})
  console.log('BUYER_STOREFRONT_RESPONSIVE_BANNER_PASS')
  await add.click()
  await shopper.getByText('Added to cart',{exact:true}).first().waitFor()
  await shopper.getByRole('button',{name:'My shopping cart (1)',exact:true}).waitFor()
  await add.click()
  await shopper.getByRole('button',{name:'My shopping cart (2)',exact:true}).waitFor()
  assert(await add.isDisabled(),'Stock ceiling enforced')
  await shopper.reload({waitUntil:'domcontentloaded'})
  await shopper.getByRole('button',{name:'My shopping cart (2)',exact:true}).click()
  await shopper.getByRole('heading',{name:'My cart (2)',exact:true}).waitFor()
  await shopper.getByText('QA Badge',{exact:true}).waitFor()
  await shopper.getByRole('button',{name:'Review purchase request',exact:true}).click()
  const cart=shopper.getByRole('region',{name:'Basket price and stock review'})
  await cart.getByText('Standard × 2',{exact:true}).waitFor()
  await cart.getByText('Estimated subtotal',{exact:true}).waitFor()
  const stages=cart.getByRole('list',{name:'Purchase request progress'})
  assert.equal(await stages.locator('[aria-current=step]').innerText(),'1. Cart')
  await cart.getByRole('button',{name:'Review purchase request'}).click()
  await cart.getByText('QA quote only',{exact:false}).waitFor()
  assert.equal(await stages.locator('[aria-current=step]').innerText(),'2. Review')
  await shopper.screenshot({path:path.join(output,'marketplace-purchase-review-390.png'),animations:'disabled'})
  assert.deepEqual(quoted,{items:[{variantId:'badge-variant',quantity:2}]})
  await cart.getByRole('button',{name:'Sign in to submit request'}).waitFor()
  await cart.getByRole('button',{name:'Remove',exact:true}).click()
  await cart.getByText('Your cart is empty',{exact:true}).waitFor()
  await cart.getByText('Add products to start a purchase request.',{exact:true}).waitFor()
  assert(await cart.getByRole('button',{name:'Review purchase request'}).count()===0,'Empty cart hides purchase request review controls')
  assert(await cart.getByText('QA quote only',{exact:false}).count()===0,'Removal invalidates reviewed quote')
  await shopper.getByRole('button',{name:'Continue shopping',exact:true}).click()
  await shopper.getByRole('button',{name:'My shopping cart (0)',exact:true}).waitFor()
  // Test model availability separately from the seller's product photos.
  // The geometry is synthetic and never a real product claim.
  let previewRequests=0
  const modelMeta={revision:'qa-model-v1',status:'PUBLISHED',byteSize:256,updatedAt:'2026-12-14T00:00:00.000Z'}
  const modelPacket={meshes:[[{positions:[0,0,1,-1,-1,-1,1,-1,-1,0,1,-1],indices:[0,1,2,0,2,3,0,3,1,1,3,2],baseColor:[.04,.8,.25,1],doubleSided:true}]],nodes:[{mesh:0,children:[],translation:[0,0,0],rotation:[0,0,0,1]}],roots:[0]}
  await shopper.route(/\/api\/v1\/marketplace\/products\/[^/]+\/model(?:\?.*)?$/,route=>{
   const url=new URL(route.request().url()),preview=url.searchParams.get('preview')==='1'
   assert.equal(url.searchParams.get('view'),'public','Buyer model requests must use published-only projection')
   if(!url.pathname.endsWith('/badge/model'))return route.fulfill({json:{model:null,packet:null}})
   if(preview)previewRequests++
   return route.fulfill({json:preview?{model:modelMeta,packet:modelPacket}:{model:modelMeta}})
  })
  // Real product detail controls and cross-seller persistence; fixture data only.
  const secondSeller='ci-other-seller'
  await shopper.route('**/api/v1/marketplace/stores/'+secondSeller,route=>route.fulfill({json:{store:{id:secondSeller,slug:secondSeller,name:'Other QA seller',tagline:null,description:null,category:'Event supplies',status:'ACTIVE',verificationState:'UNVERIFIED',logoUrl:null,coverUrl:null,country:'GH',city:'Accra',currency:'GHS'},products:[product('other','QA Other product',3)],canManage:false,checkoutEnabled:false}}))

  await shopper.goto(base+'/#/shop/'+shopSlug+'?product=badge',{waitUntil:'domcontentloaded'})
  await shopper.getByRole('heading',{name:'Product description',exact:true}).waitFor()
  await shopper.getByRole('heading',{name:'Product specifications',exact:true}).waitFor()
  await shopper.getByText('16 GB',{exact:true}).waitFor()
  await shopper.getByText('SSD',{exact:true}).waitFor()
  await shopper.getByText('32 × 22 cm',{exact:true}).waitFor()
  await shopper.getByRole('button',{name:'My shopping cart (0)',exact:true}).waitFor()
  const strip=shopper.getByRole('group',{name:'Product thumbnails',exact:true})
  await strip.getByRole('button',{name:'Show photo 5 of 7',exact:true}).waitFor()
  const thumbButtons=strip.getByRole('button',{name:/^Show photo /})
  assert.equal(await thumbButtons.count(),5)
  assert(await strip.getByRole('button',{name:'Previous thumbnails',exact:true}).isDisabled())
  assert.equal(await strip.getByRole('button',{name:'Show photo 6 of 7',exact:true}).count(),0)
  await strip.getByRole('button',{name:'Next thumbnails',exact:true}).click()
  await strip.getByRole('button',{name:'Show photo 6 of 7',exact:true}).waitFor()
  await shopper.getByRole('img',{name:'QA Badge photo 1',exact:true}).waitFor()
  await strip.getByRole('button',{name:'Next thumbnails',exact:true}).click()
  await strip.getByRole('button',{name:'Show photo 7 of 7',exact:true}).waitFor()
  assert(await strip.getByRole('button',{name:'Next thumbnails',exact:true}).isDisabled())
  assert.equal(await thumbButtons.count(),5)
  await strip.getByRole('button',{name:'Previous thumbnails',exact:true}).click()
  await strip.getByRole('button',{name:'Show photo 2 of 7',exact:true}).click()
  await shopper.getByRole('img',{name:'QA Badge photo 2',exact:true}).waitFor()
  await shopper.getByRole('img',{name:'QA Badge photo 2',exact:true}).evaluate(async (image,expected)=>{await image.decode();if(image.naturalWidth!==200||!image.currentSrc.endsWith(expected))throw Error('Selected rear photo must decode successfully')},photoUrls[1])
  await shopper.getByRole('button',{name:'Enlarge QA Badge photo',exact:true}).click()
  const gallery=shopper.getByRole('dialog',{name:'QA Badge · Gallery'})
  await gallery.getByRole('img',{name:'QA Badge enlarged photo 2',exact:true}).evaluate(async image=>{await image.decode();if(image.naturalWidth!==200)throw Error('Enlarged product photo must decode')})
  await gallery.getByRole('button',{name:'Zoom in',exact:true}).click()
  await gallery.getByRole('button',{name:'Reset image zoom',exact:true}).getByText('150%',{exact:true}).waitFor()
  await shopper.screenshot({path:path.join(output,'product-gallery-zoom-390.png'),animations:'disabled'})
  await shopper.keyboard.press('Escape')
  await gallery.waitFor({state:'hidden'})
  const modelPanel=shopper.getByRole('region',{name:'Product 3D model',exact:true})
  await modelPanel.getByRole('button',{name:'View 3D model',exact:true}).waitFor()
  assert.equal(previewRequests,0,'Geometry is not requested before an explicit preview')
  // Use a dedicated software-WebGL context on the disposable Linux runner.
  // Keep the existing shopper cart session untouched.
  const softwareBrowser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  try{
   const page=await softwareBrowser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',deviceScaleFactor:1})
   await page.route('**/api/v1/marketplace/stores/'+shopSlug,route=>route.fulfill({json:{store:{id:shopSlug,slug:shopSlug,name:'Cart QA store',tagline:null,description:null,category:'Event supplies',status:'ACTIVE',verificationState:'UNVERIFIED',logoUrl:null,coverUrl:null,website:null,country:'GH',city:'Accra',currency:'GHS'},products:[{...product('badge','QA Badge',2),images:photoUrls},product('case','QA Case',4)],canManage:false,checkoutEnabled:false}}))
   let reads=0,textureMode=false
   const texturePacket={...modelPacket,meshes:[[{...modelPacket.meshes[0][0],baseColor:[1,1,1,1],texture:0,uv:[0,0,1,0,1,1,0,1]}]],textures:[{width:2,height:2,rgb:[255,0,0,0,0,255,255,0,0,0,0,255]}]}
   await page.route(/\/api\/v1\/marketplace\/products\/[^/]+\/model(?:\?.*)?$/,route=>{
    const url=new URL(route.request().url()),preview=url.searchParams.get('preview')==='1'
    assert.equal(url.searchParams.get('view'),'public','Buyer model requests must use published-only projection')
   if(!url.pathname.endsWith('/badge/model'))return route.fulfill({json:{model:null,packet:null}})
    if(preview)reads++
    const model=textureMode?{...modelMeta,revision:'qa-texture-v1'}:modelMeta
    return route.fulfill({json:preview?{model,packet:textureMode?texturePacket:modelPacket}:{model}})
   })
   await page.goto(base+'/#/shop/'+shopSlug+'?product=badge',{waitUntil:'domcontentloaded'})
   const panel=page.getByRole('region',{name:'Product 3D model',exact:true})
   const open=panel.getByRole('button',{name:'View 3D model',exact:true})
   await open.waitFor()
   assert.equal(reads,0,'Model payload must remain lazy')
   await open.click()
   const viewer=panel.getByRole('region',{name:'QA Badge 3D preview',exact:true})
   const canvas=viewer.getByRole('img',{name:'QA Badge rotatable 3D geometry',exact:true})
   await viewer.getByRole('button',{name:'Rotate right',exact:true}).waitFor()
   await canvas.waitFor({state:'visible'})
   assert.equal(reads,1,'One preview request')
   const screenshot=async(label)=>{
    const png=await canvas.screenshot({path:path.join(output,label+'.png'),animations:'disabled'})
    const {data,info}=await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true})
    let green=0
    for(let i=0;i<data.length;i+=info.channels){if(data[i+1]>data[i]+20&&data[i+1]>data[i+2]+20)green++}
    assert(green>100,'3D screenshot must contain shaded model pixels, not an empty canvas: '+label)
    return png
   }
   const initial=await screenshot('product-3d-web-initial-390')
   await viewer.getByRole('button',{name:'Rotate right',exact:true}).click()
   await viewer.getByRole('button',{name:'Zoom in',exact:true}).click()
   const orbit=await screenshot('product-3d-web-orbit-390')
   assert(!initial.equals(orbit),'Orbit and zoom must visibly change the rendered geometry')
   await viewer.getByRole('button',{name:'Reset view',exact:true}).click()
   await screenshot('product-3d-web-reset-390')
   await page.setViewportSize({width:1440,height:900})
   await screenshot('product-3d-web-desktop-1440')
   await viewer.getByRole('button',{name:'Back to photos',exact:true}).click()
   await canvas.waitFor({state:'detached'})
   await open.waitFor()
   assert.equal(await open.count(),1,'Returning to photos exposes exactly one model entry')
   await page.getByRole('button',{name:'Enlarge QA Badge photo',exact:true}).waitFor()
   await open.click()
   await canvas.waitFor({state:'visible'})
   assert.equal(reads,2,'Reopening requests current publication state')
   await viewer.getByRole('button',{name:'Back to photos',exact:true}).click()
   textureMode=true
   await open.click()
   await viewer.getByRole('button',{name:'Rotate right',exact:true}).waitFor()
   await canvas.waitFor({state:'visible'})
   const texturePng=await canvas.screenshot({path:path.join(output,'product-3d-web-texture-1440.png'),animations:'disabled'})
   const {data:texels,info:texelInfo}=await sharp(texturePng).removeAlpha().raw().toBuffer({resolveWithObject:true})
   let red=0,blue=0
   for(let i=0;i<texels.length;i+=texelInfo.channels){
    if(texels[i]>texels[i+1]+25&&texels[i]>texels[i+2]+25)red++
    if(texels[i+2]>texels[i]+25&&texels[i+2]>texels[i+1]+25)blue++
   }
   assert(red>100&&blue>100,'Actual rendered surface map must show both texture colours')
   assert.equal(reads,3,'Texture model is fetched after explicit preview')
   await page.goto(base+'/#/shop/'+shopSlug+'?product=case',{waitUntil:'domcontentloaded'})
   await page.getByRole('heading',{name:'QA Case',exact:true}).waitFor()
   await panel.waitFor({state:'hidden'})
   assert.equal(reads,3,'Product without model must not request preview geometry')
   console.log('MARKETPLACE_WEB_MODEL_RENDER_AND_ORBIT_PASS')
   // Synthetic authenticated seller projection; no real model mutations.
   const seller=await softwareBrowser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',deviceScaleFactor:1})
   const ownerId='qa-render-review-owner',ownerRevision='2026-12-14T00:00:00.000Z'
   await seller.route('**/api/v1/auth/me',route=>route.fulfill({json:{user:{id:ownerId,email:'qa-seller@example.invalid',emailVerifiedAt:ownerRevision,displayName:'QA seller',role:'USER',avatarUrl:null,phone:null,country:'GH',city:'Accra',timezone:'Africa/Accra',notifPrefs:{},status:'ACTIVE',elevated:false},memberships:[]}}))
   await seller.route('**/api/v1/marketplace/stores/'+shopSlug,route=>route.fulfill({json:{store:{id:shopSlug,slug:shopSlug,name:'QA seller store',tagline:null,description:null,category:'Event supplies',status:'ACTIVE',verificationState:'UNVERIFIED',logoUrl:null,coverUrl:null,website:null,country:'GH',city:'Accra',currency:'GHS'},products:[{...product('badge','QA Badge',2),detailsRevision:ownerRevision,images:photoUrls}],canManage:true,checkoutEnabled:false}}))
   let invalidPacket=true,mutations=0
   const aiModel={...modelMeta,status:'DRAFT',origin:'AI_ASSISTED'}
   await seller.route(/\/api\/v1\/marketplace\/products\/[^/]+\/model(?:\?.*)?$/,route=>{
    if(route.request().method()!=='GET'){mutations++;return route.fulfill({status:409,json:{error:{message:'Synthetic UI only'}}})}
    const preview=new URL(route.request().url()).searchParams.get('preview')==='1'
    return route.fulfill({json:preview?{model:aiModel,packet:invalidPacket?{meshes:[]}:modelPacket}:{model:aiModel}})
   })
   await seller.goto(base+'/#/shop/'+shopSlug,{waitUntil:'domcontentloaded'})
   await seller.getByRole('button',{name:'Manage 3D model',exact:true}).click()
   const ownerPanel=seller.getByRole('region',{name:'Manage saved 3D model',exact:true})
   const publish=ownerPanel.getByRole('button',{name:'Publish 3D model',exact:true})
   const review=ownerPanel.getByRole('checkbox',{name:'I reviewed this exact approximation and have permission to publish it.'})
   await publish.waitFor()
   assert(await publish.isDisabled(),'AI draft cannot publish before rendered review')
   await ownerPanel.getByRole('button',{name:'View 3D model',exact:true}).click()
   await ownerPanel.getByText('3D preview unavailable on this device or for this model.',{exact:false}).waitFor()
   assert.equal(await review.count(),0,'Failed geometry cannot be reviewed')
   assert(await publish.isDisabled(),'Failed renderer cannot unlock publication')
   await ownerPanel.getByRole('button',{name:'Back to photos',exact:true}).click()
   invalidPacket=false
   await ownerPanel.getByRole('button',{name:'View 3D model',exact:true}).click()
   await review.waitFor()
   assert(await publish.isDisabled(),'Rendered preview alone does not constitute seller review')
   await review.check()
   assert(await publish.isEnabled(),'Explicit review of rendered exact revision unlocks publication')
   await ownerPanel.locator('canvas').evaluate(canvas=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})))
   await ownerPanel.getByText('3D preview unavailable on this device or for this model.',{exact:false}).waitFor()
   assert(await publish.isDisabled(),'Context loss revokes review eligibility')
   assert.equal(await review.count(),0,'Review control removed on renderer failure')
   assert.equal(mutations,0,'Review fixture never publishes or changes a model')
   await seller.close()
   console.log('MARKETPLACE_AI_RENDER_REVIEW_GATE_PASS')

  }finally{await softwareBrowser.close()}
  await shopper.getByRole('button',{name:'Add to cart: QA Badge, Standard',exact:true}).click()
  await shopper.getByRole('button',{name:'My shopping cart (1)',exact:true}).waitFor()
  await shopper.goto(base+'/#/shop/'+shopSlug+'?product=case',{waitUntil:'domcontentloaded'})
  await shopper.getByRole('button',{name:'Add to cart: QA Case, Standard',exact:true}).waitFor()
  await shopper.getByRole('button',{name:'My shopping cart (1)',exact:true}).waitFor()
  await shopper.getByRole('button',{name:'Add to cart: QA Case, Standard',exact:true}).click()
  await shopper.getByRole('button',{name:'My shopping cart (2)',exact:true}).waitFor()
  await shopper.goto(base+'/#/shop/'+secondSeller+'?product=other',{waitUntil:'domcontentloaded'})
  await shopper.getByRole('button',{name:'Open shopping cart (2)',exact:true}).click()
  await shopper.getByRole('heading',{name:'Other seller baskets',exact:true}).waitFor()
  await shopper.getByRole('button',{name:'Continue shopping',exact:true}).click()
  await shopper.getByRole('button',{name:'Add to cart: QA Other product, Standard',exact:true}).click()
  await shopper.getByRole('button',{name:'My shopping cart (3)',exact:true}).waitFor()
  await shopper.reload({waitUntil:'domcontentloaded'})
  await shopper.getByRole('button',{name:'Open shopping cart (3)',exact:true}).click()
  await shopper.getByRole('button',{name:shopSlug+' · 2 items · View basket ›',exact:true}).click()
  await shopper.getByRole('heading',{name:'Other seller baskets',exact:true}).waitFor()
  await shopper.getByText('QA Badge',{exact:true}).last().waitFor()
  await shopper.getByText('QA Case',{exact:true}).last().waitFor()
  await shopper.screenshot({path:path.join(output,'cross-seller-cart-390.png'),animations:'disabled'})
  await shopper.close()
  console.log('MARKETPLACE_PRODUCT_DETAIL_AND_CROSS_SELLER_CART_PASS')
  console.log('MARKETPLACE_CART_BROWSER_PASS')
  // Real seeded owner session and draft storefront; simulate the exact 403
  // at the network boundary to reproduce the user-reported scroll failure.
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',deviceScaleFactor:1})
  const login=await page.request.post(base+'/api/v1/auth/login',{data:{email:'pastor@lightworld.dev',password:'Dev@12345'}})
  assert(login.ok(),'Seeded seller sign-in')
  const slug='ci-visual-shop-'+Date.now()
  const created=await page.request.post(base+'/api/v1/marketplace/stores',{data:{name:'Visual QA shop',slug,category:'Arts and crafts'}})
  assert(created.ok(),'Seeded visual store created')
  await page.goto(base+'/#/shop/'+slug,{waitUntil:'domcontentloaded'})
  const settings=page.getByRole('region',{name:'Payment and settlement settings'})
  const save=settings.getByRole('button',{name:'Save payment preferences'})
  await save.waitFor({state:'visible',timeout:45000})
  for(const width of [320,390,768,1280,1440]){
    await page.setViewportSize({width,height:width===1440?900:740})
    const radios=settings.getByRole('radio')
    const first=await radios.nth(0).boundingBox(), second=await radios.nth(1).boundingBox()
    assert(first&&second&&Math.abs(first.y-second.y)<25&&second.x>first.x,'Settlement destination choices must share a row at '+width)
    await verifyShell(page,width,'shop detail')
    const sellerBanner=page.locator('div.relative.overflow-hidden.rounded-xl.bg-gradient-to-br').filter({has:page.getByRole('button',{name:'Marketplace',exact:true})})
    const banner=await sellerBanner.boundingBox(),expected=width>=768?312:width>=640?208:112
    assert(banner&&Math.abs(banner.height-expected)<1,'Seller storefront banner height '+width+': '+JSON.stringify(banner))
    await sellerBanner.scrollIntoViewIfNeeded()
    await page.screenshot({path:path.join(output,'seller-storefront-banner-'+width+'.png'),animations:'disabled'})
    const optionBoxes=await settings.locator('.ievx-payment-option').evaluateAll(nodes=>nodes.map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})))
    assert(optionBoxes.every(box=>box.width<=250&&box.height>=(width<768?44:36)&&box.height<=52),'Payment options must be compact, not full-row: '+width+' '+JSON.stringify(optionBoxes))
    if(width>=1280){const a=await settings.locator('[data-payment-methods]').boundingBox(),b=await settings.locator('[data-settlement-destination]').boundingBox();assert(a&&b&&Math.abs(a.y-b.y)<5&&a.x<b.x&&a.width>b.width,'Desktop payment/settlement should share a 3:2 row')}
    await settings.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'shop-payment-layout-'+width+'.png'),animations:'disabled'})
  }
  for(const width of [390,1440]){
   await page.setViewportSize({width,height:width===1440?900:740})
   await page.route('**/api/v1/marketplace/stores/'+slug+'/payment-settings',async route=>{
    if(route.request().method()==='PATCH')await route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:{code:'FORBIDDEN',message:'Verify your email before changing payment preferences.'}})})
    else await route.continue()
   })
   await save.scrollIntoViewIfNeeded()
   await save.click()
   const feedback=settings.locator('[data-submission-feedback][role=alert]')
   await feedback.waitFor({state:'visible'})
   await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-submission-feedback'))
   const bounds=await feedback.boundingBox()
   assert(bounds&&bounds.y>=0&&bounds.y+bounds.height<= (width===1440?900:740),'Submission error must be inside viewport '+width)
   assert((await feedback.innerText()).includes('Verify your email'),'Exact verification error visible')
   await page.screenshot({path:path.join(output,'shop-payment-error-'+width+'.png'),animations:'disabled'})
   await page.unroute('**/api/v1/marketplace/stores/'+slug+'/payment-settings')
  }
  await settings.getByRole('checkbox',{name:'Mobile money',exact:true}).check()
  await save.click()
  await settings.locator('[data-submission-feedback][role=status]').waitFor({state:'visible'})
  assert((await settings.locator('[data-submission-feedback][role=status]').innerText()).includes('saved'),'Successful server save confirmed')
  await page.getByRole('button',{name:'Edit store logo'}).waitFor({state:'visible'})
  await page.getByRole('button',{name:'Edit banner'}).waitFor({state:'visible'})
  console.log('MARKETPLACE_SUBMISSION_FEEDBACK_BROWSER_PASS')
  for(const width of [390,1280,1440,1920]){
    await page.setViewportSize({width,height:900})
    for(const route of ['services','following','shop','seller','me?tab=profile','live']){
      await page.goto(base+'/#/'+route,{waitUntil:'domcontentloaded'})
      await page.locator('#main').getByRole('heading').first().waitFor({state:'visible',timeout:45000})
      const bounds=await verifyShell(page,width,route)
      console.log('PASS shared content shell',route,width,bounds.width,bounds.x)
      if(width===1440||width===390)await page.screenshot({path:path.join(output,'shell-'+route.replace(/[^a-z]/g,'-')+'-'+width+'.png'),animations:'disabled'})
    }
  }
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:width===1440?900:740})
    await page.goto(base+'/#/shop',{waitUntil:'domcontentloaded'})
    const intro=page.getByRole('region',{name:'Marketplace introduction'})
    await intro.waitFor()
    const productSearch=page.getByRole('textbox',{name:'Search products'})
    await productSearch.waitFor()
    await page.getByRole('heading',{name:'Browse products',exact:true}).waitFor()
    await verifyShell(page,width,'product-first marketplace')
    await page.getByRole('button',{name:'Storefronts',exact:true}).click()
    const search=page.getByRole('textbox',{name:'Search stores'})
    await search.waitFor()
    const bounds=await intro.boundingBox(),field=await search.boundingBox()
    assert(bounds&&bounds.height<=230,'Marketplace introduction must remain compact at '+width+': '+JSON.stringify(bounds))
    assert(field&&field.y<500,'Marketplace search must stay near top at '+width)
    await verifyShell(page,width,'compact marketplace')
    await intro.getByRole('button',{name:'My purchase requests'}).click()
    await page.getByRole('heading',{name:'Purchase requests',exact:true}).waitFor()
    await verifyShell(page,width,'purchase history')
    await page.getByRole('button',{name:'My requests',exact:true}).waitFor()
    await page.getByRole('button',{name:'Incoming requests',exact:true}).waitFor()
    await page.screenshot({path:path.join(output,'purchase-history-'+width+'.png'),animations:'disabled'})
  }
  // Same committed synthetic photographs as native visual QA. Disposable CI only.
   const cataloguePhotos=[]
   for(const asset of ['shop-event-bag.jpg','shop-accessories-case.jpg']){
     const filename=randomUUID()+'.png',url='/uploads/'+filename
     const bytes=await sharp(path.join(__dirname,'android-visual-assets',asset)).resize(600,600,{fit:'contain',background:'#f4f4f4'}).png().toBuffer()
     fs.writeFileSync(path.join(mediaDir,filename),bytes,{flag:'wx',mode:0o600})
     const served=await fetch(base+url)
     assert(served.ok&&served.headers.get('content-type')==='image/png','Catalogue fixture must use actual public media route')
     assert(Buffer.from(await served.arrayBuffer()).equals(bytes),'Catalogue fixture media bytes must match')
     cataloguePhotos.push(url)
   }
   const catalogueItems=[
     {storeSlug:'qa-store',storeName:'QA Boutique',product:{id:'qa-short',name:'QA Event Bag',images:[cataloguePhotos[0]],variants:[{active:true,priceMinor:4500,currency:'GHS'}]}},
     {storeSlug:'qa-store',storeName:'QA Boutique',product:{id:'qa-long',name:'QA Professional Lightweight Conference Accessories Bag',images:[cataloguePhotos[1]],variants:[{active:true,priceMinor:6900,currency:'GHS'}]}}
   ]
   await page.route('**/api/v1/marketplace/catalogue?*',route=>{
    const query=new URL(route.request().url()).searchParams.get('q')||''
    return route.fulfill({json:{items:catalogueItems.filter(item=>item.product.name.toLowerCase().includes(query.toLowerCase())),nextCursor:null}})
  })
  try{
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:900})
      await page.goto(base+'/#/shop',{waitUntil:'domcontentloaded'})
      await page.reload({waitUntil:'domcontentloaded'})
      const first=page.getByRole('link',{name:'View product QA Event Bag',exact:true})
      const second=page.getByRole('link',{name:'View product QA Professional Lightweight Conference Accessories Bag',exact:true})
      await first.waitFor();await second.waitFor()
       for(const [link,expected] of [[first,cataloguePhotos[0]],[second,cataloguePhotos[1]]]){
         const image=link.locator('img')
         await image.waitFor({state:'visible'})
         const photo=await image.evaluate(async(el,expected)=>{
           await el.decode()
           const box=el.getBoundingClientRect()
           return {correctSource:new URL(el.currentSrc).pathname===expected,width:el.naturalWidth,height:el.naturalHeight,fit:getComputedStyle(el).objectFit,square:Math.abs(box.width-box.height)<=2}
         },expected)
         assert(photo.correctSource&&photo.width===600&&photo.height===600&&photo.fit==='contain'&&photo.square,'Catalogue photography must decode and remain contained at '+width+' '+JSON.stringify(photo))
       }
      const a=await first.boundingBox(),b=await second.boundingBox()
      assert(a&&b&&Math.abs(a.y-b.y)<=2&&Math.abs(a.height-b.height)<=2&&a.x+a.width<=b.x+2,'Web product card geometry must align at '+width)
      assert(await first.getAttribute('href')==='#/shop/qa-store?product=qa-short','Exact product target required')
      await verifyShell(page,width,'product-first catalogue')
      await page.screenshot({path:path.join(output,'web-shop-products-'+width+'.png'),animations:'disabled'})
       if(width===390||width===1440){
         const wasDark=await page.evaluate(()=>document.documentElement.classList.contains('dark'))
         if(!wasDark)await page.getByRole('button',{name:'Switch to dark theme',exact:true}).click()
         await page.waitForFunction(()=>document.documentElement.classList.contains('dark'))
         await verifyShell(page,width,'dark product-first catalogue')
         await page.screenshot({path:path.join(output,'web-shop-products-'+width+'-dark.png'),animations:'disabled'})
         if(!wasDark){
           await page.getByRole('button',{name:'Switch to light theme',exact:true}).click()
           await page.waitForFunction(()=>!document.documentElement.classList.contains('dark'))
         }
       }
      await page.getByRole('textbox',{name:'Search products'}).fill('Conference')
      await first.waitFor({state:'detached'});await second.waitFor()
      assert(await second.getAttribute('href')==='#/shop/qa-store?product=qa-long','Filtered exact product target required')
    }
  }finally{await page.unroute('**/api/v1/marketplace/catalogue?*')}
  console.log('WEB_PRODUCT_FIRST_CATALOGUE_PASS')
  console.log('WEB_COMMERCE_RESPONSIVE_PASS')
  console.log('SHARED_PAGE_SHELL_BROWSER_PASS')
  // Read-only seeded-owner route matrix. Screen-specific headings prevent a
  // redirect or a generic error page from being mistaken for a valid route.
  const routeChecks=[
   ['create','Create & manage'],['messages','Messages'],
   ['cart',/^My cart/],['jobs','Jobs & opportunities'],
   ['job-studio','Vacancy studio'],['services/charters','Plan a group journey'],
   ['services/drivers','Driver assignments'],['services/enquiries','Service enquiries'],
   ['personal-meetings','Meet on your terms.'],['verify-email',/^(Email verified|Verify your email)$/]
  ]
  for(const [width,height,theme] of [[360,800,'light'],[430,932,'dark'],[768,1024,'light'],[1440,1000,'dark']]){
   await page.setViewportSize({width,height})
   await page.goto(base+'/#/create',{waitUntil:'domcontentloaded'})
   await page.getByRole('heading',{name:'Create & manage',exact:true}).waitFor()
   const currentlyDark=await page.evaluate(()=>document.documentElement.classList.contains('dark'))
   if(currentlyDark!==(theme==='dark')){
    await page.getByRole('button',{name:theme==='dark'?'Switch to dark theme':'Switch to light theme'}).click()
   }
   for(const [route,heading] of routeChecks){
    await page.goto(base+'/#/'+route,{waitUntil:'domcontentloaded'})
    const title=page.locator('#main').getByRole('heading',{name:heading,exact:true}).first()
    await title.waitFor({state:'visible',timeout:45000})
    assert(await page.evaluate(()=>location.hash.slice(1))==='/'+route,'Unexpected route redirect '+route)
    await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,theme==='dark')
    await verifyShell(page,width,route)
    if(theme==='dark'){
     const colors=await page.evaluate(()=>{const root=getComputedStyle(document.documentElement);return ['--background','--card','--primary','--foreground'].map(name=>root.getPropertyValue(name).trim().toLowerCase())})
     assert.deepEqual(colors,['#0b151b','#13242b','#54e3ce','#f2f7f8'],'Premium theme tokens '+route+' '+width)
    }
    // Capture the actual page and accessibility tree for later human review.
    const evidence=path.join(output,'route-'+route.replace(/[^a-z]/g,'-')+'-'+width+'-'+theme)
    await page.screenshot({path:evidence+'.png',fullPage:true,animations:'disabled'})
    fs.writeFileSync(evidence+'.aria.txt',await page.locator('#main').ariaSnapshot())
    console.log('PASS route layout evidence',route,width,theme)
   }
  }
  // Restore the light theme so the existing owner/guest tests stay stable.
  if(await page.evaluate(()=>document.documentElement.classList.contains('dark'))){
   await page.getByRole('button',{name:'Switch to light theme'}).click()
  }

  // Synthetic profile in the disposable CI database, never a live user.
  const createdOrg=await page.request.post(base+'/api/v1/orgs',{data:{name:'Visual QA organizer',orgType:'INDIVIDUAL',tagline:'Initial profile'}})
  assert(createdOrg.ok(),'Synthetic organizer created')
  const org=(await createdOrg.json()).org
  for(const width of [320,390,1440]){
    await page.setViewportSize({width,height:width===1440?900:740})
    await page.goto(base+'/#/org/'+org.slug,{waitUntil:'domcontentloaded'})
    await page.getByRole('button',{name:'Edit profile',exact:true}).waitFor({state:'visible'})
    await verifyShell(page,width,'organizer profile')
    assert(await page.getByRole('button',{name:'Follow',exact:true}).count()===0,'Owner must not see Follow')
    await page.getByRole('button',{name:'Edit profile picture'}).waitFor({state:'visible'})
    await page.getByRole('button',{name:'Edit banner'}).waitFor({state:'visible'})
    await page.screenshot({path:path.join(output,'org-profile-owner-'+width+'.png'),animations:'disabled'})
  }
  await page.getByRole('button',{name:'Edit profile',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'Edit profile'})
  await dialog.getByLabel('Short introduction').fill('Updated public profile')
  await dialog.getByLabel('Website',{exact:true}).fill('invalid://')
  await dialog.getByRole('button',{name:'Save profile'}).click()
  const profileFeedback=dialog.locator('[data-submission-feedback][role=alert]')
  await profileFeedback.waitFor({state:'visible'})
  await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-submission-feedback'))
  assert(await dialog.getByLabel('Short introduction').inputValue()==='Updated public profile','Invalid submission retains profile data')
  await dialog.getByLabel('Website',{exact:true}).fill('https://example.com')
  await dialog.getByRole('button',{name:'Save profile'}).click()
  await dialog.waitFor({state:'hidden'})
  await page.getByText('Updated public profile',{exact:false}).first().waitFor({state:'visible'})
  // New browser context without the owner session must not get editor controls.
  const guest=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  await guest.goto(base+'/#/org/'+org.slug,{waitUntil:'domcontentloaded'})
  await guest.getByRole('heading',{name:org.name,exact:true}).waitFor({state:'visible'})
  assert(await guest.getByRole('button',{name:'Edit profile',exact:true}).count()===0,'Guest cannot edit')
  assert(await guest.getByRole('button',{name:'Edit profile picture'}).count()===0,'Guest cannot edit picture')
  assert(await guest.getByRole('button',{name:'Edit banner'}).count()===0,'Guest cannot edit banner')
  await guest.close()
  console.log('ORGANIZER_PROFILE_OWNER_BROWSER_PASS')
  // Organizer roster UX on a synthetic network boundary; the real HTTP/DB
  // authorization and entitlement mutation are independently covered by
  // broadcast-studio-smoke.ts.
  // Use an already accepted seeded organizer, not the organization just
  // created through the request context (whose membership may not have been
  // refreshed in the SPA).
  const organizerMemberships=await page.request.get(base+'/api/v1/orgs')
  assert(organizerMemberships.ok(),'Seeded organizer memberships available')
  const studioMembership=(await organizerMemberships.json()).items.find(m=>m.orgSlug==='lightworld-chapel'&&['OWNER','ADMIN','EVENT_MANAGER'].includes(m.role))
  assert(studioMembership,'Seeded studio organizer membership required')
  const rosterBroadcast='qa-invitation-broadcast'
  let rosterState='ACTIVE',rosterOwner='',rosterMutation=null
  await page.route(url=>url.pathname==='/api/v1/broadcasts'&&url.searchParams.get('mine')==='1',route=>route.fulfill({json:{items:[{id:rosterBroadcast,title:'Private viewing QA',status:'SCHEDULED',accessPolicy:'INVITED',providerBound:false,stopState:null,canRequestStop:false,event:{title:'Synthetic QA event'}}],page:1,pageSize:20,hasMore:false}}))
  await page.route(url=>url.pathname==='/api/v1/broadcasts/'+rosterBroadcast+'/invitation',async route=>{
   if(route.request().method()==='GET'){
    rosterOwner=new URL(route.request().url()).searchParams.get('expectedUserId')
    assert(rosterOwner,'Roster requires current account fence')
    await route.fulfill({json:{page:1,pageSize:20,hasMore:false,items:[{id:'qa-invite',displayName:'QA invited viewer',email:'viewer@example.invalid',state:rosterState,accountEligible:true}]}})
   }else{
    rosterMutation=route.request().postDataJSON()
    assert.equal(rosterMutation.expectedUserId,rosterOwner)
    assert.equal(rosterMutation.email,'viewer@example.invalid')
    assert.equal(rosterMutation.action,'REVOKE')
    rosterState='REVOKED'
    await route.fulfill({json:{state:rosterState}})
   }
  })
  for(const [width,theme] of [[320,'light'],[390,'dark'],[1440,'dark']]){
   await page.setViewportSize({width,height:844})
   await page.goto(base+'/#/organizer?tab=studio&orgId='+encodeURIComponent(studioMembership.orgId),{waitUntil:'domcontentloaded'})
   await page.reload({waitUntil:'domcontentloaded'})
   await page.locator('h1.iefx-page-title').filter({hasText:/^Streaming Studio$/}).waitFor({state:'visible',timeout:45000})
   const isDark=await page.evaluate(()=>document.documentElement.classList.contains('dark'))
   if(isDark!==(theme==='dark'))await page.getByRole('button',{name:theme==='dark'?'Switch to dark theme':'Switch to light theme'}).click()
   const access=page.getByRole('button',{name:'Viewer access',exact:true})
   await access.click()
   await page.getByRole('heading',{name:'Invited accounts',exact:true}).waitFor()
   await page.getByText('viewer@example.invalid',{exact:true}).waitFor()
   await page.getByRole('button',{name:'Select account',exact:true}).click()
   assert.equal(await page.getByRole('textbox',{name:'Invited viewer email'}).inputValue(),'viewer@example.invalid')
   const overflow=await page.evaluate(()=>({extra:document.documentElement.scrollWidth-innerWidth,offenders:[...document.querySelectorAll('main *')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.right>innerWidth+2}).slice(0,12).map(el=>({tag:el.tagName,classes:el.getAttribute('class'),right:Math.round(el.getBoundingClientRect().right)}))}))
   if(overflow.extra>2)await page.screenshot({path:path.join(output,'organizer-invitation-overflow-'+width+'-'+theme+'.png'),fullPage:true,animations:'disabled'})
   assert(overflow.extra<=2,'Invitation roster viewport overflow '+width+' '+JSON.stringify(overflow))
   if(width===390){
    await page.getByRole('button',{name:'Revoke access',exact:true}).click()
    const confirmDialog=page.getByRole('alertdialog',{name:'Revoke viewing access?'})
    await confirmDialog.waitFor()
    await confirmDialog.getByRole('button',{name:'Revoke access',exact:true}).click()
    await page.getByText('Viewing access revoked.',{exact:true}).waitFor()
    await page.getByText('revoked',{exact:true}).waitFor()
    assert.equal(rosterMutation?.action,'REVOKE')
   }
   const evidence=path.join(output,'organizer-invitation-roster-'+width+'-'+theme)
   await page.screenshot({path:evidence+'.png',fullPage:true,animations:'disabled'})
   fs.writeFileSync(evidence+'.aria.txt',await page.locator('#main').ariaSnapshot())
  }
  console.log('BROADCAST_INVITATION_ROSTER_BROWSER_PASS')
  await page.close()
 }finally{await browser.close()}
}
main().catch(error=>{console.error(error.message);process.exitCode=1})
