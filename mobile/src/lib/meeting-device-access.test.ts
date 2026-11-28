import { expect, test } from 'bun:test'
import { nativePermissionStatus, secureMeetingUrl } from './meeting-device-access'

test('native permissions show correct blocked/allowed state', () => {
  expect(nativePermissionStatus(true, false)).toBe('Allowed')
  expect(nativePermissionStatus(false, false)).toContain('Blocked')
  expect(nativePermissionStatus(false, true)).toBe('Not granted')
})
test('native meeting external handoff requires secure URL and well formed ID', () => {
  expect(secureMeetingUrl('https://ieventplux.lightworldtech.com/', 'cmwnn3zis0003sibenfwhdhuw'))
    .toBe('https://ieventplux.lightworldtech.com/#/meeting/cmwnn3zis0003sibenfwhdhuw')
  expect(secureMeetingUrl('http://localhost:3000/', 'cmwnn3zis0003sibenfwhdhuw')).toBeNull()
  expect(secureMeetingUrl('https://example.com/', '../bad')).toBeNull()
  expect(secureMeetingUrl(null, 'cmwnn3zis0003sibenfwhdhuw')).toBeNull()
})

import {ensureDevicePermission,cameraPreviewAllowed} from './meeting-device-access'
test('permission state is reread before asking, and permanently denied access never re-prompts',async()=>{let requests=0;const ask=async()=>{requests++;return {granted:true,canAskAgain:true}};expect((await ensureDevicePermission(async()=>({granted:true,canAskAgain:true}),ask)).granted).toBe(true);expect((await ensureDevicePermission(async()=>({granted:false,canAskAgain:false}),ask)).granted).toBe(false);expect(requests).toBe(0);expect((await ensureDevicePermission(async()=>({granted:false,canAskAgain:true}),ask)).granted).toBe(true);expect(requests).toBe(1)})
test('camera preview is released on blur or background',()=>{expect(cameraPreviewAllowed(true,true,true,true)).toBe(true);expect(cameraPreviewAllowed(false,true,true,true)).toBe(false);expect(cameraPreviewAllowed(true,false,true,true)).toBe(false);expect(cameraPreviewAllowed(true,true,true,false)).toBe(false)})
