import {expect,test} from 'bun:test'
import {readBoundedBytes,readBoundedVoiceForm} from './voice-body'
import {MAX_VOICE_MULTIPART_BYTES} from '../../portal/lib/concierge-voice-policy'
function stream(sizes:number[]){return new ReadableStream<Uint8Array>({start(c){for(const n of sizes)c.enqueue(new Uint8Array(n));c.close()}})}
test('actual chunk count is bounded independent of declared length',async()=>{
 expect((await readBoundedBytes(stream([4,4]),8)).byteLength).toBe(8)
 await expect(readBoundedBytes(stream([4,5]),8)).rejects.toThrow()
 await expect(readBoundedBytes(null,8)).rejects.toThrow()
 await expect(readBoundedBytes(stream([1]),0)).rejects.toThrow()
})
function voiceForm(duplicate=false,extra=false){
 const f=new FormData()
 f.append('audio',new File([new Uint8Array(24)],'fixture.wav',{type:'audio/wav'}))
 f.append('expectedUserId','fixture-user')
 if(duplicate)f.append('expectedUserId','different-user')
 if(extra)f.append('unrecognized','value')
 return new Request('http://localhost/voice',{method:'POST',body:f})
}
test('valid multipart parsed; duplicate and unexpected fields rejected',async()=>{
 const f=await readBoundedVoiceForm(voiceForm())
 expect(f.get('audio')).toBeInstanceOf(File)
 expect(f.get('expectedUserId')).toBe('fixture-user')
 await expect(readBoundedVoiceForm(voiceForm(true))).rejects.toThrow()
 await expect(readBoundedVoiceForm(voiceForm(false,true))).rejects.toThrow()
})
test('multipart limit applies without a Content-Length header',async()=>{
 const r=new Request('http://localhost/voice',{method:'POST',headers:{'content-type':'multipart/form-data; boundary=fixture'},body:stream([MAX_VOICE_MULTIPART_BYTES,1]),duplex:'half'} as RequestInit)
 await expect(readBoundedVoiceForm(r)).rejects.toThrow()
})
