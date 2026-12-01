export {parseDeparture,planDeparture} from '../../mobile/src/lib/departure-policy'

// Keep all supported upcoming allocations visible even after history grows.
// Use the same cutoff for both disjoint scopes.
export const DEPARTURE_INVENTORY_LIMIT=100
export function departureInventoryScopes(providerId:string,now:Date){
 const ownerScope={route:{providerId},vehicle:{providerId}}
 return {
  upcoming:{...ownerScope,state:'DRAFT',departureAt:{gte:now}},
  history:{...ownerScope,OR:[{state:{not:'DRAFT'}},{departureAt:{lt:now}}]},
 }
}
