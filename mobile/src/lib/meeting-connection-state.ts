/** Startup failures must not look like a permanently connecting meeting. */
export const MEETING_STARTUP_TIMEOUT_MS=30000
export function meetingConnectionLabel(state:{audioReady:boolean;connected:boolean;disconnected:boolean}){
 if(state.disconnected)return 'Connection ended'
 if(state.connected)return 'Connected securely'
 return state.audioReady?'Connecting to secure room…':'Preparing audio and media…'
}
export function shouldStopMeetingStartup(state:{connected:boolean;disconnected:boolean;sessionMatches:boolean;leaving:boolean}){
 return state.sessionMatches&&!state.connected&&!state.disconnected&&!state.leaving
}
