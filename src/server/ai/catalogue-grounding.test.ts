import {expect,test} from 'bun:test'
import {validatedCatalogueFilters,catalogueResultSummary} from './catalogue-grounding'
const categories=[{slug:'music'}],cities=['Accra','Kumasi',null]
test('accept only known city, category and supported enums; reject malformed filters',()=>{
 expect(validatedCatalogueFilters({city:'accra',category:'music',price:'FREE'},categories,cities)).toEqual({city:'Accra',category:'music',price:'FREE',mode:undefined,when:undefined,keywords:undefined})
 for(const f of [null,[],{}, {city:'invented',price:'FREE'},{category:'unknown'},{price:'CHEAP'},{mode:'SECRET'},{when:'YESTERDAY'},{keywords:42},{city:{name:'Accra'}}])expect(validatedCatalogueFilters(f,categories,cities)).toBeNull()
})
test('summaries describe actual result counts and distinguish non-model fallback',()=>{
 expect(catalogueResultSummary(0,'AI')).toContain('No matching public events')
 expect(catalogueResultSummary(1,'AI')).toContain('1 matching public event in')
 expect(catalogueResultSummary(7,'CATALOGUE')).toContain('7 matching public events')
 expect(catalogueResultSummary(7,'CATALOGUE')).toContain('without model interpretation')
})
