export type CommunityMapPoint={latitude:number;longitude:number}
export type CommunityMapGroup=CommunityMapPoint&{name:string;categories:string[];count:number;available:number}
export type CommunityMapData={anchor:CommunityMapPoint&{name:string};groups:CommunityMapGroup[]}
export function coarseCommunityPoint(point:CommunityMapPoint):CommunityMapPoint{
 return {latitude:Math.round(point.latitude*100)/100,longitude:Math.round(point.longitude*100)/100}
}
export function communityMarker(categories:string[]):string{
 if(categories.length!==1)return '●'
 const category=categories[0]||''
 if(/MOTORCYCLE|TRICYCLE/.test(category))return '🏍'
 if(/TAXI|BUS|TROTRO|TRANSPORT/.test(category))return '🚗'
 if(/DELIVERY|DISPATCH/.test(category))return '📦'
 if(/WATER|PLUMB/.test(category))return '💧'
 if(/ELECTR/.test(category))return '⚡'
 return '🔧'
}
export function addCommunityGroup(groups:Map<string,CommunityMapGroup>,area:CommunityMapPoint&{id:string;name:string},category:string,available:boolean){
 const group=groups.get(area.id)||{...coarseCommunityPoint(area),name:area.name,categories:[],count:0,available:0}
 if(!group.categories.includes(category))group.categories.push(category)
 group.count++;if(available)group.available++
 groups.set(area.id,group)
}

/** Only a coarse range between public community centres. Older APIs may omit it. */
export function communityDistanceLabel(band:unknown):string|null{
 if(typeof band!=='number'||!Number.isInteger(band)||band<0||band>25)return null
 if(band===0)return 'Same community'
 if(band%2!==0&&band!==5&&band!==25)return null
 const lower=Math.floor((band-1)/2)*2
 return 'Approx. '+lower+'–'+band+' km between community centres'
}

export const nearbyModes=[{value:'ALL',label:'All eligible providers'},{value:'AVAILABLE',label:'Available now'},{value:'CURRENT',label:'Sharing current community'}] as const
export type NearbyMode=typeof nearbyModes[number]['value']
export function parseNearbyMode(value:unknown):NearbyMode|null{
 if(value===null||value===undefined)return 'ALL'
 return nearbyModes.find(m=>m.value===value)?.value??null
}
export function matchesNearbyMode(mode:NearbyMode,availability:string,locationMode:string){
 return mode==='ALL'||availability==='AVAILABLE'&&(mode==='AVAILABLE'||locationMode==='CURRENT_COMMUNITY')
}
export function nearbyModeEmpty(mode:NearbyMode){
 return mode==='CURRENT'?'No available providers are currently sharing a community here. Try Available now or choose another radius.':mode==='AVAILABLE'?'No recently confirmed available providers here. Try All eligible providers or choose another radius.':'No eligible providers near this community yet.'
}
