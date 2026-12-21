import {expect,test} from 'bun:test'
import {privateMapLayout,privateMapAnchor,mapWidth,mapHeight} from './private-map'
const p={latitude:5.7,longitude:-.03,accuracy:20,capturedAt:1}
test('north-up local geometry moves the marker while retaining anchor',()=>{
 const a=privateMapLayout(p,[]),b=privateMapLayout({...p,latitude:5.701,longitude:-.029},[],a.anchor)
 expect(a.marker).toEqual({x:160,y:110})
 expect(b.anchor).toEqual(a.anchor)
 expect(b.marker.x).toBeGreaterThan(a.marker.x)
 expect(b.marker.y).toBeLessThan(a.marker.y)
 expect(Math.abs(a.scalePixels-106.667)<.005).toBe(true)
 expect(Math.abs(a.accuracyRadius-2.133)<.005).toBe(true)
})
test('recenter when position leaves viewport; constrain and declutter landmarks',()=>{
 const far={...p,latitude:5.75,longitude:-.08}
 const m=privateMapLayout(far,[{name:'Local place',latitude:5.754,longitude:-.084},{name:'Overlapping',latitude:5.7541,longitude:-.0841},{name:'Far',latitude:8,longitude:0},{name:'Invalid',latitude:NaN,longitude:0}],privateMapAnchor(p))
 expect(m.anchor).toEqual(privateMapAnchor(far))
 expect(m.marker.x).toBeGreaterThan(0)
 expect(m.marker.x).toBeLessThan(mapWidth)
 expect(m.marker.y).toBeLessThan(mapHeight)
 expect(m.labels.map(l=>l.name)).toEqual(['Local place'])
})
