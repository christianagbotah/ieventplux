import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {navigationSection} from '../lib/main-tabs'
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('account settings is a separate native, account-scoped workspace with real device controls',()=>{
 const s=read('screens/AccountSettingsScreen.tsx')
 for(const v of ['key={user.id}','PushSettings','PushDeviceManager',"returnTo:'AccountSettings'","navigation.navigate('VerifyEmail')","navigation.navigate('EditProfile')"])expect(s).toContain(v)
 expect(read('screens/AccountScreen.tsx')).toContain("navigation.navigate('AccountSettings')")
 expect(read('screens/LoginScreen.tsx')).toContain("case 'AccountSettings': navigation.replace('AccountSettings')")
 expect(navigationSection('AccountSettings')).toBe('Account')
 expect(s).not.toContain('WebView')
})
test('shared forms and dialogs preserve minimum touch targets and scrolling',()=>{
 expect(read('ui/StudioForm.tsx')).toContain('minHeight:44')
 const confirm=read('components/ActionDialog.tsx')
 for(const v of ['minHeight:48','ScrollView','fontScale>=1.3','if(!busy)onDismiss()'])expect(confirm).toContain(v)
 const feedback=read('components/FeedbackDialog.tsx')
 for(const v of ['minHeight:44','ScrollView','feedbackDismissMs','announceForAccessibility','reduceMotion'])expect(feedback).toContain(v)
})
