import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {sellerToolState} from '../lib/seller-tool-state'

const source=(name:string)=>readFileSync(new URL(name,import.meta.url),'utf8')

test('draft seller keeps an obvious way to add products and the correct publication next step',()=>{
  const verified=sellerToolState('DRAFT',true)
  expect(verified).toMatchObject({label:'Draft',canEdit:true,visibilityAction:'publish'})
  expect(sellerToolState('DRAFT',false).visibilityAction).toBe('verify')
})

test('active sellers can unpublish; suspended and unknown states expose no edit actions',()=>{
  expect(sellerToolState('ACTIVE',false)).toMatchObject({label:'Published',canEdit:true,visibilityAction:'unpublish'})
  expect(sellerToolState('SUSPENDED',true)).toMatchObject({label:'Suspended',canEdit:false,visibilityAction:null})
  expect(sellerToolState('UNKNOWN',true)).toMatchObject({canEdit:false,visibilityAction:null})
})

test('seller tools stay owner-only and group actions without changing the storefront controls',()=>{
  const storefront=source('../screens/MarketplaceStoreScreen.tsx')
  const panel=source('../components/SellerToolsPanel.tsx')
  expect(storefront).toMatch(/\{detail\.canManage\?<SellerToolsPanel/)
  expect(storefront).toContain("navigation.navigate('SellerPaymentSettings',{slug})")
  expect(storefront).toContain("navigation.navigate('SellerProduct',{slug})")
  expect(storefront).toContain('askManage(')
  expect(panel).toContain('accessibilityLabel="Add product"')
  expect(panel).toContain('label:"Store appearance"')
  expect(panel).toContain('label:"Payments & settlement"')
  expect(panel).toContain('label:"All my stores"')
  expect(panel).toContain('expanded:appearanceOpen')
  expect(panel).toContain('minHeight:48')
  expect(panel).not.toContain('numberOfLines')
})
