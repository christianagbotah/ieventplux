'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api, ApiClientError } from '../api'
import { usePortal } from '../store'
import { navigate } from '../router'
import {MAX_VOICE_BYTES,MAX_VOICE_DURATION_MS,voiceFileExtension,validVoiceFile,voiceTurnCurrent,validConciergeTurn} from '../lib/concierge-voice-policy'

class InvalidConciergeReply extends Error {}

interface Turn {
  role: 'user' | 'assistant'
  text: string
  source?: 'AI' | 'CATALOGUE'
}

// Explicit, bounded push-to-talk only. A reply never starts another recording.
export function VoiceAssistant(){
 const owner=usePortal(s=>s.user?.id)
 return owner?<Concierge key={owner} owner={owner}/>:null
}
function Concierge({owner}:{owner:string}){
  const {assistantOpen,setAssistantOpen,user}=usePortal()
  const [turns, setTurns] = useState<Turn[]>([])
  const [listening, setListening] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [requesting,setRequesting]=useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [micDenied, setMicDenied] = useState(false)
  const [textDraft, setTextDraft] = useState('')
  const [pendingVoice,setPendingVoice]=useState<Blob|null>(null)
  const pendingVoiceRef=useRef<Blob|null>(null)
  // Text catalogue chat is independent of model and microphone capability.
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null)
  const [voiceAvailable,setVoiceAvailable]=useState(false)
  useEffect(() => {
    let live = true
    void api.get<{ available: boolean;catalogueChat?:boolean;voiceAvailable?:boolean }>('/ai/status')
      .then((status) => { if(live){setAiAvailable(status.available===true||status.catalogueChat===true);setVoiceAvailable(status.available===true&&status.voiceAvailable===true)} })
      .catch(() => { if(live){setAiAvailable(false);setVoiceAvailable(false)} })
    return () => { live = false }
  }, [])
  const conversationIdRef=useRef<string|null>(null)
  const recorderRef=useRef<MediaRecorder|null>(null)
  const streamRef=useRef<MediaStream|null>(null)
  const audioRef=useRef<HTMLAudioElement|null>(null)
  const scrollRef=useRef<HTMLDivElement>(null)
  const revision=useRef(0),lock=useRef(false),permissionLock=useRef(false)
  const controller=useRef<AbortController|null>(null)
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
  const current=(rev:number)=>voiceTurnCurrent(rev,revision.current,usePortal.getState().assistantOpen,!document.hidden,owner,usePortal.getState().user?.id)
  const releaseTracks=useCallback(()=>{
    if(timer.current!==null){clearTimeout(timer.current);timer.current=null}
    streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null
  },[])
  const stopAudio=useCallback(()=>{
    const audio=audioRef.current
    if(audio){audio.onended=null;audio.onerror=null;audio.pause();audio.removeAttribute('src');audio.load();audioRef.current=null}
    setSpeaking(false)
  },[])
  const discardVoice=useCallback(()=>{pendingVoiceRef.current=null;setPendingVoice(null)},[])
  const cancel=useCallback(()=>{
    revision.current++;controller.current?.abort();controller.current=null;lock.current=false
    const recorder=recorderRef.current;recorderRef.current=null
    if(recorder){recorder.onstop=null;recorder.ondataavailable=null;recorder.onerror=null;if(recorder.state!=='inactive')try{recorder.stop()}catch{}}
    discardVoice();releaseTracks();stopAudio();setListening(false);setProcessing(false);setRequesting(false)
  },[discardVoice,releaseTracks,stopAudio])
  useEffect(()=>{
    if(!assistantOpen||aiAvailable!==true)cancel()
  },[assistantOpen,aiAvailable,cancel])
  useEffect(()=>{
    const hidden=()=>{if(document.hidden)cancel()}
    document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',cancel)
    return()=>{cancel();document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',cancel)}
  },[cancel])
  const runTurn=async<T,>(send:(signal:AbortSignal)=>Promise<T>,apply:(result:T)=>void)=>{
    if(lock.current||aiAvailable!==true||!current(revision.current))return
    const rev=revision.current,request=new AbortController()
    lock.current=true;controller.current=request;setProcessing(true);setError(null)
    const timeout=window.setTimeout(()=>request.abort(),45000)
    try{const result=await send(request.signal);if(current(rev)&&!request.signal.aborted)apply(result)}
    catch(err){if(current(rev))setError(request.signal.aborted?'Request stopped or timed out. The server may already have received it.':err instanceof ApiClientError||err instanceof InvalidConciergeReply?err.message:'The concierge is unavailable.')}
    finally{clearTimeout(timeout);if(controller.current===request){controller.current=null;lock.current=false;if(current(rev))setProcessing(false)}}
  }
  const sendRecording=()=>{
    const blob=pendingVoiceRef.current
    if(!blob||!voiceAvailable||aiAvailable!==true||lock.current||!current(revision.current))return
    // Do not implicitly retry an upload that may already have reached the server.
    discardVoice()
    sendAudio(blob)
  }
  const sendAudio=(blob:Blob)=>{
    if(!validVoiceFile(blob.type,blob.size)){setError('No supported audio recorded. Try a short recording or type instead.');return}
    const form=new FormData()
    form.append('audio',blob,'turn.'+voiceFileExtension(blob.type))
    form.append('expectedUserId',owner)
    if(conversationIdRef.current)form.append('conversationId',conversationIdRef.current)
    const rev=revision.current
    void runTurn(signal=>api.upload<{transcript:string;reply:string;audioBase64:string|null;audioMime:string|null;conversationId:string|null;note?:string;ttsNote?:string;source?:'AI'|'CATALOGUE'}>('/ai/voice',form,{signal}),result=>{
      if(!validConciergeTurn(result,true))throw new InvalidConciergeReply('Reply could not be verified.')
      if(result.conversationId)conversationIdRef.current=result.conversationId
      const next:Turn[]=[]
      if(result.transcript)next.push({role:'user',text:result.transcript})
      if(result.reply)next.push({role:'assistant',text:result.reply,source:result.source})
      setTurns(prev=>[...prev,...next].slice(-40))
      if(result.note||result.ttsNote)setError(result.note||result.ttsNote||null)
      if(result.source==='AI'&&typeof result.audioBase64==='string'&&result.audioMime==='audio/wav'&&result.audioBase64.length<=12*1024*1024){
        stopAudio()
        const audio=new Audio('data:audio/wav;base64,'+result.audioBase64);audioRef.current=audio;setSpeaking(true)
        const ended=()=>{if(current(rev)&&audioRef.current===audio)stopAudio()}
        audio.onended=ended;audio.onerror=ended
        void audio.play().catch(ended)
      }
    })
  }
  const startListening=async()=>{
    if(permissionLock.current||lock.current||recorderRef.current||pendingVoiceRef.current||aiAvailable!==true||!voiceAvailable||!current(revision.current))return
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){setError('Audio recording is unsupported in this browser. Type instead.');return}
    stopAudio();setError(null);permissionLock.current=true;setRequesting(true)
    const rev=revision.current
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(!current(rev)){stream.getTracks().forEach(t=>t.stop());return}
      streamRef.current=stream
      const supported=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(type=>MediaRecorder.isTypeSupported(type))
      if(!supported)throw Error('Supported audio recording format unavailable.')
      const recorder=new MediaRecorder(stream,{mimeType:supported})
      recorderRef.current=recorder
      const chunks:Blob[]=[];let bytes=0,discard=false
      recorder.ondataavailable=e=>{
        if(!current(rev)||discard)return
        bytes+=e.data.size
        if(bytes>MAX_VOICE_BYTES){discard=true;chunks.length=0;if(recorder.state!=='inactive')recorder.stop();return}
        if(e.data.size)chunks.push(e.data)
      }
      recorder.onstop=()=>{
        if(recorderRef.current===recorder){recorderRef.current=null;releaseTracks()}
        if(!current(rev))return
        setListening(false)
        if(discard){setError('Recording exceeded the audio size limit. Please try again.');return}
        const blob=new Blob(chunks,{type:recorder.mimeType})
        if(!validVoiceFile(blob.type,blob.size)){setError('No supported audio recorded. Try a short recording or type instead.');return}
        pendingVoiceRef.current=blob;setPendingVoice(blob)
      }
      recorder.onerror=()=>{if(current(rev)){cancel();setError('Recording failed. Try again or type instead.')}}
      recorder.start(250);setMicDenied(false);setListening(true)
      timer.current=setTimeout(()=>{if(recorderRef.current===recorder&&recorder.state!=='inactive')recorder.stop()},MAX_VOICE_DURATION_MS)
    }catch(err){releaseTracks();recorderRef.current=null;if(current(rev)){setMicDenied(err instanceof DOMException&&err.name==='NotAllowedError');setError('Microphone or recording unavailable. You can still type.')}}
    finally{permissionLock.current=false;if(current(rev))setRequesting(false)}
  }
  const stopListening=()=>{
    const recorder=recorderRef.current
    if(recorder&&recorder.state!=='inactive')recorder.stop()
    setListening(false)
  }
  const sendText=(text:string)=>{
    if(text.trim().length<2||text.length>1000||aiAvailable!==true||pendingVoiceRef.current||recorderRef.current||permissionLock.current||lock.current||!current(revision.current))return
    stopAudio();setTextDraft('')
    void runTurn(signal=>api.post<{reply:string;conversationId:string;source?:'AI'|'CATALOGUE'}>('/ai/chat',{message:text,expectedUserId:owner,conversationId:conversationIdRef.current},{signal}),result=>{
      if(!validConciergeTurn(result,false))throw new InvalidConciergeReply('Reply could not be verified.')
      conversationIdRef.current=result.conversationId
      setTurns(prev=>[...prev,{role:'user' as const,text},{role:'assistant' as const,text:result.reply,source:result.source}].slice(-40))
    })
  }

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [turns, error])


  // Mobile ergonomics (verified live at 390px): the floating button sat in the
  // same bottom-right band where form inputs place their right edge — a corner
  // graze over the field. While any input is focused on small screens (keyboard
  // open) the button steps aside; it returns on blur. Pointer/keyboard users on
  // desktop never see this because md+ placement clears form columns.
  const [inputFocused, setInputFocused] = useState(false)
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) setInputFocused(true)
    }
    const onFocusOut = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) setInputFocused(false)
    }
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [])

  // Guests discover through the public catalogue and AI search panel; do not
  // cover their mobile screen with an assistant that requires sign-in.
  if (!user || aiAvailable === null) return null

  if (!aiAvailable) {
    // Hide the floating, unavailable voice assistant on all screens. For a
    // previously opened panel, offer a functional search path and dismissal.
    if (!assistantOpen) return null
    return (
      <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 rounded-2xl border border-border bg-card p-4 shadow-xl lg:inset-x-auto lg:right-5 lg:bottom-6 lg:w-[360px]" role="dialog" aria-label="Event guide availability">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold">iEventPlux event guide</p>
          <Button variant="ghost" size="icon" aria-label="Close event guide" onClick={() => setAssistantOpen(false)}><X className="size-4" /></Button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Concierge availability could not be confirmed. You can still search real upcoming events by city, date or category.</p>
        <Button className="mt-3 w-full" onClick={() => { setAssistantOpen(false); navigate('/'); window.setTimeout(() => document.getElementById('ai-search')?.scrollIntoView({ behavior: 'smooth' }), 150) }}>
          Search real events
        </Button>
      </div>
    )
  }

  if (!assistantOpen) {
    return (
      <button
        aria-label={voiceAvailable?"Open AI voice concierge":"Open event concierge"}
        onClick={() => setAssistantOpen(true)}
        className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-3 z-40 flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-[transform,opacity] duration-200 hover:scale-105 ievx-press lg:bottom-6 lg:opacity-100 ${inputFocused ? 'pointer-events-none scale-75 opacity-0' : 'opacity-100'}`}
        tabIndex={inputFocused ? -1 : 0}
      >
        <Sparkles className="size-5 sm:size-6" aria-hidden />
        <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-75" />
          <span className="relative inline-flex h-4 w-4 rounded-full bg-accent border-2 border-card" />
        </span>
      </button>
    )
  }

  return (
    <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 lg:inset-x-auto lg:right-5 lg:bottom-5 lg:w-[400px] ievx-scale" role="dialog" aria-label={voiceAvailable?"AI voice concierge":"Event concierge"}>
      <div className="ievx-glass overflow-hidden rounded-2xl border border-border/70 shadow-2xl">
        <div className="flex items-center justify-between bg-primary px-4 py-3 text-primary-foreground">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" aria-hidden />
            <div>
              <p className="text-sm font-semibold leading-none">iEventPlux Concierge</p>
              <p className="text-[11px] opacity-80">{voiceAvailable?'Voice or text · public event catalogue':'Catalogue text chat · voice unavailable'}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-primary-foreground hover:bg-white/15" aria-label="Close concierge" onClick={() => { cancel();setAssistantOpen(false) }}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div ref={scrollRef} className="ievx-scrollbar max-h-64 min-h-[120px] overflow-y-auto bg-background/70 px-4 py-3">
          {turns.length === 0 && !error && (
            <div className="flex h-full flex-col items-center justify-center gap-2 py-6 text-center">
              <div className="flex items-end gap-1" aria-hidden>
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className="ievx-voice-bar" style={{ height: `${10 + (i % 3) * 10}px`, animationDelay: `${i * 0.12}s` }} />
                ))}
              </div>
              <p className="text-sm font-medium">{voiceAvailable?'Record a question or type to ask about events':'Type a question about upcoming events'}</p>
              <p className="text-xs text-muted-foreground">&ldquo;What gospel events are on this weekend?&rdquo;</p>
            </div>
          )}
          {turns.map((turn, i) => (
            <div key={i} className={`mb-2 max-w-[85%] rounded-xl px-3 py-2 text-sm ${turn.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-secondary'}`}>
              {turn.role==='assistant'&&turn.source==='CATALOGUE'&&<p className="mb-1 text-[10px] font-semibold text-muted-foreground">Catalogue / local guidance</p>}
              <div className="whitespace-pre-wrap">{turn.text}</div>
            </div>
          ))}
          {processing && <div className="text-xs text-muted-foreground">Processing your request…</div>}
          {requesting&&<p className="text-xs text-muted-foreground">Waiting for microphone permission…</p>}
          {speaking && (
            <div className="flex items-center gap-2 text-xs text-primary">
              <Volume2 className="h-4 w-4 animate-pulse" aria-hidden /> Speaking reply…
            </div>
          )}
          {error && <div className="mt-1 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</div>}
        </div>

        <div className="flex items-center gap-2 border-t border-border/60 bg-background/80 p-3">
          {voiceAvailable&&!micDenied && (
            <Button
              size="icon"
              variant={listening ? 'destructive' : 'default'}
              className="h-11 w-11 shrink-0 rounded-full ievx-press"
              aria-label={listening ? 'Stop recording' : 'Start recording'}
              disabled={requesting||processing||!!pendingVoice}
              onClick={() => (listening ? stopListening() : void startListening())}
            >
              {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </Button>
          )}
          <form
            className="flex flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              sendText(textDraft)
            }}
          >
            <input
              value={textDraft}
              maxLength={1000}
              disabled={!!pendingVoice}
              onChange={(e) => setTextDraft(e.target.value)}
              placeholder={!voiceAvailable||micDenied ? 'Type your question…' : 'Type your question…'}
              aria-label="Message the concierge"
              className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full ievx-press" aria-label="Send message" disabled={textDraft.trim().length<2||processing||listening||requesting||!!pendingVoice}>
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
        {pendingVoice&&<div className="mx-3 mb-2 rounded-lg border border-border px-3 py-2">
          <p className="mb-2 text-xs text-muted-foreground" role="status">Recording ready · {Math.ceil(pendingVoice.size/1024)} KB. It is uploaded only when you send it.</p>
          <div className="flex flex-wrap gap-2"><Button size="sm" onClick={sendRecording}>Send recording</Button><Button size="sm" variant="outline" onClick={discardVoice}>Discard recording</Button></div>
        </div>}
        {(listening||requesting||processing||speaking)&&<div className="flex justify-center pb-2"><Button size="sm" variant="outline" onClick={cancel}>Stop / cancel</Button></div>}
        <p className="px-3 pb-3 text-[11px] text-muted-foreground">{voiceAvailable?'Recording starts only when you tap the microphone, lasts at most 30 seconds, and is uploaded only when you choose Send recording. Messages and transcripts may be stored with your conversation. Cancel stops local recording or waiting; it cannot recall data already sent.':'Catalogue chat does not require a model. Messages may be stored with your conversation; avoid sharing sensitive information.'}</p>
        {listening && (
          <div className="flex items-center justify-center gap-1 bg-primary/5 py-1.5" aria-hidden>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <span key={i} className="ievx-voice-bar" style={{ height: `${8 + (i % 4) * 7}px`, animationDelay: `${i * 0.09}s` }} />
            ))}
            <span className="ml-2 text-[11px] font-medium text-primary">Listening…</span>
          </div>
        )}
      </div>
    </div>
  )
}
