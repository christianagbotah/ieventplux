import {expect,test} from 'bun:test'
import {existsSync,readFileSync} from 'node:fs'
const studio=new URL('../screens/OrganizerStudioScreen.tsx',import.meta.url)
const preview=new URL('../components/StudioCameraPreview.tsx',import.meta.url)
test('streaming studio opens full-screen camera framing from an explicit organizer action',()=>{
 const studioCode=readFileSync(studio,'utf8')
 expect(studioCode).toContain('<StudioCameraPreview')
 expect(studioCode).toContain('selected&&canEdit&&user&&<NativeBroadcastPanel')
 expect(existsSync(preview)).toBe(true)
 const code=readFileSync(preview,'utf8')
 expect(code).toContain('presentationStyle="fullScreen"')
 expect(code).toContain('onRequestClose={close}')
 expect(code).toContain('Preview camera')
})
test('preview displays only with foreground permission and never opens recording or publishing',()=>{
 expect(existsSync(preview)).toBe(true)
 const code=readFileSync(preview,'utf8')
 expect(code).toContain("cameraPreviewAllowed(focused,foreground,enabled,granted)")
 expect(code).toContain('Local only. No recording or broadcast.')
 expect(code).toContain('mode="picture"')
 expect(code).toContain('accessibilityLabel="Switch preview camera"')
 for(const prohibited of ['recordAsync','takePictureAsync','useMicrophonePermissions','api.organizer.','fetch('])expect(code).not.toContain(prohibited)
})

test('switching lenses updates the mounted native view instead of remounting it',()=>{
 const code=readFileSync(preview,'utf8')
 const nativePreview=code.match(/<CameraView\b[^]*?\/>/)?.[0] ?? ''
 expect(nativePreview).toContain('facing={facing}')
 expect(nativePreview).not.toMatch(/\bkey\s*=/)
 expect(nativePreview).toContain('onCameraReady={()=>setReady(true)}')
})

test('Studio leads with the creator dashboard and keeps camera overlays honest',()=>{
 const code=readFileSync(studio,'utf8')
 expect(code.indexOf('<CreatorStudioSummary')).toBeLessThan(code.indexOf('YOUR ORGANIZATIONS'))
 const dashboard=readFileSync(new URL('../components/CreatorStudioSummary.tsx',import.meta.url),'utf8')
 expect(dashboard).toContain('creatorSalesGradient')
 expect(dashboard).toContain('RECORDED GROSS TICKET SALES')
 expect(dashboard).toContain('Not earnings or an available balance.')
 const camera=readFileSync(preview,'utf8')
 expect(camera).toContain('PREVIEW ONLY')
 expect(camera).toContain('accessibilityLabel="Close camera preview"')
 expect(camera).not.toContain('>LIVE<')
})

test('Studio sales gradient uses the measured outer card bounds, including padding',()=>{
 const dashboard=readFileSync(new URL('../components/CreatorStudioSummary.tsx',import.meta.url),'utf8')
 expect(dashboard).toContain('onLayout={measureSalesCard}')
 expect(dashboard).toContain('nativeEvent.layout')
 expect(dashboard).toContain('<Svg width={salesCard.width} height={salesCard.height}')
 expect(dashboard).toContain('<Rect width={salesCard.width} height={salesCard.height}')
})
