import {test,expect} from 'bun:test'
import {validConciergeReply,validConciergeAudio,CONCIERGE_RECORD_SECONDS} from './native-concierge'
test('native concierge validates response before retaining a conversation',()=>{
 expect(validConciergeReply({conversationId:'c',reply:'Event suggestions'},false)).toBe(true)
 expect(validConciergeReply({conversationId:'c',reply:'',transcript:'hello'},true)).toBe(false)
 expect(validConciergeReply({conversationId:null,reply:'',transcript:''},true)).toBe(true)
 expect(validConciergeReply({conversationId:null,reply:'',transcript:''},false)).toBe(false)
 expect(validConciergeReply({conversationId:'c',reply:'OK'},true)).toBe(false)
})
test('only bounded local audio is accepted and duration is 30 seconds',()=>{
 const file={uri:'file:///cache/voice.m4a',mimeType:'audio/mp4',size:100}
 expect(validConciergeAudio(file,'file:///cache/')).toBe(true)
 expect(validConciergeAudio({...file,size:0},'file:///cache/')).toBe(false)
 expect(validConciergeAudio({...file,size:2097153},'file:///cache/')).toBe(false)
 expect(validConciergeAudio({...file,uri:'file:///other/file'},'file:///cache/')).toBe(false)
 expect(validConciergeAudio({...file,mimeType:'audio/webm'},'file:///cache/')).toBe(false)
 expect(CONCIERGE_RECORD_SECONDS).toBe(30)
})

import {readFileSync} from 'node:fs'
test('voice capture requires explicit send, cancels local work and keeps direct-message duration',()=>{
 const screen=readFileSync(new URL('../screens/ConciergeScreen.tsx',import.meta.url),'utf8')
 const recorder=readFileSync(new URL('../components/ChatVoiceRecorder.tsx',import.meta.url),'utf8')
 expect(screen).toContain('Send recording')
 expect(screen).toContain('maxSeconds={CONCIERGE_RECORD_SECONDS}')
 expect(screen).toContain("form.append('expectedUserId',owner)")
 expect(screen).toContain('request.current?.abort()')
 expect(screen).toContain('await remove(captured)')
 expect(screen).toContain('Voice replies currently display as text.')
 expect(recorder).toContain('maxSeconds=60')
 expect(recorder).toContain('if(seconds>=limit)')
 expect(recorder).toContain('starting.current')
 expect(recorder).toContain("if(state!=='active'){void release()")
})

test('native catalogue response source is validated and fallback is independently available',()=>{
 expect(validConciergeReply({conversationId:'c',reply:'Catalogue matches',source:'CATALOGUE'},false)).toBe(true)
 expect(validConciergeReply({conversationId:'c',reply:'Unknown source',source:'UNKNOWN'},false)).toBe(false)
 const screen=readFileSync(new URL('../screens/ConciergeScreen.tsx',import.meta.url),'utf8')
 expect(screen).toContain('result.available===true||result.catalogueChat===true')
 expect(screen).toContain('result.available===true&&result.voiceAvailable===true')
 expect(screen).toContain('Catalogue / local guidance')
})
