import {test,expect} from 'bun:test'
import {validatedRecommendations,type NativeRecommendationResult} from './native-recommendations'
const result={items:[{id:'a',title:'A',startsAt:'2026-12-05T10:00:00Z'}],reasons:{},personalized:false,source:'CATALOGUE'} as NativeRecommendationResult
test('general native suggestions never accept personalized labels without consent',()=>{
 expect(validatedRecommendations(result,false)).toEqual(result)
 const personalized={...result,personalized:true,reasons:{a:'Matches a category in your selected history.'}}
 expect(validatedRecommendations(personalized,false)).toBeNull()
 expect(validatedRecommendations(personalized,true)).toEqual(personalized)
 expect(validatedRecommendations({...result,source:'AI'},true)).toBeNull()
 expect(validatedRecommendations({...result,reasons:{a:'Unexpected'}},true)).toBeNull()
 expect(validatedRecommendations({...personalized,reasons:{other:'Unknown'}},true)).toBeNull()
 expect(validatedRecommendations({...result,items:[...result.items,...result.items]},false)).toBeNull()
})
