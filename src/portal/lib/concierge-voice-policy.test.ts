import {test,expect} from 'bun:test'
import {validVoiceFile,voiceFileExtension,MAX_VOICE_BYTES,MAX_VOICE_DURATION_MS,voiceTurnCurrent} from './concierge-voice-policy'
test('bounded supported audio uploads only',()=>{
 expect(voiceFileExtension('audio/webm;codecs=opus')).toBe('webm')
 expect(voiceFileExtension('audio/mp4')).toBe('m4a')
 expect(validVoiceFile('audio/webm',MAX_VOICE_BYTES)).toBe(true)
 for(const n of [0,-1,1.5,MAX_VOICE_BYTES+1])expect(validVoiceFile('audio/webm',n)).toBe(false)
 expect(validVoiceFile('text/html',100)).toBe(false)
 expect(MAX_VOICE_DURATION_MS).toBe(30000)
})
test('late microphone permissions and responses cannot survive close, hide or account change',()=>{
 expect(voiceTurnCurrent(1,1,true,true,'a','a')).toBe(true)
 for(const args of [[1,2,true,true,'a','a'],[1,1,false,true,'a','a'],[1,1,true,false,'a','a'],[1,1,true,true,'a','b']] as const)expect(voiceTurnCurrent(args[0],args[1],args[2],args[3],args[4],args[5])).toBe(false)
})

import {readFileSync} from 'node:fs'
test('voice UI uploads multipart data and cancels local work instead of restarting recording',()=>{
 const source=readFileSync(new URL('../components/VoiceAssistant.tsx',import.meta.url),'utf8')
 expect(source).toContain("('/ai/voice',form,{signal})")
 expect(source).toContain('api.upload<')
 expect(source).toContain('controller.current?.abort()')
 expect(source).toContain('getTracks().forEach(t=>t.stop())')
 expect(source).toContain('MAX_VOICE_DURATION_MS')
 expect(source).toContain('voiceTurnCurrent(rev,revision.current')
 expect(source.match(/setListening\(true\)/g)?.length).toBe(1)
})

test('catalogue chat stays available independently of model voice',()=>{
 const source=readFileSync(new URL('../components/VoiceAssistant.tsx',import.meta.url),'utf8')
 expect(source).toContain('status.available===true||status.catalogueChat===true')
 expect(source).toContain('voiceAvailable&&!micDenied')
 expect(source).toContain('Catalogue / local guidance')
})
