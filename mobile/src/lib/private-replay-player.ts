/** Shared web/native URL and response validation. Signed URLs stay in memory. */
export type ReplayPlayerGrant={delivery:'PRIVATE_CERTIFICATION';expiresAt:string;iframeUrl:string;hlsUrl:string}
const hostPattern=/^customer-[a-z0-9]{6,64}\.cloudflarestream\.com$/
const tokenPattern=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
export function privateReplayUrls(host:string,token:string){
 if(!hostPattern.test(host)||token.length>8192||!tokenPattern.test(token))throw Error('Invalid private replay player identity.')
 const base='https://'+host+'/'+token
 return {iframeUrl:base+'/iframe',hlsUrl:base+'/manifest/video.m3u8'}
}
export function validReplayPlayerGrant(value:unknown,now=Date.now()):value is ReplayPlayerGrant{
 if(!value||typeof value!=='object'||Array.isArray(value))return false
 const r=value as Partial<ReplayPlayerGrant>
 if(r.delivery!=='PRIVATE_CERTIFICATION'||typeof r.expiresAt!=='string'||typeof r.iframeUrl!=='string'||typeof r.hlsUrl!=='string'||r.iframeUrl.length>8500||r.hlsUrl.length>8500)return false
 const exp=Date.parse(r.expiresAt)
 if(!Number.isFinite(exp)||exp<=now||exp>now+120000)return false
 try{
  const u=new URL(r.iframeUrl),parts=u.pathname.split('/')
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||parts.length!==3||parts[2]!=='iframe')return false
  const expected=privateReplayUrls(u.hostname,parts[1]??'')
  return expected.iframeUrl===r.iframeUrl&&expected.hlsUrl===r.hlsUrl
 }catch{return false}
}
