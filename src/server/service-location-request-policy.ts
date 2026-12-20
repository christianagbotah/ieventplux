import {GHANA_REGIONS} from './service-area-catalogue-policy'
import {coarseGhanaPin} from './service-location-catalogue'
export function parseLocalityRequest(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid locality')
 const x=raw as Record<string,unknown>
 if(Object.keys(x).length!==5||!['name','region','latitude','longitude','attested'].every(k=>Object.prototype.hasOwnProperty.call(x,k)))throw new Error('Unexpected fields')
 const name=typeof x.name==='string'?x.name.trim().replace(/ +/g,' '):''
 if(name.length<2||name.length>100||!/^\p{L}[\p{L}\p{M}\p{N} .’'()-]*$/u.test(name)||!GHANA_REGIONS.some(r=>r===x.region)||x.attested!==true)throw new Error('Public locality required')
 const pin=x.latitude===null&&x.longitude===null?null:coarseGhanaPin({latitude:x.latitude,longitude:x.longitude})
 return {name,region:x.region as string,normalizedName:name.normalize('NFKC').toLowerCase(),latitude:pin?.latitude??null,longitude:pin?.longitude??null}
}
