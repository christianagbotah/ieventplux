import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import sharp from 'sharp'

const manifest=JSON.parse(await readFile('ops/qa/catalogue-v2.json','utf8')) as {
  stores:{key:string}[]
  products:{key:string;store:string;images:string[];stock:number;priceMinor:number;specifications:Record<string,string>}[]
}
assert.equal(manifest.stores.length,6)
assert.equal(manifest.products.length,12)
const seen=new Set<string>(), paths=new Set<string>(), products=new Set<string>()
for(const p of manifest.products){
  assert.ok(/^[a-z0-9-]+$/.test(p.key)&&!products.has(p.key));products.add(p.key)
  assert.ok(manifest.stores.some(s=>s.key===p.store))
  assert.ok(Number.isSafeInteger(p.priceMinor)&&p.priceMinor>0&&Number.isSafeInteger(p.stock)&&p.stock>=0)
  assert.ok(Object.keys(p.specifications).length>=4)
  assert.equal(p.images.length,7)
  for(let i=0;i<7;i++){
    const path=p.images[i]
    assert.equal(path,'images/qa-catalogue-v2/'+p.key+'/0'+(i+1)+'.jpg')
    assert.ok(!paths.has(path));paths.add(path)
    const bytes=await readFile('public/'+path)
    const m=await sharp(bytes).metadata()
    assert.equal(m.format,'jpeg');assert.equal(m.width,512);assert.equal(m.height,512)
    const hash=createHash('sha256').update(bytes).digest('hex')
    assert.ok(!seen.has(hash));seen.add(hash)
  }
}
assert.equal(paths.size,84)
assert.ok(manifest.products.some(p=>p.stock===0)&&manifest.products.some(p=>p.stock>0&&p.stock<=3))
console.log('QA_CATALOGUE_84_DISTINCT_JPEGS_VERIFIED')
