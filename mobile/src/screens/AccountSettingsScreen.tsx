import {useAdaptiveStyles,useAppearance} from '../ui/AppearanceProvider'
import {ScrollView,Text,View,StyleSheet,Pressable,Platform} from 'react-native'
import Constants from 'expo-constants'
import {installedBuildIdentity} from '../lib/installed-build-identity'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {useSession} from '../store/session'
import {PremiumButton,SectionHeading,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import PushSettings from '../components/PushSettings'
import AccountSessionOverview from '../components/AccountSessionOverview'
import SignInContactSettings from '../components/SignInContactSettings'
import PushDeviceManager from '../components/PushDeviceManager'

type Props=NativeStackScreenProps<RootStackParamList,'AccountSettings'>
export default function AccountSettingsScreen({navigation}:Props){
 const styles=useAdaptiveStyles(baseStyles)
 const {status,user,refresh}=useSession()
 const {preference,ready,setPreference}=useAppearance()
 const build=installedBuildIdentity(Constants.expoConfig?.version,Platform.OS==='android'?Constants.expoConfig?.extra?.androidBuildRevision:null)

 return <ScrollView key={user?.id??'guest'} style={styles.screen} contentContainerStyle={styles.content}>
  <View style={styles.intro}><TileGlyph kind="settings" size={32}/><View style={{flex:1}}><Text style={styles.title}>Your settings</Text><Text style={styles.copy}>Profile, security and preferences.</Text></View></View>
  <SectionHeading title="Appearance"/>
  <View style={styles.card}>{(['system','light','dark'] as const).map(value=><Pressable key={value} accessibilityRole="radio" accessibilityState={{checked:preference===value,disabled:!ready}} disabled={!ready} style={styles.row} onPress={()=>setPreference(value)}><View style={styles.grow}><Text style={styles.rowTitle}>{value==='system'?'Follow device':value==='light'?'Light':'Dark'}</Text></View><Text style={styles.link}>{preference===value?'✓':'○'}</Text></Pressable>)}<Text style={[styles.copy,{paddingBottom:12}]}>Your preference is saved on this device. Camera and video surfaces keep a dark viewing background for visibility.</Text></View>
  {status==='authenticated'&&user?<><SectionHeading title="Account"/>
  <View style={styles.card}>
   <Pressable accessibilityRole="button" style={styles.row} onPress={()=>navigation.navigate('EditProfile')}><TileGlyph kind="organizer" size={34}/><View style={styles.grow}><Text style={styles.rowTitle}>Personal information</Text><Text style={styles.copy}>Name, city, photo and banner</Text></View><Text style={styles.link}>›</Text></Pressable>
   <View style={styles.divider}/>
   {user.email?<Pressable accessibilityRole="button" style={styles.row} onPress={()=>navigation.navigate('VerifyEmail')}><TileGlyph kind="message" size={34}/><View style={styles.grow}><Text style={styles.rowTitle}>Email verification</Text><Text style={styles.copy}>{user.emailVerifiedAt?'Verified':'Verification required'}</Text></View><Text style={styles.link}>›</Text></Pressable>:user.phoneVerifiedAt?<View style={styles.row}><TileGlyph kind="message" size={34}/><View style={styles.grow}><Text style={styles.rowTitle}>Mobile number</Text><Text style={styles.copy}>Verified</Text></View></View>:null}
  </View>
  <SectionHeading title="Sign-in security"/>
  <AccountSessionOverview key={'sessions:'+user.id} owner={user.id}/>
  {user.role==='USER'&&(!user.email||!user.phoneVerifiedAt)&&<SignInContactSettings key={'contact:'+user.id+':'+Boolean(user.email)} owner={user.id} channel={user.email?'SMS':'EMAIL'} onVerified={refresh}/>}
  <SectionHeading title="Notifications & devices"/>
  <PushSettings key={user.id} userId={user.id}/>
  <PushDeviceManager key={'devices:'+user.id} userId={user.id}/>
  <PremiumButton label="Open notification inbox" secondary onPress={()=>navigation.navigate('Notifications')}/></>:<PremiumButton label="Sign in to manage account and devices" onPress={()=>navigation.navigate('Login',{returnTo:'AccountSettings'})}/>}
  <SectionHeading title="About iEventPlux"/>
  <View style={styles.card}>
   <View style={styles.row}><TileGlyph kind="settings" size={34}/><View style={styles.grow}><Text style={styles.rowTitle}>Installed app</Text><Text selectable style={styles.copy}>{build}</Text><Text style={styles.copy}>Use this build identifier when reporting an interface or installation issue.</Text></View></View>
  </View>
 </ScrollView>
}
const baseStyles=StyleSheet.create({
 screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24,gap:8},center:{flex:1,backgroundColor:mobileDesign.canvas,padding:18,justifyContent:'center',gap:12},
 intro:{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:mobileDesign.mintSoft,borderRadius:12,padding:10},title:{fontSize:18,fontWeight:'700',color:mobileDesign.ink},copy:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},card:{backgroundColor:'#fff',borderRadius:18,paddingHorizontal:12},row:{flexDirection:'row',alignItems:'center',gap:8,minHeight:52,paddingVertical:6},grow:{flex:1,minWidth:0},rowTitle:{fontSize:14,fontWeight:'700',color:mobileDesign.ink},link:{fontSize:22,color:mobileDesign.emerald},divider:{height:StyleSheet.hairlineWidth,backgroundColor:mobileDesign.border}
})
