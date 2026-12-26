import {expect,test} from 'bun:test'
import {localRouteOrigin,parseRouteDestination,requestRoadEstimate} from './private-road-estimate'
const now=Date.parse('2026-12-26T10:00:00Z')
const start={latitude:5.6,longitude:-.2,accuracy:12,capturedAt:now}
const finish={latitude:5.62,longitude:-.22,accuracy:15,capturedAt:now}
test('routing requires an explicitly configured loopback service',()=>{
 expect(localRouteOrigin('http://127.0.0.1:5000')).toBe('http://127.0.0.1:5000')
 for(const value of ['', 'https://example.org', 'http://localhost:5000', 'http://127.0.0.1:5000/path', 'http://localhost@127.0.0.1:5000'])expect(localRouteOrigin(value)).toBeNull()
})
test('requires explicit consent and a current usable destination',()=>{
 expect(parseRouteDestination({consent:true,point:finish},now)).toEqual(finish)
 for(const value of [{consent:false,point:finish},{consent:true,point:{...finish,capturedAt:now-31000}},{consent:true,point:{...finish,latitude:30}},{consent:true,point:finish,userId:'extra'}])expect(()=>parseRouteDestination(value,now)).toThrow()
})
test('uses longitude first, no redirect, no caching; only returns route metrics',async()=>{
 const result=await requestRoadEstimate('http://127.0.0.1:5000',start,finish,async (url,options)=>{
  expect(String(url)).toBe('http://127.0.0.1:5000/route/v1/driving/-0.200000,5.600000;-0.220000,5.620000?overview=false&steps=false&alternatives=false&radiuses=100;100')
  expect(options?.redirect).toBe('error');expect(options?.cache).toBe('no-store')
  return Response.json({code:'Ok',routes:[{distance:3475,duration:482,geometry:'not exposed'}]})
 })
 expect(result).toEqual({distanceMeters:3475,durationSeconds:482})
})
test('unavailable, oversized, implausible and missing routes do not fabricate an estimate',async()=>{
 for(const reply of [
  ()=>Response.json({code:'NoRoute'}),
  ()=>Response.json({code:'Ok',routes:[{distance:2,duration:1}]}),
  ()=>new Response('a'.repeat(33_000)),
  ()=>new Response(null,{status:302,headers:{Location:'https://example.org'}}),
  ()=>Response.json({code:'Ok',routes:[{distance:1e14,duration:1e14}]}),
 ])expect(await requestRoadEstimate('http://127.0.0.1:5000',start,finish,async()=>reply())).toBeNull()
 expect(await requestRoadEstimate('http://127.0.0.1:5000',start,finish,async()=>{throw Error('offline')})).toBeNull()
})
