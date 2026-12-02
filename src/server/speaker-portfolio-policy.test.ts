import {expect,test} from 'bun:test'
import {speakerLink,speakerPortfolioPayload,publicSpeaker} from './speaker-portfolio-policy'
test('optional professional profile and safe links',()=>{
 const result=speakerPortfolioPayload({professionalTitle:'Leadership coach',affiliation:'Demo studio',websiteUrl:'https://example.com/profile'})
 expect(result.professionalTitle).toBe('Leadership coach')
 expect(result.affiliation).toBe('Demo studio')
 expect(result.websiteUrl).toBe('https://example.com/profile')
})
test('untrusted link syntax rejected',()=>{
 for(const url of ['javascript:alert(1)','http://example.com','https://user:password@example.com','https://127.0.0.1','https://localhost','https://example.com:123','https://example.com/a b'])expect(()=>speakerLink(url)).toThrow()
})
test('contacts default to null; revocation redacts stored details',()=>{
 expect(speakerPortfolioPayload({contactEmail:'demo@example.invalid'}).contactEmail).toBeNull()
 expect(publicSpeaker({id:'a',contactConsent:false,contactEmail:'demo@example.invalid',contactPhone:'0000000000'})).toEqual({id:'a',contactEmail:null,contactPhone:null})
 expect(publicSpeaker(speakerPortfolioPayload({contactConsent:true,contactEmail:'demo@example.invalid'})).contactEmail).toBe('demo@example.invalid')
 expect(()=>speakerPortfolioPayload({contactConsent:true,contactEmail:'invalid'})).toThrow()
 expect(()=>speakerPortfolioPayload({contactConsent:true,contactPhone:'invalid'})).toThrow()
})
