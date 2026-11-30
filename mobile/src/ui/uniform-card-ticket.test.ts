import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {QR_ARTWORK_FRACTION,ticketArtworkPath} from '../lib/ticket-artwork'
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('native teasers reserve title height and pin price row',()=>{
 const s=read('screens/DiscoverScreen.tsx')
 for(const v of ['Math.ceil(36*scale)','ellipsizeMode="tail"','height:86+36+Math.ceil(94*scale)', "marginTop:'auto'"])expect(s).toContain(v)
})
test('ticket preserves exact credential, uses high correction and optional local artwork',()=>{
 const s=read('screens/MyTicketsScreen.tsx')
 for(const v of ['value={detail.qrPayload}','ecl="H"','quietZone=','Use plain QR for scanning','selectable textBreakStrategy="simple"','maxHeight:height*.86'])expect(s).toContain(v)
 expect(s).not.toContain('style={styles.modalPayload} numberOfLines')
 expect(QR_ARTWORK_FRACTION).toBeLessThanOrEqual(.12)
 expect(ticketArtworkPath('/images/posters/event.png')).toBe('/images/posters/event.png')
 for(const v of ['https://example.com/a','//example.com/a','/\\example.com/a',null])expect(ticketArtworkPath(v)).toBeNull()
})
test('creation grid has six functional routes',()=>{
 const s=read('screens/CreateHubScreen.tsx').split('const tiles=')[1]?.split(' as const')[0]??''
 expect(s.match(/route:/g)?.length).toBe(6)
 expect(s).toContain("route:'Checkin'")
})
