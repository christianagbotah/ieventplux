import {expect,test} from 'bun:test'
import {liveDirectory,broadcastAccessLabel,type DirectoryBroadcast} from './live-directory'
const live:DirectoryBroadcast={id:'a',title:'Live',status:'LIVE',recordingStatus:'NONE',accessPolicy:'FREE',currency:'GHS',event:{id:'e',title:'Event',slug:'event',org:{name:'Organizer',slug:'org'}}}
test('directory shows only live and available ended broadcasts without duplicate rows',()=>{
 const replay={...live,id:'b',status:'ENDED',recordingStatus:'AVAILABLE'}
 expect(liveDirectory({live:[live,live,{...live,id:'c',status:'ENDED'}],replays:[replay,replay,{...replay,id:'d',recordingStatus:'PROCESSING'}]})).toEqual({live:[live],replays:[replay]})
})
test('replay prices and unknown access policies are never guessed',()=>{
 const fmt=(n:number,c:string)=>c+':'+n
 expect(broadcastAccessLabel({...live,accessPolicy:'PAID',priceMinor:500},fmt)).toBe('Pass GHS:500')
 expect(broadcastAccessLabel({...live,accessPolicy:'PAID',status:'ENDED',priceMinor:500,replayPriceMinor:200},fmt)).toBe('Pass GHS:200')
 expect(broadcastAccessLabel({...live,accessPolicy:'PAID'},fmt)).toBe('Paid pass')
 expect(broadcastAccessLabel({...live,accessPolicy:'OTHER'},fmt)).toBe('Invitation / access review')
})

import {readFileSync} from 'node:fs'
test('public directory uses explicit catalogue selection and active public event scope',()=>{
 const source=readFileSync(new URL('../../../src/app/api/v1/discovery/[view]/route.ts',import.meta.url),'utf8')
 const directory=source.split("if (view === 'live')")[1]?.split("if (view === 'reels')")[0]??''
 expect(directory).toContain("visibility: 'PUBLIC'")
 expect(directory).toContain("org: { status: 'ACTIVE', deletedAt: null }")
 expect(directory).toContain("recordingStatus: 'AVAILABLE'")
 expect(directory).toContain("select, orderBy")
 expect(directory).toContain("'Cache-Control': 'no-store'")
 expect(directory).not.toContain('include:')
})

import {broadcastDirectoryStatus} from './live-directory'
test('unknown availability never renders a live count or active indicator',()=>{
 expect(broadcastDirectoryStatus(false,false,4)).toEqual({label:'Checking live',count:null,onAir:false})
 expect(broadcastDirectoryStatus(true,true,4)).toEqual({label:'Refresh needed',count:null,onAir:false})
 expect(broadcastDirectoryStatus(true,false,0).count).toBe(0)
 expect(broadcastDirectoryStatus(true,false,2).onAir).toBe(true)
})
test('missing, zero, or invalid paid prices do not imply free access',()=>{
 const fmt=(n:number,c:string)=>c+':'+n
 for(const patch of [{priceMinor:0},{priceMinor:-10},{priceMinor:0.1},{priceMinor:100,currency:''}])expect(broadcastAccessLabel({...live,accessPolicy:'PAID',...patch},fmt)).toBe('Paid pass')
 expect(broadcastAccessLabel({...live,accessPolicy:'PAID',status:'ENDED',priceMinor:500,replayPriceMinor:0},fmt)).toBe('Paid pass')
})
