import {expect,test} from 'bun:test'
import {broadcastPhase,previewSessionAllowed} from './broadcast-viewer-state'
test('only live and available replay states can start a preview',()=>{
 expect(broadcastPhase('LIVE',false)).toEqual({label:'Live',canPreview:true,isLive:true})
 expect(broadcastPhase('ENDED',true).label).toBe('Replay')
 for(const state of ['SCHEDULED','FAILED','DRAFT','ENDED','UNKNOWN'])expect(broadcastPhase(state,false).canPreview).toBe(false)
 expect(broadcastPhase('SCHEDULED',false).label).toBe('Scheduled')
})
test('synthetic preview requires authenticated and eligible viewer; real provider cannot render as synthetic',()=>{
 expect(previewSessionAllowed('LIVE',false,true,true,'SYNTHETIC')).toBe(true)
 expect(previewSessionAllowed('ENDED',true,true,true,'SYNTHETIC')).toBe(true)
 expect(previewSessionAllowed('LIVE',false,false,true,'SYNTHETIC')).toBe(false)
 expect(previewSessionAllowed('LIVE',false,true,false,'SYNTHETIC')).toBe(false)
 expect(previewSessionAllowed('LIVE',false,true,true,'CLOUDFLARE_STREAM')).toBe(false)
})
