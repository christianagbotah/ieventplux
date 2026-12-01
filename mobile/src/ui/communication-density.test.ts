import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('chat settings are collapsible without removing safety, consent or report controls',()=>{
 const s=read('screens/DirectMessagesScreen.tsx')
 for(const text of ['showChatSettings','accessibilityState={{expanded:showChatSettings}}',"setSafetyTarget('mute')","setSafetyTarget('block')",'Share chat activity','submitReport','Report message','api.directMessages.mutate','retryPanel','ChatVoiceRecorder','ChatVoicePlayer','DirectCallControls'])expect(s).toContain(text)
 expect(s).toContain('minHeight:44,padding:8')
 expect(s).toContain('keyboardShouldPersistTaps="handled"')
 expect(s).toContain("returnTo:'DirectMessages'")
})
test('notification styling preserves real acknowledgement and navigation',()=>{
 const s=read('screens/NotificationsScreen.tsx')
 for(const text of ['TileGlyph','unread:{backgroundColor:mobileDesign.mintSoft}','api.notifications.mark(row.id,user.id)','api.notifications.markAll(user.id)','if(!result.ok)','alertDestination(row?.link)','subscribeActivity','FeedbackDialog',"returnTo:'Notifications'"])expect(s).toContain(text)
})
test('sign-in returns to communication inboxes and call invite controls retain safety and 44dp targets',()=>{
 const login=read('screens/LoginScreen.tsx'),calls=read('components/DirectCallControls.tsx')
 expect(login).toContain("case 'DirectMessages': navigation.replace('DirectMessages')")
 expect(login).toContain("case 'Notifications': navigation.replace('Notifications')")
 for(const text of ['minHeight:44','callStatusFresh','media connection unavailable','Media is not connected.','expectedUserId:userId','locked||!remaining'])expect(calls).toContain(text)
})
