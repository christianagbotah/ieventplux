import {test,expect} from 'bun:test'
import {jobSearchFilter} from './job-search-policy'
test('vacancy query narrows title, city and employer with bounded literal matching',()=>{
 expect(jobSearchFilter(null)).toEqual({})
 expect(jobSearchFilter('  Ac ')).toEqual({OR:[{title:{contains:'Ac',mode:'insensitive'}},{city:{contains:'Ac',mode:'insensitive'}},{org:{name:{contains:'Ac',mode:'insensitive'}}}]})
 expect(jobSearchFilter('%_')).toEqual({OR:[{title:{contains:'\\%\\_',mode:'insensitive'}},{city:{contains:'\\%\\_',mode:'insensitive'}},{org:{name:{contains:'\\%\\_',mode:'insensitive'}}}]})
 expect(()=>jobSearchFilter('a'.repeat(81))).toThrow()
})
