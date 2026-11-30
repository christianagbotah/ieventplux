/** Layout of a bounded homepage preview, not the total catalogue size. */
export function eventSectionLayout(count:number):'empty'|'landscape'|'rail'{
 return count<=0?'empty':count<=2?'landscape':'rail'
}
