/** The server cursor must identify the last row of the page it returned. */
export function nextOrderCursor(page:{items:{id:string}[];hasMore?:boolean;nextCursor?:string|null},before:string|null):string|null{
 if(!Array.isArray(page.items))throw Error('Order history unavailable.')
 if(typeof page.hasMore!=='boolean'){if(before)throw Error('Older order page not confirmed.');return null}
 if(!page.hasMore)return null
 const next=page.nextCursor
 if(typeof next!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(next)||next===before||page.items[page.items.length-1]?.id!==next)throw Error('Order history changed. Refresh to continue.')
 return next
}
