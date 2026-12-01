import {parseDeparture,planDeparture} from '../../../src/server/transport-departure-policy'
export function departurePreview(date:string,seats:string,route:{id:string;state:string;departureMinute:number;operatingDays:number[];estimatedMinutes:number}|undefined,vehicle:{id:string;state:string;passengerSeats:number}|undefined,now=new Date()){
 if(!route||!vehicle||!date||!seats)return {slot:null,error:''}
 try{
  if(!/^\d{1,3}$/.test(seats))throw Error('Enter a whole number of seats.')
  const input=parseDeparture({routeId:route.id,vehicleId:vehicle.id,date,allocatedSeats:Number(seats)},now)
  return {slot:planDeparture(input,route,vehicle,now),error:''}
 }catch(e){return {slot:null,error:e instanceof Error?e.message:'Invalid allocation.'}}
}
