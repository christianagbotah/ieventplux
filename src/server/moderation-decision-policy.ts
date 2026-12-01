/** Only present/accept actions whose target-specific effect is implemented. */
export function moderationActions(target:string,status:string):string[]{
 if(!['OPEN','REVIEWING'].includes(status)||target==='JOB_LISTING')return []
 const actions=['DISMISS']
 if(status==='OPEN')actions.push('REVIEWING')
 if(['EVENT','COMMENT','BROADCAST','DIRECT_MESSAGE'].includes(target))actions.push('REMOVE_CONTENT')
 if(['USER','DIRECT_MESSAGE'].includes(target))actions.push('SUSPEND_USER')
 return actions
}
export function moderationStatus(action:string):string{
 if(action==='DISMISS')return 'DISMISSED'
 if(action==='REVIEWING')return 'REVIEWING'
 if(action==='REMOVE_CONTENT'||action==='SUSPEND_USER')return 'ACTIONED'
 throw Error('Unknown moderation decision.')
}
