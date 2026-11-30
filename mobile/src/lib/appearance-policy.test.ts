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
 expect(supportsDarkSurface('MarketplaceStore')).toBe(false)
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
