import {expect,test} from 'bun:test'
import {meetingConnectionLabel,shouldStopMeetingStartup,MEETING_STARTUP_TIMEOUT_MS} from './meeting-connection-state'
test('labels distinguish preparing, connecting, connected and ended states',()=>{
 const state={audioReady:false,connected:false,disconnected:false}
 expect(meetingConnectionLabel(state)).toBe('Preparing audio and media…')
 expect(meetingConnectionLabel({...state,audioReady:true})).toBe('Connecting to secure room…')
 expect(meetingConnectionLabel({...state,connected:true})).toBe('Connected securely')
 expect(meetingConnectionLabel({...state,connected:true,disconnected:true})).toBe('Connection ended')
})
test('startup deadline is bounded and cannot interrupt an established or closed call',()=>{
 const state={connected:false,disconnected:false,sessionMatches:true,leaving:false}
 expect(MEETING_STARTUP_TIMEOUT_MS).toBe(30000)
 expect(shouldStopMeetingStartup(state)).toBe(true)
 for(const patch of [{connected:true},{disconnected:true},{sessionMatches:false},{leaving:true}])expect(shouldStopMeetingStartup({...state,...patch})).toBe(false)
})
