import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('./services/events.ts',import.meta.url),'utf8')
test('public discovery always constrains events to active nondeleted organizations',()=>{
 const base=source.split('export const PUBLIC_EVENT_WHERE = {')[1]?.split('\n}')[0]??''
 expect(base).toContain("visibility: 'PUBLIC'")
 expect(base).toContain('deletedAt: null')
 expect(base).toContain("org: { status: 'ACTIVE', deletedAt: null }")
 expect(source).toContain('const where: Record<string, unknown> = { ...PUBLIC_EVENT_WHERE }')
})
test('sponsored campaigns are filtered before the bounded catalogue query',()=>{
 const sponsored=source.split('export async function sponsoredEvents')[1]??''
 expect(sponsored).toContain("event: { ...PUBLIC_EVENT_WHERE, status: { in: ['PUBLISHED', 'LIVE', 'POSTPONED'] } }")
 expect(sponsored).toContain('if(!PAID_PROMOTIONS_CERTIFIED)return []')
 expect(sponsored).toContain('!c.event.deletedAt')
 expect(sponsored).toContain('seen.add(c.eventId)')
})
