import {textSlot} from '../lib/card-slots'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/** Native premium live hub. Only actual server-verified LIVE broadcasts appear. */
import {useCallback,useRef,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {liveDirectory,broadcastDirectoryStatus,broadcastAccessLabel,type DirectoryBroadcast} from '../lib/live-directory'
import {ActivityIndicator,FlatList,Image,Pressable,RefreshControl,StyleSheet,Text,View,useWindowDimensions} from 'react-native'
import {absoluteUrl,api,formatMinor} from '../api/client'
import {theme} from '../theme'
import {PremiumBackdrop,SectionHeading,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import type {LiveHubScreenProps} from '../navigation'

type LiveEvent=DirectoryBroadcast
export default function LiveHubScreen({navigation}:LiveHubScreenProps){
 const styles=useAdaptiveStyles(baseStyles),{fontScale}=useWindowDimensions()
  const [events,setEvents]=useState<LiveEvent[]>([])
  const [replays,setReplays]=useState<LiveEvent[]>([])
  const controller=useRef<AbortController|null>(null)
  const [busy,setBusy]=useState(true)
  const [ready,setReady]=useState(false)
  const [refreshing,setRefreshing]=useState(false)
  const [error,setError]=useState('')
  const refresh=useCallback(async()=>{
    setBusy(true)
    controller.current?.abort()
    const c=new AbortController();controller.current=c
    try{
      const directory=liveDirectory(await api.discovery.live(c.signal))
      if(c.signal.aborted)return
      setEvents(directory.live);setReplays(directory.replays);setReady(true);setError('')
    }catch{if(!c.signal.aborted){setEvents([]);setReplays([]);setReady(false);setError('Live broadcasts could not be refreshed. Check your connection.')}}
    finally{if(!c.signal.aborted){setBusy(false);setRefreshing(false)}}
  },[])
  useFocusEffect(useCallback(()=>{
    setBusy(true);void refresh()
    const timer=setInterval(()=>void refresh(),60000)
    return()=>{clearInterval(timer);controller.current?.abort()}
  },[refresh]))
  const summary=broadcastDirectoryStatus(ready&&!busy,!!error,events.length)
  const openLive=(event:LiveEvent)=>navigation.navigate('Broadcast',{broadcastId:event.id})
  return <FlatList style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
    data={summary.onAir?events:[]} keyExtractor={item=>item.id}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{setRefreshing(true);void refresh()}} tintColor={theme.colors.primary}/>}
    ListHeaderComponent={<View>
      <View style={styles.hero}>
        <View style={styles.heroKicker}><View style={[styles.signalDot,!summary.onAir&&{backgroundColor:mobileDesign.inkMuted}]}/><Text style={styles.kicker}>THE LIVE EXPERIENCE</Text><Text style={styles.heroSignal}>{summary.label.toUpperCase()}</Text></View>
        <Text style={styles.heroTitle}>Be part of it.{"\n"}<Text style={styles.heroTitleAccent}>From anywhere.</Text></Text>
        <Text style={styles.heroBody}>Real-time events, performances and gatherings shared by organizers worldwide.</Text>
        <View style={styles.heroBottom}>
          <View><Text style={styles.liveCount}>{summary.count===null?'—':summary.count.toLocaleString('en-US')}</Text><Text style={styles.liveCountLabel}>live broadcasts</Text></View>
          <Pressable style={styles.heroRefresh} accessibilityRole="button" accessibilityLabel="Refresh live broadcasts" onPress={()=>void refresh()}><Text style={styles.heroRefreshText}>Refresh  ↻</Text></Pressable>
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.card} onPress={()=>navigation.navigate('PersonalMeetings')}><View style={styles.cardBody}><Text style={styles.cardTitle}>Group meetings</Text><Text style={styles.cardMeta}>Host your own room or discover public voice and video meetings.</Text></View></Pressable>
      <SectionHeading eyebrow="HAPPENING AT THIS MOMENT" title="Live experiences" subtitle="Join available live broadcasts as they happen"/>
      {busy?<ActivityIndicator style={styles.loader} color={theme.colors.primary}/>:null}
      {error?<View style={styles.errorBox}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Pressable style={styles.retry} accessibilityRole="button" onPress={()=>void refresh()}><Text style={styles.retryText}>Try again</Text></Pressable></View>:null}
    </View>}
    ListEmptyComponent={!busy&&!error?<View style={styles.empty}>
      <View style={styles.emptyHero}><PremiumBackdrop mode="ocean"/><TileGlyph kind="event" size={76}/></View>
      <Text style={styles.emptyTitle}>A live moment is coming.</Text>
      <Text style={styles.emptyBody}>When organizers start genuine broadcasts, they’ll appear here. Explore upcoming events and join their communities in the meantime.</Text>
      <Pressable style={styles.cta} accessibilityRole="button" onPress={()=>navigation.navigate('Discover')}><Text style={styles.ctaText}>Explore upcoming events  →</Text></Pressable>
    </View>:null}
    ListFooterComponent={ready&&!busy&&!error&&replays.length>0?<View><SectionHeading title="Replays & recordings" subtitle="Access is checked before playback"/>{replays.map(item=><Pressable key={item.id} accessibilityRole="button" accessibilityLabel={'Open replay '+item.title} onPress={()=>openLive(item)} style={styles.card}><View style={styles.cardBody}><Text style={[styles.cardTitle,{height:textSlot(2,22,fontScale)}]} numberOfLines={2} ellipsizeMode="tail">{item.title}</Text><Text style={[styles.cardMeta,{height:textSlot(1,18,fontScale)}]} numberOfLines={1}>{item.event.org.name}</Text><Text style={styles.cardMeta}>{broadcastAccessLabel(item,formatMinor)} · Replay</Text><Text style={styles.action}>View recording ›</Text></View></Pressable>)}</View>:null}
    renderItem={({item})=><Pressable accessibilityRole="button" accessibilityLabel={'Watch live broadcast: '+item.title} onPress={()=>openLive(item)} style={({pressed})=>[styles.card,pressed&&{opacity:.82}]}>
      <View style={styles.imageWrap}>
        {item.event.coverImageUrl&&absoluteUrl(item.event.coverImageUrl)?<Image source={{uri:absoluteUrl(item.event.coverImageUrl)!}} style={styles.image} resizeMode="cover" accessibilityLabel={item.title+' broadcast cover'}/>:
          <View style={styles.fallback}><PremiumBackdrop mode="ocean"/><Text style={styles.fallbackMark}>iEventPlux</Text><Text style={styles.fallbackTitle}>LIVE EXPERIENCE</Text></View>}
        <View style={styles.liveBadge}><Text style={styles.liveBadgeText}>●  LIVE NOW</Text></View>
      </View>
      <View style={styles.cardBody}>
        <Text style={[styles.cardTitle,{height:textSlot(2,22,fontScale)}]} numberOfLines={2} ellipsizeMode="tail">{item.title}</Text>
        <Text style={[styles.cardMeta,{height:textSlot(1,18,fontScale)}]} numberOfLines={1}>{item.event.org.name}  ·  {broadcastAccessLabel(item,formatMinor)}</Text>
        <View style={styles.actionRow}><Text style={styles.action}>Watch the live experience</Text><View style={styles.actionIcon}><Text style={styles.actionIconText}>↗</Text></View></View>
      </View>
    </Pressable>}
  />
}
const baseStyles=StyleSheet.create({
  screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{paddingHorizontal:mobileDesign.layout.edge,paddingTop:10,paddingBottom:24},
  hero:{backgroundColor:mobileDesign.mintSoft,borderRadius:20,overflow:'hidden',padding:14,marginBottom:10},
  heroKicker:{flexDirection:'row',alignItems:'center',gap:8},signalDot:{width:9,height:9,borderRadius:5,backgroundColor:'#fa6464'},
  kicker:{color:mobileDesign.emerald,fontWeight:'900',fontSize:10,letterSpacing:1,flex:1},heroSignal:{fontSize:9,color:'#a9443e',letterSpacing:1,fontWeight:'900'},
  heroTitle:{color:mobileDesign.ink,fontSize:23,lineHeight:29,fontWeight:'800',letterSpacing:-.5,marginTop:7},heroTitleAccent:{color:mobileDesign.emerald},
  heroBody:{fontSize:13,color:mobileDesign.inkMuted,lineHeight:19,marginTop:6},
  heroBottom:{marginTop:8,paddingTop:8,borderTopWidth:1,borderTopColor:mobileDesign.border,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  liveCount:{color:mobileDesign.ink,fontSize:20,fontWeight:'900'},liveCountLabel:{color:mobileDesign.inkMuted,fontSize:11,fontWeight:'700'},
  heroRefresh:{backgroundColor:'#fff',borderRadius:10,minHeight:44,paddingHorizontal:10,justifyContent:'center'},heroRefreshText:{fontSize:12,fontWeight:'900',color:mobileDesign.emerald},
  loader:{padding:18},errorBox:{backgroundColor:'#fff0ed',padding:13,borderRadius:14,marginBottom:13,gap:8},error:{color:theme.colors.danger,fontSize:12,lineHeight:19},retry:{alignSelf:'flex-start',minHeight:44,justifyContent:'center'},retryText:{color:mobileDesign.emerald,fontWeight:'900'},
  empty:{backgroundColor:'#fff',borderRadius:24,overflow:'hidden',alignItems:'center',borderWidth:1,borderColor:mobileDesign.border,paddingBottom:25},
  emptyHero:{height:112,width:'100%',backgroundColor:mobileDesign.forestDeep,alignItems:'center',justifyContent:'center',overflow:'hidden'},
  emptyTitle:{fontSize:21,fontWeight:'900',color:mobileDesign.ink,textAlign:'center',marginTop:21,paddingHorizontal:17},
  emptyBody:{fontSize:13,lineHeight:21,color:mobileDesign.inkMuted,textAlign:'center',paddingHorizontal:22,marginTop:10},
  cta:{backgroundColor:mobileDesign.emerald,paddingHorizontal:19,minHeight:51,borderRadius:15,justifyContent:'center',marginTop:20},ctaText:{fontSize:13,fontWeight:'900',color:'#fff'},
  card:{backgroundColor:'#fff',borderRadius:24,overflow:'hidden',borderWidth:1,borderColor:mobileDesign.border,marginBottom:18,
    shadowColor:mobileDesign.shadow,shadowOpacity:.025,shadowRadius:8,shadowOffset:{width:0,height:2},elevation:1},
  imageWrap:{height:158,backgroundColor:mobileDesign.forest,overflow:'hidden'},image:{width:'100%',height:'100%'},
  fallback:{flex:1,alignItems:'center',justifyContent:'center',overflow:'hidden'},fallbackMark:{fontSize:23,color:'#fff',fontWeight:'900',letterSpacing:-.5},
  fallbackTitle:{fontSize:10,color:'#c7f4e4',fontWeight:'900',marginTop:10,letterSpacing:2},
  liveBadge:{position:'absolute',top:15,left:15,backgroundColor:'#c83137',borderRadius:12,paddingHorizontal:12,paddingVertical:8},
  liveBadgeText:{fontSize:10,fontWeight:'900',letterSpacing:.7,color:'#fff'},
  cardBody:{padding:10},cardTitle:{fontSize:17,lineHeight:22,color:mobileDesign.ink,fontWeight:'900'},
  cardMeta:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted,marginTop:8},
  actionRow:{gap:8,flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:8,paddingTop:7,borderTopWidth:1,borderTopColor:mobileDesign.border},
  action:{flex:1,minWidth:0,fontSize:13,lineHeight:18,fontWeight:'900',color:mobileDesign.emerald},actionIcon:{flexShrink:0,width:39,height:39,borderRadius:14,backgroundColor:mobileDesign.mintSoft,justifyContent:'center',alignItems:'center'},
  actionIconText:{fontSize:20,fontWeight:'900',color:mobileDesign.emerald},
})
