/** Do not request or install media credentials after room/account/admission change. */
export async function guardedMeetingJoin<T>(isCurrent:()=>boolean,permission:()=>Promise<void>,token:()=>Promise<T>):Promise<T|undefined>{
 if(!isCurrent())return undefined
 await permission()
 if(!isCurrent())return undefined
 const result=await token()
 return isCurrent()?result:undefined
}
