import {ServiceDiscoveryMapClient} from './ServiceDiscoveryMapClient'
export default async function Page({searchParams}:{searchParams:Promise<{areaId?:string;category?:string;radiusKm?:string}>}){
 const {areaId='',category='',radiusKm='25'}=await searchParams
 if(typeof areaId!=='string'||!(/^[A-Za-z0-9_-]{1,100}$/).test(areaId)||typeof category!=='string'||category.length>100||!['5','10','25'].includes(radiusKm))return <p>Invalid community search.</p>
 return <ServiceDiscoveryMapClient areaId={areaId} category={category} radiusKm={radiusKm}/>
}
