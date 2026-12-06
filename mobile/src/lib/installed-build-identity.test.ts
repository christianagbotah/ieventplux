import {expect,test} from 'bun:test'
import {installedBuildIdentity} from './installed-build-identity'
test('installed revision identifies the bundle, not a remote APK',()=>{
 expect(installedBuildIdentity('0.1.0','22f7cfd8f8d95081260f8430989bb5b335c78539')).toBe('Version 0.1.0 · Build 22f7cfd')
 expect(installedBuildIdentity('0.1.0',undefined)).toBe('Version 0.1.0 · Build not embedded')
 expect(installedBuildIdentity(null,'untrusted')).toBe('Version unknown · Build not embedded')
})
