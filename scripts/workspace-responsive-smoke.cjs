/* eslint-disable @typescript-eslint/no-require-imports -- Standalone isolated CI browser harness. */
const {chromium}=require(process.env.IEVX_PLAYWRIGHT_MODULE)
const fs=require('node:fs')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:3000'
assert.equal(process.env.IEVENTPLUX_ISOLATED_DB_TEST,'yes','Requires disposable CI database')
// Reuse the explicitly synthetic fixture password; never read runtime secrets.
const seed=fs.readFileSync('prisma/seed.ts','utf8')
const fixturePassword=seed.match(/const DEV_PASSWORD = '([^']+)'/)?.[1]
assert(fixturePassword,'Synthetic seed required')
async function main(){
 const browser=await chromium.launch({headless:true})
 try{
  fs.mkdirSync('ui-qa',{recursive:true})
  let passed=0
  for(const [kind,email,route,heading,marker] of [
   ['organizer','pastor@lightworld.dev','/organizer?tab=dashboard','Dashboard','Make every event count.'],
   ['admin','admin@ieventplux.dev','/admin?tab=overview','Overview','Order pipeline']
  ]){
   const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
   const exceptions=[]
   page.on('pageerror',e=>exceptions.push(e.message))
   const signIn=()=>page.request.post(base+'/api/v1/auth/login',{data:{email,password:fixturePassword}})
   let login=await signIn()
   if(login.status()===429){
    const value=login.headers()['retry-after']
    const delay=value&&/^\d+$/.test(value)?Number(value):0
    assert(delay>=1&&delay<=60,'Invalid authentication Retry-After')
    await login.dispose()
    console.log('CI workspace authentication throttled; honoring Retry-After ('+delay+'s)')
    await new Promise(resolve=>setTimeout(resolve,delay*1000+250))
    login=await signIn()
   }
   assert(login.ok(),'Synthetic workspace login failed (HTTP '+login.status()+')')
   await page.goto(base+'/#'+route,{waitUntil:'domcontentloaded'})
   await page.getByRole('heading',{name:heading,exact:true}).waitFor({timeout:45000})
   await page.getByText(marker,{exact:true}).first().waitFor({timeout:45000})
   for(const [width,height,dark,scale] of [[320,740,false,1],[390,844,true,1.25],[768,900,false,1],[1440,900,true,1.25]]){
    await page.setViewportSize({width,height})
    if(await page.evaluate(()=>document.documentElement.classList.contains('dark'))!==dark)
     await page.getByRole('button',{name:dark?'Switch to dark theme':'Switch to light theme',exact:true}).click()
    await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,dark)
    await page.evaluate(scale=>{document.documentElement.style.fontSize=16*scale+'px'},scale)
    const metrics=await page.evaluate(()=>{
     const main=document.querySelector('#main'),header=document.querySelector('header.ievx-application-bar')
     const pane=document.querySelector('.ievx-workspace-content'),sidebar=document.querySelector('.ievx-workspace-sidebar')
     return {docWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,mainBottom:main.getBoundingClientRect().bottom,headerBottom:header.getBoundingClientRect().bottom,mainTop:main.getBoundingClientRect().top,paneBottom:pane.getBoundingClientRect().bottom,paneOverflow:getComputedStyle(pane).overflowY,sidebarOverflow:getComputedStyle(sidebar).overflowY}
    })
    assert(metrics.docWidth<=width+2&&metrics.bodyWidth<=width+2,kind+' workspace horizontal overflow '+width+' '+JSON.stringify(metrics))
    if(width>=768){
     assert(metrics.mainBottom<=height+2&&metrics.paneBottom<=height+2,kind+' workspace pane clipped '+width+' '+JSON.stringify(metrics))
     assert(metrics.mainTop>=metrics.headerBottom-1,kind+' header overlaps workspace')
     assert.equal(metrics.paneOverflow,'auto')
     assert.equal(metrics.sidebarOverflow,'auto')
    }
    if(width<768&&kind==='organizer'){
     const trigger=page.getByRole('button',{name:'Open organizer navigation'})
     await trigger.click()
     const close=page.getByRole('button',{name:'Close sidebar',exact:true})
     await close.waitFor()
     await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Close sidebar')
     const drawer=await page.locator('#organizer-menu').boundingBox()
     assert(drawer&&drawer.width<=width,'Drawer wider than viewport')
     await page.keyboard.press('Escape')
     await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Open organizer navigation')
    }
    if(width<768&&kind==='admin'){
     await page.getByRole('combobox',{name:'Choose administration section'}).click()
     await page.getByRole('option',{name:'Events',exact:true}).click()
     await page.getByRole('heading',{name:'Events',exact:true,level:1}).waitFor()
     await page.getByRole('combobox',{name:'Choose administration section'}).click()
     await page.getByRole('option',{name:'Overview',exact:true}).click()
     await page.getByRole('heading',{name:'Overview',exact:true,level:1}).waitFor()
     await page.getByText(marker,{exact:true}).first().waitFor()
    }
    await page.screenshot({path:'ui-qa/workspace-'+kind+'-'+width+'.png',animations:'disabled'})
    passed++
   }
   if(kind==='organizer'){
    // Exercise the real crop upload against the explicitly disposable CI database.
    const sharp=require('sharp')
    const red=await sharp({create:{width:320,height:180,channels:3,background:'#ff0000'}}).png().toBuffer()
    const blue=await sharp({create:{width:320,height:180,channels:3,background:'#0000ff'}}).png().toBuffer()
    const source=await sharp({create:{width:640,height:180,channels:3,background:'#ffffff'}}).composite([{input:red,left:0,top:0},{input:blue,left:320,top:0}]).png().toBuffer()
    await page.getByRole('button',{name:'New event',exact:true}).click()
    const editor=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Create your event',exact:true})})
    await editor.waitFor()
    const file=editor.locator('input[type=file][accept="image/jpeg,image/png,image/webp"]')
    const cover=editor.locator('#cover')
    const old=await cover.inputValue()
    const choose=()=>file.setInputFiles({name:'synthetic-cover.png',mimeType:'image/png',buffer:source})
    const crop=editor.getByRole('region',{name:'Adjust event cover'})
    await choose()
    await crop.getByRole('button',{name:'Cancel',exact:true}).click()
    assert.equal(await cover.inputValue(),old,'Cancelling keeps the prior cover')
    await choose()
    const preview=crop.getByLabel('Cover crop preview',{exact:true})
    await crop.getByRole('button',{name:'Apply cover',exact:true}).waitFor()
    await page.waitForFunction(()=>{const img=document.querySelector('[aria-label="Cover crop preview"] img');return img?.complete&&img.naturalWidth===640})
    await preview.scrollIntoViewIfNeeded()
    const box=await preview.boundingBox()
    assert(box&&box.width>100,'Cover preview must be usable')
    await page.mouse.move(box.x+box.width*.85,box.y+box.height*.5)
    await page.mouse.down()
    await page.mouse.move(box.x+box.width*.1,box.y+box.height*.5,{steps:8})
    await page.mouse.up()
    await page.screenshot({path:'ui-qa/workspace-cover-crop.png',animations:'disabled'})
    const uploaded=page.waitForResponse(response=>response.url().endsWith('/api/v1/uploads')&&response.request().method()==='POST')
    await crop.getByRole('button',{name:'Apply cover',exact:true}).click()
    const response=await uploaded
    assert(response.ok(),'Cover crop upload failed: HTTP '+response.status())
    await crop.waitFor({state:'detached'})
    const url=await cover.inputValue()
    assert(/^\/uploads\/[0-9a-f-]+\.webp$/.test(url),'Cover must point to a persisted WebP')
    const asset=await page.request.get(base+url)
    assert(asset.ok(),'Cropped cover is not retrievable')
    const bytes=await asset.body(),meta=await sharp(bytes).metadata(),rgb=await sharp(bytes).raw().toBuffer()
    assert.equal(meta.width,320)
    assert.equal(meta.height,180)
    assert(rgb[2]>230&&rgb[0]<20,'Dragged cover must contain actual selected blue pixels')
    console.log('ORGANIZER_COVER_CROP_BROWSER_PASS')
    await editor.getByRole('button',{name:'Close',exact:true}).click()
   }
   if(kind==='admin'){
    let attempts=0
    const intercept=async route=>{
     attempts++
     if(attempts===1)await route.fulfill({status:503,json:{error:{message:'Synthetic unavailable'}}})
     else await route.continue()
    }
    await page.route('**/api/v1/admin/overview',intercept)
    await page.reload({waitUntil:'domcontentloaded'})
    await page.getByRole('heading',{name:'Overview unavailable',exact:true}).waitFor()
    await page.getByRole('alert').filter({hasText:'Overview unavailable'}).getByRole('button',{name:'Retry',exact:true}).click()
    await page.getByText(marker,{exact:true}).first().waitFor()
    assert(attempts>=2,'Administrative retry re-requests real data')
    await page.unroute('**/api/v1/admin/overview',intercept)
    console.log('ADMIN_READ_RECOVERY_PASS')
   }
   assert.deepEqual(exceptions,[],kind+' browser exceptions')
   await page.close()
  }
  console.log('AUTHENTICATED_WORKSPACE_RESPONSIVE_PASS '+passed+'/8')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
