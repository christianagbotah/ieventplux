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
