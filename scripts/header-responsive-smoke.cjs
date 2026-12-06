/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CI browser harness. */
const {chromium}=require(process.env.IEVX_PLAYWRIGHT_MODULE)
const fs=require('node:fs')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:3000'
const routes=[
 ['create','Create & manage'],['following','Your events. Your community.'],
 ['jobs','Jobs & opportunities'],['services','Find help close to home.'],
 ['cart','My cart'],['compare','Compare events side by side'],
 ['signin','Sign in'],['register','Create your account'],
 ['seller','Start selling with iEventPlux'],['verify-email','Verify your email'],
 ['personal-meetings','Group meetings'],['shop','Marketplace'],['live','Live & replays']
]
async function main(){
 const browser=await chromium.launch({headless:true})
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  const exceptions=[]
  page.on('pageerror',e=>exceptions.push(e.message))
  let passed=0
  fs.mkdirSync('ui-qa',{recursive:true})
  for(const [route,heading] of routes){
   await page.goto(base+'/#/'+route,{waitUntil:'domcontentloaded'})
   await page.locator('#main').getByRole('heading',{name:heading,exact:false}).first().waitFor({state:'visible',timeout:45000})
   for(const [width,dark,scale] of [[320,false,1],[390,true,1.25],[768,false,1],[1440,true,1.25]]){
    await page.setViewportSize({width,height:900})
    if(await page.evaluate(()=>document.documentElement.classList.contains('dark'))!==dark){
     await page.getByRole('button',{name:dark?'Switch to dark theme':'Switch to light theme',exact:true}).click()
    }
    await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,dark)
    await page.evaluate(scale=>{document.documentElement.style.fontSize=16*scale+'px'},scale)
    const metrics=await page.evaluate(()=>{
     const visible=el=>el.getBoundingClientRect().width>0
     const nav=[...document.querySelectorAll('header nav[aria-label="Primary"] button')].filter(visible)
     const search=document.querySelector('header form[role=search]')
     return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,scale:parseFloat(getComputedStyle(document.documentElement).fontSize)/16,navWithin:nav.every(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1}),searchWidth:search?.getBoundingClientRect().width||0}
    })
    assert(metrics.documentWidth<=width+2&&metrics.bodyWidth<=width+2&&metrics.scale===scale&&metrics.navWithin,'Responsive header overflow '+route+' '+width+' '+JSON.stringify(metrics))
    if(width>=1280)assert(metrics.searchWidth>=160,'Desktop search must remain usable '+route)
    if(route==='create'&&width===1440)await page.screenshot({path:'ui-qa/header-large-text-dark.png',animations:'disabled'})
    passed++
   }
  }
  assert.deepEqual(exceptions,[],'Browser runtime exceptions')
  console.log('HEADER_RESPONSIVE_GUEST_PASS '+passed+'/52')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
