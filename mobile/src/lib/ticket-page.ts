/** Preserve ordering while replacing duplicate rows with the latest response. */
export function appendTicketPage<T extends {id:string}>(existing:readonly T[],incoming:readonly T[]):T[]{
 const rows=new Map(existing.map(row=>[row.id,row]))
 for(const row of incoming)rows.set(row.id,row)
 return Array.from(rows.values())
}
