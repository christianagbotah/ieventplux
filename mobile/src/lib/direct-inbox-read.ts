export function inboxReadPath(owner:string,query:Record<string,string>){
 return '/direct-messages?'+new URLSearchParams({...query,expectedUserId:owner}).toString()
}
export function shouldClearDirectRead(status:number|undefined){
 return status===401||status===403||status===404||status===409
}
export function inboxRefreshPage(selected:number,requested?:number){
 const page=requested??selected
 return Number.isSafeInteger(page)&&page>=1&&page<=1000?page:1
}
