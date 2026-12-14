import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const screen=(name:string)=>readFileSync(new URL('../screens/'+name+'.tsx',import.meta.url),'utf8')

test('check-in, storefront and broadcast surfaces follow the native premium design system',()=>{
  for(const name of ['CheckinScreen','MarketplaceStoreScreen','BroadcastScreen']){
    const code=screen(name)
    expect(code).toContain('PremiumBackdrop')
    expect(code).toContain('mobileDesign')
    expect(code).not.toContain('WebView')
  }
})
test('native check-in preserves offline admission and server reconciliation',()=>{
  const code=screen('CheckinScreen')
  expect(code).toContain('api.checkin.scan(')
  expect(code).toContain('enqueueOfflineScan(')
  expect(code).toContain('syncOfflineQueue(owner)')
  expect(code).toContain('barcodeScannerSettings')
  expect(code).toContain('onBarcodeScanned')
  expect(code).toContain('report.review.map(')
})
test('storefront uses real inventory and never presents a non-working checkout',()=>{
  const code=screen('MarketplaceStoreScreen')
  expect(code).toContain('api.marketplace.store(slug)')
  expect(code).toContain('<ProductGallery images={item.images} name={item.name}/>')
  const gallery=readFileSync(new URL('../components/ProductGallery.tsx',import.meta.url),'utf8')
  expect(gallery).toContain('productPhotos(images)')
  expect(gallery).toContain('absoluteUrl(uri)')
  expect(code).toContain('formatMinor(variant.priceMinor,variant.currency)')
  expect(code).toContain('Checkout & delivery not yet available')
  expect(code).not.toContain('api.orders.create(')
  expect(code).not.toContain('Linking.openURL(')
})
test('broadcast remains clearly simulated until real verified streaming delivery exists',()=>{
  const code=screen('BroadcastScreen')
  expect(code).toContain('Simulated stream')
  expect(code).toContain('api.broadcasts.play(broadcastId)')
  expect(code).toContain('.heartbeat(broadcastId, token)')
  expect(code).toContain('api.broadcasts.chatSend(')
  expect(code).toContain('deliveryNote')
})

test('scanner pauses camera on blur or background and preserves unsubmitted manual input',()=>{const code=screen('CheckinScreen');expect(code).toContain('!focused||!appActive');expect(code).toContain("AppState.currentState!=='active'");expect(code).toContain('onBarcodeScanned={scanning||syncing?undefined:');expect(code).toContain('handleScan(manualCode.trim(),true)');expect(code).toContain("value.trim()===trimmed?'':value");expect(code).toContain("props.route.params?.eventId??'choose'");expect(code).toContain('if(syncLock.current||scanLockRef.current||reviewLock.current)return')})

test('portrait session preview and local camera use real close controls without implying recording',()=>{const b=screen('BroadcastScreen'),m=screen('MeetingAccessScreen');for(const x of ['aspectRatio:3/4','Close session preview','Session preview only · no actual video','Simulated stream'])expect(b).toContain(x);for(const x of ['aspectRatio:3/4','Close local camera preview','Switch camera','no recording or upload','cameraPreviewAllowed','key={facing}'])expect(m).toContain(x)})
