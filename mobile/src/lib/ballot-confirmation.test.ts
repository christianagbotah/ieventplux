import {expect,test} from 'bun:test'
import {ballotConfirmed} from './ballot-confirmation'
const choice={competitionId:'contest',categoryId:'category',nomineeId:'nominee'}
test('only the exact accepted ballot receives success feedback',()=>{
 expect(ballotConfirmed({...choice,accepted:true},choice)).toBe(true)
 for(const patch of [{accepted:false},{accepted:1},{competitionId:'other'},{categoryId:'other'},{nomineeId:'other'}])expect(ballotConfirmed({...choice,accepted:true,...patch},choice)).toBe(false)
 expect(ballotConfirmed({},choice)).toBe(false)
})
