import {expect,test} from 'bun:test'
import {reelReactionInput,lovedReels,publicReelWhere} from './reel-reaction-policy'
test('explicit desired state and legacy Love retries are idempotent inputs',()=>{
 const body={targetType:'MEDIA',targetId:'clip',kind:'HEART'}
 expect(reelReactionInput(body)).toEqual({targetId:'clip',active:true})
 expect(reelReactionInput({...body,active:false})).toEqual({targetId:'clip',active:false})
 for(const patch of [{active:'false'},{targetType:'COMMENT'},{targetId:''},{targetId:123},{kind:'FIRE'}])expect(reelReactionInput({...body,...patch})).toBeNull()
})
test('only eligible clips and the current account heart rows are represented',()=>{
 expect(publicReelWhere.status).toBe('READY')
 expect(publicReelWhere.event.visibility).toBe('PUBLIC')
 expect(publicReelWhere.org.status).toBe('ACTIVE')
 expect([...lovedReels([{targetId:'a',kind:'HEART'},{targetId:'a',kind:'HEART'},{targetId:'b',kind:'LIKE'}])]).toEqual(['a'])
})
