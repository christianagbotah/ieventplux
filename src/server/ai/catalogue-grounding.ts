type Category={slug:string}
export function validatedCatalogueFilters(raw:unknown,categories:readonly Category[],cities:readonly (string|null)[]){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const f=raw as Record<string,unknown>
 const enumValue=(value:unknown,values:readonly string[])=>typeof value==='string'&&values.includes(value)?value:undefined
 const category=enumValue(f.category,categories.map(c=>c.slug))
 const city=typeof f.city==='string'?cities.find(c=>c&&c.toLowerCase()===String(f.city).trim().toLowerCase())??undefined:undefined
 const mode=enumValue(f.mode,['PHYSICAL','VIRTUAL','HYBRID']) as 'PHYSICAL'|'VIRTUAL'|'HYBRID'|undefined
 const price=enumValue(f.price,['FREE','PAID']) as 'FREE'|'PAID'|undefined
 const when=enumValue(f.when,['TODAY','THIS_WEEK','THIS_WEEKEND']) as 'TODAY'|'THIS_WEEK'|'THIS_WEEKEND'|undefined
 const keywords=typeof f.keywords==='string'?f.keywords.trim().slice(0,60).replace(/[<>\u0000-\u001f]/g,'').trim()||undefined:undefined
 // Invalid nonempty filter values must never silently broaden a model query.
 for(const [key,value] of Object.entries({category,city,mode,price,when,keywords}))if(f[key]!=null&&!value)return null
 if(!category&&!city&&!mode&&!price&&!when&&!keywords)return null
 return {category,city,mode,price,when,keywords}
}
export function catalogueResultSummary(total:number,source:'AI'|'CATALOGUE'){
 const result=total===0?'No matching public events were found. Try another city, date or keyword.':'Found '+total+' matching public event'+(total===1?'':'s')+' in the catalogue.'
 return result+(source==='CATALOGUE'?' Using catalogue filters without model interpretation.':' Search filters were interpreted by AI; results are from the current catalogue.')
}
