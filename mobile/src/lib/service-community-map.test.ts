import {expect,test} from 'bun:test'
import {addCommunityGroup,coarseCommunityPoint,communityMarker,type CommunityMapGroup} from './service-community-map'
test('only public rounded community centroids and aggregated counts are emitted',()=>{
 const groups=new Map<string,CommunityMapGroup>(),area={id:'area',name:'Tema',latitude:5.65678,longitude:-.01234}
 addCommunityGroup(groups,area,'MOTORCYCLE_TRANSPORT',true);addCommunityGroup(groups,area,'MOTORCYCLE_TRANSPORT',false)
 expect([...groups.values()]).toEqual([{name:'Tema',latitude:5.66,longitude:-.01,categories:['MOTORCYCLE_TRANSPORT'],count:2,available:1}])
 expect(communityMarker(['MOTORCYCLE_TRANSPORT'])).toBe('🏍')
 expect(coarseCommunityPoint(area)).toEqual({latitude:5.66,longitude:-.01})
})
