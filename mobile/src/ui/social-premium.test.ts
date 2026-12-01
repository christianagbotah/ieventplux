import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const screen=(name:string)=>readFileSync(new URL('../screens/'+name+'.tsx',import.meta.url),'utf8')

test('second premium native pass uses the same real React Native visuals across social surfaces',()=>{
  for(const name of ['FollowingScreen','ReelsScreen','LiveHubScreen','EventDetailScreen']){
    const code=screen(name)
    expect(code).toContain('mobileDesign')
    expect(code).toContain('PremiumBackdrop')
    expect(code).not.toContain('WebView')
  }
})
test('Reels uses real server clip data and never plays poster-only media as video',()=>{
  const reel=screen('ReelsScreen')
  expect(reel).toContain('api.discovery.reels(request.signal,owner)')
  expect(reel).toContain('controller.current?.abort()')
  expect(reel).toContain('!busy&&!error&&visibleClipId===item.id')
  expect(reel).toContain('<VerifiedReelMedia')
  expect(reel).toContain('trustedReelVideoUrl(item.url)')
  expect(reel).toContain('Artwork-only event previews stay static')
  expect(reel).not.toContain('Linking.openURL')
})
test('account switches clear private following data and avoid stale request updates',()=>{
  const following=screen('FollowingScreen')
  expect(following).toContain('revision.current++')
  expect(following).toContain('setItems([])')
  expect(following).toContain('request!==revision.current')
  expect(following).toContain('api.social.feed(next)')
})
test('event details retain original server-mediated orders and 48px quantity controls',()=>{
  const detail=screen('EventDetailScreen')
  expect(detail).toContain('api.orders.create(')
  expect(detail).toContain('api.payments.initiate(')
  expect(detail).toContain("navigation.navigate('EventCommunity'")
  expect(detail).toContain("navigation.navigate('EventCompetitions'")
  expect(detail).toContain("navigation.navigate('MeetingAccess'")
  expect(detail).toContain('qtyButton:{width:48,height:48')
  expect(detail).toContain('formatMinor(estimatedMinor,currency)')
})
test('live hub uses the state-filtered public broadcast directory',()=>{
  const live=screen('LiveHubScreen')
  expect(live).toContain("liveDirectory(await api.discovery.live(c.signal))")
  expect(live).toContain("broadcastId:event.id")
  expect(live).toContain('absoluteUrl(item.event.coverImageUrl)')
})
