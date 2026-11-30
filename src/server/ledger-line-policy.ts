export type LedgerDirection='DEBIT'|'CREDIT'
export type LedgerLine={accountId:string;direction:LedgerDirection;amountMinor:number}
/** Ignore legacy zero lines but reject negative, fractional, nonfinite and
 * overflowing PostgreSQL Int values. Never allow a zero-value journal. */
export function validateJournalAmounts(lines:readonly {direction:string;amountMinor:number}[]){
 let debit=0,credit=0
 for(const line of lines){
  if(!['DEBIT','CREDIT'].includes(line.direction)||!Number.isSafeInteger(line.amountMinor)||line.amountMinor<0||line.amountMinor>2147483647)throw new Error('Invalid journal line.')
  if(line.direction==='DEBIT')debit+=line.amountMinor;else credit+=line.amountMinor
 }
 if(!Number.isSafeInteger(debit)||!Number.isSafeInteger(credit)||debit<=0||debit!==credit)throw new Error('Journal must have equal positive debit and credit amounts.')
}
export function journalLineIdentity(lines:readonly LedgerLine[]){
 return JSON.stringify(lines.filter(l=>l.amountMinor>0).map(l=>[l.accountId,l.direction,l.amountMinor]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))))
}
