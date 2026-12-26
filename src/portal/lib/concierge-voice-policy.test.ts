import {test,expect} from 'bun:test'
import {validVoiceFile,voiceFileExtension,MAX_VOICE_BYTES,MAX_VOICE_DURATION_MS,voiceTurnCurrent,validVoiceContainer,validVoiceContentLength,MAX_VOICE_MULTIPART_BYTES,validConciergeTurn} from './concierge-voice-policy'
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

test('declared voice type must match the container signature and size',()=>{
 const bytes=(prefix:number[],offset=0)=>{const data=new Uint8Array(16);data.set(prefix,offset);return data}
 expect(validVoiceContainer('audio/webm;codecs=opus',bytes([0x1a,0x45,0xdf,0xa3]))).toBe(true)
 expect(validVoiceContainer('audio/mp4',bytes([0x66,0x74,0x79,0x70],4))).toBe(true)
 expect(validVoiceContainer('audio/ogg',bytes([0x4f,0x67,0x67,0x53]))).toBe(true)
 const wav=bytes([0x52,0x49,0x46,0x46]);wav.set([0x57,0x41,0x56,0x45],8)
 expect(validVoiceContainer('audio/wav',wav)).toBe(true)
 expect(validVoiceContainer('audio/mp4',wav)).toBe(false)
 expect(validVoiceContainer('audio/wav',new Uint8Array(4))).toBe(false)
 expect(validVoiceContainer('audio/wav',new Uint8Array(MAX_VOICE_BYTES+1))).toBe(false)
 expect(validVoiceContentLength(String(MAX_VOICE_MULTIPART_BYTES))).toBe(true)
 for(const length of ['0','-1','1e6','abc',String(MAX_VOICE_MULTIPART_BYTES+1)])expect(validVoiceContentLength(length)).toBe(false)
})

test('web voice capture is preview-only until the user explicitly sends it',()=>{
 const source=readFileSync(new URL('../components/VoiceAssistant.tsx',import.meta.url),'utf8')
 const stopHandler=source.slice(source.indexOf('recorder.onstop=()=>{'),source.indexOf('recorder.onerror=()=>{'))
 expect(stopHandler).toContain('setPendingVoice(blob)')
 expect(stopHandler).not.toContain('sendAudio(')
 expect(source).toContain('Send recording')
 expect(source).toContain('Discard recording')
 expect(source).toContain('discardVoice();releaseTracks()')
 expect(source).toContain('const blob=pendingVoiceRef.current')
})

test('web limits drafts and rejects malformed replies before updating conversation',()=>{
 const source=readFileSync(new URL('../components/VoiceAssistant.tsx',import.meta.url),'utf8')
 expect(source).toContain('maxLength={1000}')
 expect(source).toContain('text.trim().length<2')
 expect(source).toContain('validConciergeTurn(result,true)')
 expect(source).toContain('validConciergeTurn(result,false)')
})

test('reply contract refuses forged conversation and keeps successful no-speech distinct',()=>{
 expect(validConciergeTurn({conversationId:'c',reply:'Catalogue matches.',source:'CATALOGUE'},false)).toBe(true)
 expect(validConciergeTurn({conversationId:'c',reply:'Event details',transcript:'Hello',source:'AI'},true)).toBe(true)
 const noSpeech={conversationId:null,reply:'',transcript:'',audioBase64:null}
 expect(validConciergeTurn(noSpeech,true)).toBe(true)
 expect(validConciergeTurn({...noSpeech,audioBase64:'unexpected'},true)).toBe(false)
 expect(validConciergeTurn(noSpeech,false)).toBe(false)
 expect(validConciergeTurn({conversationId:'c',reply:'Message',source:'UNKNOWN'},false)).toBe(false)
 expect(validConciergeTurn({conversationId:'c'.repeat(129),reply:'Message'},false)).toBe(false)
 expect(validConciergeTurn({conversationId:'c',reply:' '},false)).toBe(false)
 expect(validConciergeTurn({conversationId:'c',reply:'Message'},true)).toBe(false)
})
