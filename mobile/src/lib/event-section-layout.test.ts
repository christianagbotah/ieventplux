import {expect,test} from 'bun:test'
import {eventSectionLayout} from './event-section-layout'
test('small homepage sections use full-width landscape cards; populated sections use rails',()=>{
 expect(eventSectionLayout(0)).toBe('empty')
 expect(eventSectionLayout(1)).toBe('landscape')
 expect(eventSectionLayout(2)).toBe('landscape')
 expect(eventSectionLayout(3)).toBe('rail')
 expect(eventSectionLayout(1000000)).toBe('rail')
})
