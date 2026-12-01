export type SessionSummary={device:string;current:boolean;createdAt:string;lastSeenAt:string;expiresAt:string}
export type SessionOverview={items:SessionSummary[];total:number;hasMore:boolean}
export function sessionDeviceLabel(agent:string|null){
 const s=(agent??'').slice(0,512)
 const device=/Android/i.test(s)?'Android':/iPhone|iPad|iPod/i.test(s)?'iOS':/Windows/i.test(s)?'Windows':/Macintosh|Mac OS/i.test(s)?'macOS':/Linux/i.test(s)?'Linux':'Unknown device'
 const browser=/Edg(?:e|A|iOS)?\//i.test(s)?'Edge':/OPR\//i.test(s)?'Opera':/Firefox|FxiOS/i.test(s)?'Firefox':/Chrome|CriOS/i.test(s)?'Chrome':/Safari/i.test(s)?'Safari':null
 return browser?device+' · '+browser:device
}
export function sessionSummary(row:{id:string;userAgent:string|null;createdAt:Date;lastSeenAt:Date;expiresAt:Date},current:string):SessionSummary{
 return {device:sessionDeviceLabel(row.userAgent),current:row.id===current,createdAt:row.createdAt.toISOString(),lastSeenAt:row.lastSeenAt.toISOString(),expiresAt:row.expiresAt.toISOString()}
}
