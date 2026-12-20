import {expect,test} from 'bun:test'
import {addCommunityGroup,coarseCommunityPoint,communityMarker,communityDistanceLabel,type CommunityMapGroup} from './service-community-map'
test('only public rounded community centroids and aggregated counts are emitted',()=>{
 const groups=new Map<string,CommunityMapGroup>(),area={id:'area',name:'Tema',latitude:5.65678,longitude:-.01234}
 addCommunityGroup(groups,area,'MOTORCYCLE_TRANSPORT',true);addCommunityGroup(groups,area,'MOTORCYCLE_TRANSPORT',false)
 expect([...groups.values()]).toEqual([{name:'Tema',latitude:5.66,longitude:-.01,categories:['MOTORCYCLE_TRANSPORT'],count:2,available:1}])
 expect(communityMarker(['MOTORCYCLE_TRANSPORT'])).toBe('🏍')
 expect(coarseCommunityPoint(area)).toEqual({latitude:5.66,longitude:-.01})
})

test('distance bands explicitly refer to public community centres and support old APIs',()=>{
 expect(communityDistanceLabel(0)).toBe('Same community')
 expect(communityDistanceLabel(4)).toBe('Approx. 2–4 km between community centres')
 expect(communityDistanceLabel(5)).toBe('Approx. 4–5 km between community centres')
 expect(communityDistanceLabel(25)).toBe('Approx. 24–25 km between community centres')
 for(const v of [undefined,null,NaN,-1,1,7,26,2.5,'4'])expect(communityDistanceLabel(v)).toBeNull()
})

import {parseNearbyMode,matchesNearbyMode,nearbyModeEmpty} from './service-community-map'
test('availability filters exclude stale and non-sharing providers from current results',()=>{
 expect(parseNearbyMode(null)).toBe('ALL')
 expect(parseNearbyMode('CURRENT')).toBe('CURRENT')
 expect(parseNearbyMode('GPS')).toBeNull()
 for(const state of ['UNCONFIRMED','OFFLINE','BUSY']){
  expect(matchesNearbyMode('AVAILABLE',state,'REGISTERED_COMMUNITY')).toBe(false)
  expect(matchesNearbyMode('CURRENT',state,'CURRENT_COMMUNITY')).toBe(false)
 }
 expect(matchesNearbyMode('AVAILABLE','AVAILABLE','REGISTERED_COMMUNITY')).toBe(true)
 expect(matchesNearbyMode('CURRENT','AVAILABLE','REGISTERED_COMMUNITY')).toBe(false)
 expect(matchesNearbyMode('CURRENT','AVAILABLE','CURRENT_COMMUNITY')).toBe(true)
 expect(matchesNearbyMode('ALL','UNCONFIRMED','REGISTERED_COMMUNITY')).toBe(true)
 expect(nearbyModeEmpty('CURRENT')).toContain('Try Available now')
})
