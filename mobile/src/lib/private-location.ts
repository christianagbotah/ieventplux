export type PrecisePoint={latitude:number;longitude:number;accuracy:number;capturedAt:number}
export type PrivateLocationLease={sessionId:string;expiresAt:string}
export type PrivateLocationLandmark={name:string;latitude:number;longitude:number}
export type PrivateLocationView={point:PrecisePoint|null;expiresAt:string|null;landmarks?:PrivateLocationLandmark[]}
export type PrivateLocationAction={action:'START';consent:true;point:PrecisePoint}|{action:'HEARTBEAT';sessionId:string;point:PrecisePoint}|{action:'STOP';sessionId:string}
export const privateLocationTTL=60_000,privateLocationMax=15*60_000
export function freshPrivatePoint(value:PrivateLocationView|null,now:number){return value?.point&&value.expiresAt&&Date.parse(value.expiresAt)>now&&value.point.capturedAt<=now+5000&&now-value.point.capturedAt<=90_000?value.point:null}
export function privateMapUrl(point:PrecisePoint){return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(point.latitude+','+point.longitude)}
