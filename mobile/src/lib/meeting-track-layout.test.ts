import {expect,test} from 'bun:test'
import {meetingTrackKey,orderedMeetingTracks,meetingPage,meetingTileWidth} from './meeting-track-layout'
const t=(identity:string,source='camera',sid='old')=>({participant:{identity},source,sid})
test('camera republish does not change tile identity or reorder peers',()=>{const a=t('a'),b=t('b');expect(meetingTrackKey(a)).toBe(meetingTrackKey(t('a','camera','new')));expect(orderedMeetingTracks([b,a]).map(meetingTrackKey)).toEqual(['a:camera','b:camera']);expect(orderedMeetingTracks([t('a','screen'),b,a]).map(meetingTrackKey)).toEqual(['a:camera','a:screen','b:camera'])})
test('pagination stays bounded and clamps on departure without dropping remaining peers',()=>{const items=Array.from({length:13},(_,i)=>i);expect(meetingPage(items,0,6).items).toEqual([0,1,2,3,4,5]);expect(meetingPage(items,2,6).items).toEqual([12]);expect(meetingPage(items.slice(0,6),2,6)).toEqual({pages:1,current:0,items:[0,1,2,3,4,5]});expect(meetingPage([],2,6).items).toEqual([])})

test('two-column native tile widths fit narrow, regular and landscape room containers',()=>{
 for(const width of [280,320,360,390,768,1024]){
  const tile=meetingTileWidth(width)
  expect(tile).toBeGreaterThan(0)
  expect(2*tile+24).toBeLessThanOrEqual(width)
  expect(width-(2*tile+24)).toBeLessThan(2)
 }
 expect(meetingTileWidth(0)).toBe(0)
})
