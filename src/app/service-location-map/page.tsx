import {COUNTRIES} from '@/portal/lib/venue-countries'
import {ServiceLocationMapClient} from './ServiceLocationMapClient'

export default async function ServiceLocationMapPage({searchParams}:{searchParams:Promise<{country?:string|string[]}>}){
 const {country}=await searchParams
 const selected=typeof country==='string'&&COUNTRIES.some(c=>c.code===country)?country:'GH'
 return <ServiceLocationMapClient country={selected}/>
}
