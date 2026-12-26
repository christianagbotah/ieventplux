import {expect,test} from 'bun:test'
import {adaptiveColor,appearancePreference,prefersDark,supportsDarkSurface,darkSurface} from './appearance-policy'
test('appearance preference follows system and safely defaults for corrupt values',()=>{
 expect(appearancePreference('invalid')).toBe('system')
 expect(prefersDark('system','dark')).toBe(true)
 expect(prefersDark('light','dark')).toBe(false)
 expect(prefersDark('dark','light')).toBe(true)
})
test('only converted routes enable dark chrome and preserve white text and brand fills',()=>{
 expect(supportsDarkSurface('Discover')).toBe(true)
 expect(supportsDarkSurface('AccountSettings')).toBe(true)
 expect(supportsDarkSurface('MarketplaceStore')).toBe(true)
 expect(supportsDarkSurface('Services')).toBe(true)
 expect(supportsDarkSurface('ServiceEnquiries')).toBe(true)
 expect(supportsDarkSurface('Marketplace')).toBe(true)
 expect(adaptiveColor('color','#16382f')).toBe(darkSurface.text)
 expect(adaptiveColor('backgroundColor','#d5f1e4')).toBe(darkSurface.soft)
 expect(adaptiveColor('backgroundColor','#fff')).toBe(darkSurface.card)
 expect(adaptiveColor('color','#fff')).toBe('#fff')
 expect(adaptiveColor('backgroundColor','#087a6d')).toBe('#087a6d')
 expect(adaptiveColor('color','#087a6d')).toBe(darkSurface.accent)
 expect(adaptiveColor('color','#142231')).toBe(darkSurface.text)
})

test('event cards, nested agenda, engagement controls and feedback use dark surfaces',()=>{
 for(const value of ['#fff','#ffffff'])expect(adaptiveColor('backgroundColor',value)).toBe(darkSurface.card)
 for(const value of ['#f5f7fa','#f0f3f6','#eef1f7'])expect(adaptiveColor('backgroundColor',value)).toBe(darkSurface.canvas)
 for(const value of ['#e7f5f0','#e9f7f2'])expect(adaptiveColor('backgroundColor',value)).toBe(darkSurface.soft)
 for(const value of ['#162333','#142231'])expect(adaptiveColor('color',value)).toBe(darkSurface.text)
 for(const value of ['#59697b','#5c6d7e'])expect(adaptiveColor('color',value)).toBe(darkSurface.muted)
 expect(adaptiveColor('backgroundColor','#d2e9e0')).toBe(darkSurface.border)
 expect(adaptiveColor('color','#9c332a')).toBe('#ffb4ae')
 expect(adaptiveColor('backgroundColor','#087a6d')).toBe('#087a6d')
 expect(adaptiveColor('color','#fff')).toBe('#fff')
})

test('community inputs keep their light surface and map the full color pair in dark mode',()=>{
 expect(adaptiveColor('backgroundColor','#f8fafb')).toBe(darkSurface.canvas)
 expect(adaptiveColor('color','#162333')).toBe(darkSurface.text)
 expect(adaptiveColor('color','#59697b')).toBe(darkSurface.muted)
})
