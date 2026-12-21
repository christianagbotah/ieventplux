import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/** Premium, native account hub with clear web-only advanced handoffs. */
import { useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Svg,{Path} from 'react-native-svg'
import { absoluteUrl } from '../api/client'
import { useSession } from '../store/session'
import { theme } from '../theme'
import { LabelPill, PremiumBackdrop, SectionHeading, TileGlyph, mobileDesign } from '../ui/PremiumUI'
import type { AccountScreenProps } from '../navigation'

type Glyph = 'ticket'|'event'|'organizer'|'store'|'scanner'|'settings'|'spark'|'message'|'meeting'
export default function AccountScreen({ navigation }: AccountScreenProps) {
 const styles=useAdaptiveStyles(baseStyles)
  const { user, memberships, signOut } = useSession()
  const [busy, setBusy] = useState(false)
  const initials = (user?.displayName || user?.email || 'U').trim().split(/\s+/).slice(0, 2).map(s => s[0]?.toUpperCase()).join('')
  const avatarUrl = user?.avatarUrl ? absoluteUrl(user.avatarUrl) : null
  const logout = async () => {
    if (busy) return
    setBusy(true)
    try {
      await signOut()
      navigation.reset({ index: 0, routes: [{ name: 'Discover' }] })
    } finally { setBusy(false) }
  }
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    <View style={styles.profile}>
      <PremiumBackdrop mode="midnight" />
      {user?.bannerUrl&&absoluteUrl(user.bannerUrl)?<><Image source={{uri:absoluteUrl(user.bannerUrl)!}} style={styles.banner} resizeMode="cover"/><View style={styles.bannerShade}/></>:null}
      <View style={styles.identity}>
        <View style={styles.avatar}>
          {avatarUrl ? <Image source={{uri:avatarUrl}} style={styles.avatarImage} accessibilityLabel="Profile photo"/> : <Text style={styles.initials}>{initials}</Text>}
        </View>
        <View style={styles.identityCopy}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={2}>{user?.displayName || 'iEventPlux member'}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit profile and branding" onPress={()=>navigation.navigate('EditProfile')} style={({pressed})=>[styles.editProfileIcon,pressed&&{opacity:.7}]}>
              <View style={styles.editIconSurface} pointerEvents="none">
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#e3fff4" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden>
                  <Path d="m16 3 5 5M4 15l-1 6 6-1L21 8a2.1 2.1 0 0 0-5-5L4 15Z"/>
                </Svg>
              </View>
            </Pressable>
          </View>
          <Text style={styles.email} numberOfLines={1}>{user?.email || user?.phone || 'Signed-in member'}</Text>
        </View>
      </View>
      <View style={styles.profileDivider}/>
      <View style={styles.profileBottom}>
        <View style={styles.orgMetric}>
          <View style={styles.metricBadge}><Text style={styles.metricValue}>{memberships.length.toLocaleString('en-US')}</Text></View>
          <Text style={styles.metricCaption}>{memberships.length===1?'Organization':'Organizations'}</Text>
        </View>
        {user?.emailVerifiedAt?<View style={styles.verifiedBadge} accessibilityLabel="Email verified"><Text style={styles.verifiedText}>✓ Email verified</Text></View>:user?.phoneVerifiedAt?<View style={styles.verifiedBadge} accessibilityLabel="Mobile number verified"><Text style={styles.verifiedText}>✓ Mobile verified</Text></View>:user?.email?<Pressable accessibilityRole="button" accessibilityLabel="Verify email address" onPress={()=>navigation.navigate('VerifyEmail')} style={({pressed})=>[styles.verifyAction,pressed&&{opacity:.7}]}><Text style={styles.verifyText}>Verify email ›</Text></Pressable>:null}
      </View>
    </View>

    <View style={styles.quickGrid}><QuickTile kind="event" title="Create & manage" detail="Events, organizations and stores" onPress={()=>navigation.navigate('CreateHub')}/><QuickTile kind="store" title="Seller Studio" detail="My stores and inventory" onPress={()=>navigation.navigate('SellerStudio')}/></View>
    <SectionHeading title="Your account"/>
    <View style={styles.quickGrid}>
      <QuickTile kind="ticket" title="My tickets" detail="Passes & QR codes" onPress={()=>navigation.navigate('MyTickets')}/>
      <QuickTile kind="message" title="Messages" detail="Private conversations" onPress={()=>navigation.navigate('DirectMessages')}/>
      <QuickTile kind="spark" title="Notifications" detail="Reminders & updates" onPress={()=>navigation.navigate('Notifications')}/>
      <QuickTile kind="organizer" title="Organizer Studio" detail="Create & manage" onPress={()=>navigation.navigate('OrganizerStudio')}/>
      <QuickTile kind="store" title="Local services" detail="Find help & register" onPress={()=>navigation.navigate('Services')}/>
      <QuickTile kind="scanner" title="Check-in" detail="Scan event passes" onPress={()=>navigation.navigate('Checkin')}/>
      <QuickTile kind="settings" title="Settings" detail="Notifications & devices" onPress={()=>navigation.navigate('AccountSettings')}/>
      <QuickTile kind="meeting" title="Group meetings" detail="Host & join meetings" onPress={()=>navigation.navigate('PersonalMeetings')}/>
    </View>

    <View style={styles.toolsSection}>
      <SectionHeading title="Settings & tools"/>
      <View style={styles.menu}>
        <MenuRow kind="store" title="My purchase requests" detail="Track requests and seller updates" onPress={()=>navigation.navigate('PurchaseRequests')}/><View style={styles.menuDivider}/>
        <MenuRow kind="store" title="Organization tools" detail="Choose an organization for finance, team & settings" onPress={()=>navigation.navigate('OrganizerStudio')}/>
        <View style={styles.menuDivider}/>
        <MenuRow kind="settings" title="Edit profile" detail="Photo, banner and personal information" onPress={()=>navigation.navigate('EditProfile')}/>
        <View style={styles.menuDivider}/><MenuRow kind="settings" title="Account settings" detail="Phone notifications and registered devices" onPress={()=>navigation.navigate('AccountSettings')}/>
      </View>
    </View>

    <Pressable style={({pressed})=>[styles.signOut,pressed&&{opacity:.7}]} disabled={busy} accessibilityRole="button" accessibilityLabel="Sign out of iEventPlux" onPress={()=>void logout()}>
      {busy ? <ActivityIndicator color={theme.colors.danger}/> : <Text style={styles.signOutText}>Sign out</Text>}
    </Pressable>
  </ScrollView>
}

function QuickTile({kind,title,detail,onPress}:{kind:Glyph;title:string;detail:string;onPress:()=>void}){
 const styles=useAdaptiveStyles(baseStyles)
  const {width,fontScale}=useWindowDimensions()
  return <Pressable style={({pressed})=>[styles.quickTile,(width<340||fontScale>1.25)&&styles.quickFull,pressed&&{opacity:.8,transform:[{scale:.985}]}]}
    accessibilityRole="button" accessibilityLabel={title} onPress={onPress}>
    <View style={styles.tileTop}><TileGlyph kind={kind} size={36}/><Text style={styles.quickArrow}>↗</Text></View>
    <Text style={styles.quickTitle}>{title}</Text>
    <Text style={styles.quickDetail}>{detail}</Text>
  </Pressable>
}
function MenuRow({kind,title,detail,onPress,web=false}:{kind:Glyph;title:string;detail:string;onPress:()=>void;web?:boolean}){
 const styles=useAdaptiveStyles(baseStyles)
  return <Pressable accessibilityRole="button" accessibilityLabel={title} style={({pressed})=>[styles.row,pressed&&{opacity:.7}]} onPress={onPress}>
    <TileGlyph kind={kind} size={36}/>
    <View style={styles.rowCopy}><Text style={styles.rowTitle}>{title}</Text><Text style={styles.rowDetail}>{detail}</Text></View>
    {web?<LabelPill label="WEB" tone="light"/>:null}
    <Text style={styles.rowChevron}>›</Text>
  </Pressable>
}

const baseStyles=StyleSheet.create({
  screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{paddingHorizontal:mobileDesign.layout.edge,paddingTop:8,paddingBottom:24},
  profile:{borderRadius:12,overflow:'hidden',padding:12,marginBottom:12,backgroundColor:mobileDesign.forestDeep},
  banner:{position:'absolute',width:'100%',height:'100%'},bannerShade:{position:'absolute',top:0,bottom:0,left:0,right:0,backgroundColor:'#071d2b99'},
  profileTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  kicker:{fontSize:10,letterSpacing:1.25,fontWeight:'600',color:'#c4f2e0'},
  profileSpark:{color:'#f3dab1',fontWeight:'600',fontSize:10,letterSpacing:.5},
  identity:{flexDirection:'row',alignItems:'center',gap:8},identityCopy:{flex:1,minWidth:0},nameRow:{flexDirection:'row',alignItems:'center',gap:4},editProfileIcon:{width:44,height:44,flexShrink:0,alignItems:'center',justifyContent:'center'},editIconSurface:{width:30,height:30,borderRadius:15,backgroundColor:'#ffffff20',alignItems:'center',justifyContent:'center'},
  avatar:{width:56,height:56,borderRadius:28,backgroundColor:'#d6f9e9',borderWidth:1,borderColor:'#ffffff99',alignItems:'center',justifyContent:'center',overflow:'hidden'},
  avatarImage:{width:'100%',height:'100%'},initials:{fontSize:22,fontWeight:'700',color:mobileDesign.emerald},
  greeting:{fontSize:10,fontWeight:'600',letterSpacing:1,color:'#b7e4da'},name:{flex:1,minWidth:0,color:'#fff',fontSize:19,fontWeight:'700',letterSpacing:-.5},
  email:{color:'#dfedea',fontSize:12,marginTop:0},
  profileDivider:{height:1,backgroundColor:'#ffffff35',marginVertical:8},
  profileBottom:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',columnGap:8,rowGap:4},orgMetric:{flexDirection:'row',alignItems:'center',flexShrink:1,gap:6},metricBadge:{minWidth:25,paddingHorizontal:7,paddingVertical:4,borderRadius:8,backgroundColor:'#ffffff26',alignItems:'center'},metricValue:{fontSize:12,fontWeight:'600',color:'#fff'},
  metricCaption:{fontSize:12,flexShrink:1,fontWeight:'600',color:'#e1f8ec'},verifiedBadge:{marginLeft:'auto',flexDirection:'row',alignItems:'center',paddingHorizontal:8,paddingVertical:5,borderRadius:9,backgroundColor:'#12543f',borderWidth:1,borderColor:'#6de6b255'},verifiedText:{fontSize:11,fontWeight:'700',color:'#c1f9d8'},verifyAction:{marginLeft:'auto',minHeight:44,justifyContent:'center',paddingHorizontal:6},verifyText:{color:'#ffe0a3',fontSize:12,fontWeight:'700'},
  brandPromise:{flex:1},profileArrow:{backgroundColor:'#ffffff1b',width:36,height:36,borderRadius:13,alignItems:'center',justifyContent:'center'},
  profileArrowText:{fontSize:19,color:'#e1f8ec'},
  quickGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'stretch',gap:8,marginBottom:10},
  quickTile:{width:'48.5%',padding:10,minHeight:100,backgroundColor:mobileDesign.white,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12},
  quickFull:{width:'100%'},
  tileTop:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',marginBottom:5},
  quickArrow:{fontSize:19,color:mobileDesign.emerald,fontWeight:'600'},
  quickTitle:{fontSize:15,lineHeight:20,fontWeight:'700',color:mobileDesign.ink,letterSpacing:-.35},
  quickDetail:{fontSize:12,marginTop:3,color:mobileDesign.inkMuted},
  toolsSection:{marginBottom:17},menu:{overflow:'hidden',backgroundColor:mobileDesign.white,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12},
  row:{flexDirection:'row',alignItems:'center',gap:8,padding:8,minHeight:48},rowCopy:{flex:1,minWidth:0},
  rowTitle:{fontSize:14,fontWeight:'600',color:mobileDesign.ink},rowDetail:{fontSize:11,lineHeight:17,color:mobileDesign.inkMuted,marginTop:4},
  rowChevron:{fontSize:23,fontWeight:'700',color:mobileDesign.inkSoft},menuDivider:{marginHorizontal:15,height:1,backgroundColor:mobileDesign.border},
  signOut:{marginTop:6,minHeight:44,borderWidth:1,borderColor:'#f1d1d1',backgroundColor:'#fff',borderRadius:17,alignItems:'center',justifyContent:'center'},
  signOutText:{fontSize:13,fontWeight:'600',color:'#b74643'},error:{color:theme.colors.danger,fontSize:12,marginBottom:10},
  footer:{fontSize:11,fontWeight:'600',textAlign:'center',color:mobileDesign.inkSoft,marginTop:25},
})
