/** Native event management remains native. Only explicitly named advanced
 * workspace sections use an external browser, with the selected org carried. */
export function organizerWebLinks(orgId:string,role:string){
 if(!orgId)return []
 const tab=(key:string,label:string)=>({key,label,path:'/organizer?tab='+key+'&orgId='+encodeURIComponent(orgId)})
 const links=[]
 if(['OWNER','ADMIN','FINANCE','ANALYST'].includes(role))links.push(tab('finance','Finance & settlement'))
 if(['OWNER','ADMIN'].includes(role))links.push(tab('team','Team'),tab('billing','Subscription'),tab('settings','Organization settings'))
 return links
}
