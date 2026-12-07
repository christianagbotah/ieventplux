export type ManagementPages={orders:number;attendees:number}
export function managementPages(current:ManagementPages,section:keyof ManagementPages,page:number):ManagementPages{
 if(!Number.isSafeInteger(page)||page<1)throw Error('Invalid event page.')
 return {...current,[section]:page}
}
export function verifyManagementPage(value:{items:unknown[];page:number;pageSize:number;total:number},requested:number){
 if(value.page!==requested||value.pageSize!==25||!Array.isArray(value.items)||value.items.length>25||!Number.isSafeInteger(value.total)||value.total<0)throw Error('Event page not confirmed. Refresh to continue.')
}
