import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
test('late receipt locks stock before evaluating all claims and posting',()=>{
 const code=readFileSync(new URL('./services/fulfilment.ts',import.meta.url),'utf8')
 const check=code.indexOf('const claims:')
 const write=code.indexOf('for(const {item,held,name} of claims)')
 expect(check).toBeGreaterThan(0)
 expect(write).toBeGreaterThan(check)
 expect(code.slice(check,write)).toContain('FOR UPDATE')
 expect(code.slice(check,write)).toContain('tier.soldCount+tier.reservedCount+(held?0:item.qty)>tier.quota')
 expect(code.slice(check,write)).toContain('promotionHasCapacity')
 expect(code.slice(write,code.indexOf('},{maxWait'))).toContain('postTicketReceipt(tx')
})
