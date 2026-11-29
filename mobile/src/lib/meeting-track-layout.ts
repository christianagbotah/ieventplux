/** Stable participant/source keys, not ephemeral publication SIDs. */
type MeetingTrack = { participant:{identity:string}; source:string }
export function meetingTrackKey(track:MeetingTrack){return track.participant.identity+':'+track.source}
export function orderedMeetingTracks<T extends MeetingTrack>(tracks:readonly T[]):T[]{
  return [...tracks].sort((a,b)=>{const ak=meetingTrackKey(a),bk=meetingTrackKey(b);return ak<bk?-1:ak>bk?1:0})
}
export function meetingPage<T>(items:readonly T[],page:number,size:number){
  const pages=Math.max(1,Math.ceil(items.length/size)),current=Math.max(0,Math.min(page,pages-1))
  return {pages,current,items:items.slice(current*size,(current+1)*size)}
}
