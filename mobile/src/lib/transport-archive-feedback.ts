export function archiveFeedback(kind:'vehicle'|'route',id:string,result:{id?:unknown;state?:unknown;cancelledDepartures?:unknown;endedAssignments?:unknown}){
 const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
 if(result.id!==id||result.state!=='ARCHIVED'||!count(result.cancelledDepartures)||(kind==='vehicle'&&!count(result.endedAssignments)))throw Error('Archive not confirmed. Refresh the inventory.')
 return (kind==='vehicle'?'Vehicle':'Route')+' archived. '+result.cancelledDepartures+' departure allocation(s) cancelled.'+(kind==='vehicle'?' '+result.endedAssignments+' driver invitation(s) or assignment(s) ended.':'')
}
