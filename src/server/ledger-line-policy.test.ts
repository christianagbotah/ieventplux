import {expect,test} from 'bun:test'
import {validateJournalAmounts,journalLineIdentity} from './ledger-line-policy'
const lines=[{accountId:'cash',direction:'DEBIT' as const,amountMinor:500},{accountId:'payable',direction:'CREDIT' as const,amountMinor:500}]
test('balanced positive integer journal; reject invalid values even when totals cancel',()=>{
 expect(()=>validateJournalAmounts(lines)).not.toThrow()
 for(const n of [-1,0,1.5,NaN,Infinity,2147483648])expect(()=>validateJournalAmounts(lines.map(l=>({...l,amountMinor:n})))).toThrow()
 expect(()=>validateJournalAmounts([{direction:'OTHER',amountMinor:500},...lines])).toThrow()
 expect(()=>validateJournalAmounts([lines[0]])).toThrow()
})
test('identity uses exact accounts, directions and amounts independently of row order',()=>{
 expect(journalLineIdentity(lines)).toBe(journalLineIdentity([...lines].reverse()))
 expect(journalLineIdentity(lines)).not.toBe(journalLineIdentity(lines.map(l=>({...l,amountMinor:501}))))
 expect(journalLineIdentity(lines)).not.toBe(journalLineIdentity(lines.map(l=>({...l,accountId:'other'}))))
 expect(journalLineIdentity([...lines,{accountId:'old-zero',direction:'CREDIT',amountMinor:0}])).toBe(journalLineIdentity(lines))
})
