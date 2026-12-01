import {useCallback,useRef,useState} from 'react'
import {View,Text,StyleSheet} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {api,formatDateTime} from '../api/client'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import type {SessionOverview} from '../lib/account-session'

export default function AccountSessionOverview({owner}:{owner:string}){
 const styles=useAdaptiveStyles(baseStyles),revision=useRef(0)
 const [data,setData]=useState<SessionOverview|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true)
 const refresh=useCallback(async()=>{
  const rev=++revision.current;setBusy(true);setData(null);setError('')
  try{const r=await api.accountSessions(owner);if(rev===revision.current)setData(r)}
  catch{if(rev===revision.current)setError('Sign-in sessions unavailable. Refresh to retry.')}
  finally{if(rev===revision.current)setBusy(false)}
 },[owner])
 useFocusEffect(useCallback(()=>{void refresh();return()=>{revision.current++;setData(null)}},[refresh]))
 return <View style={styles.card}>
  <Text style={styles.heading}>Sign-in sessions</Text>
  <Text style={styles.copy}>Unexpired sign-ins, not devices currently online. Recorded activity can be older than actual use. Notification registration is separate.</Text>
  <PremiumButton label={busy?'Refreshing…':'Refresh sessions'} secondary disabled={busy} onPress={()=>void refresh()}/>
  {!!error&&<Text accessibilityRole="alert" style={styles.copy}>{error}</Text>}
  {data&&<><Text style={styles.copy}>{data.total} unexpired sign-in sessions{data.hasMore?' · showing 50':''}</Text>{data.items.map((row,i)=><View key={i} style={styles.entry}><Text style={styles.heading}>{row.device}{row.current?' · Current session':''}</Text><Text style={styles.copy}>Signed in {formatDateTime(row.createdAt)}</Text><Text style={styles.copy}>Last recorded activity {formatDateTime(row.lastSeenAt)}</Text><Text style={styles.copy}>Expires {formatDateTime(row.expiresAt)}</Text></View>)}</>}
  <Text style={styles.copy}>Remote sign-out is not available from this list yet.</Text>
 </View>
}
const baseStyles=StyleSheet.create({card:{padding:14,gap:8,borderRadius:16,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border},heading:{fontSize:14,fontWeight:'700',color:mobileDesign.ink},copy:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted},entry:{gap:4,paddingTop:10,borderTopWidth:1,borderColor:mobileDesign.border}})
