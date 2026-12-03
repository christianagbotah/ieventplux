/** Conservative reservations, not provider metering or a customer invoice. */
export function reserveStreamUsage(minutes:unknown,capacity:unknown,limitMinutes:unknown,limitViewerMinutes:unknown,usedMinutes:unknown,usedViewerMinutes:unknown){
 const values=[minutes,capacity,limitMinutes,limitViewerMinutes,usedMinutes,usedViewerMinutes]
 if(values.some(v=>typeof v!=='number'||!Number.isSafeInteger(v)||v<0))throw Error('Explicit integer stream limits required.')
 const [m,c,l,v,u,w]=values as number[]
 if(m<1||m>240||c<50||c>20000||l<1||v<1||u>l||w>v||m>l-u||m*c>v-w)throw Error('Streaming reservation exceeds approved budget.')
 return {reservedMinutes:m,reservedViewerMinutes:m*c}
}
