export const QR_ARTWORK_FRACTION=0.12
export function ticketArtworkPath(value?:string|null):string|null{
 return typeof value==='string'&&value.startsWith('/')&&!value.startsWith('//')&&!value.includes('\\')&&!/[\u0000-\u0020]/.test(value)?value:null
}
