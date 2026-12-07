import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {useCallback,useState,useRef} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {Text,View,Pressable} from 'react-native'
import {api,formatMinor} from '../api/client'
import {purchaseTracking,type MarketplaceActivity as Activity} from '../lib/marketplace-requests'
import {mobileDesign,PremiumButton} from '../ui/PremiumUI'
import {CompactAction,CompactActionRow} from '../ui/CompactActions'
export function MarketplaceActivity({userId,onOpen,onRequests,requestsLabel='My purchase requests',initiallyExpanded=false}:{userId:string;onOpen:(slug:string,id:string)=>void;onRequests?:()=>void;requestsLabel?:string;initiallyExpanded?:boolean}){
 const palette=useAdaptiveStyles({card:{backgroundColor:'#fff'},text:{color:mobileDesign.ink},muted:{color:mobileDesign.inkMuted},border:{borderColor:mobileDesign.border},accent:{color:mobileDesign.emerald}})
 const [role,setRole]=useState<'buyer'|'seller'>('buyer'),[expanded,setExpanded]=useState(initiallyExpanded)
 const [data,setData]=useState<Activity|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const epoch=useRef(0),[pages,setPages]=useState<string[]>([])
 const cursor=pages.at(-1)
 const resetPage=()=>{epoch.current++;setData(null);setPages([])}
 const goPage=(next:string|null)=>{epoch.current++;setData(null);setPages(old=>next?[...old,next]:old.slice(0,-1))}
 const load=useCallback(async()=>{const seq=++epoch.current;setBusy(true);setError('');try{const result=await api.marketplace.purchaseActivity(role,cursor,userId);if(seq===epoch.current){if(result.role!==role||result.checkoutEnabled!==false)throw Error('Activity changed. Refresh again.');setData(result)}}catch(e){if(seq===epoch.current){setData(null);setError(e instanceof Error?e.message:'Could not load purchase activity.')}}finally{if(seq===epoch.current)setBusy(false)}},[role,userId,cursor])
 useFocusEffect(useCallback(()=>{setData(null);if(!expanded)return;void load();const t=setInterval(()=>void load(),15000);return()=>{epoch.current++;clearInterval(t)}},[expanded,load]))
 return <View style={{backgroundColor:palette.card.backgroundColor,padding:expanded?8:0,borderRadius:10,gap:6,marginBottom:6}}>
 <CompactActionRow>{onRequests?<CompactAction label={requestsLabel} onPress={onRequests}/>:null}<CompactAction label={expanded?'Hide purchase activity':'Purchase activity'} selected={expanded} onPress={()=>setExpanded(v=>!v)}/></CompactActionRow>
 {expanded?<><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}><PremiumButton secondary={role!=='buyer'} label="My requests" onPress={()=>{if(role!=='buyer'){resetPage();setRole('buyer')}}}/><PremiumButton secondary={role!=='seller'} label="Incoming requests" onPress={()=>{if(role!=='seller'){resetPage();setRole('seller')}}}/></View>
 <Text style={{fontSize:12,color:palette.muted.color}}>Requests are not confirmed orders or payments.</Text>
 {error?<Text accessibilityRole="alert" style={palette.text}>{error}</Text>:null}{busy&&!data?<Text style={palette.muted}>Loading activity…</Text>:null}
 {data?.role===role&&data.requests.length===0?<Text style={palette.muted}>No purchase requests yet.</Text>:null}
 {data?.role===role?data.requests.map(row=>{const state=purchaseTracking(row);return <View key={row.id} style={{borderWidth:1,borderColor:palette.border.borderColor,padding:8,borderRadius:8,gap:4}}><Text style={{fontWeight:'800',color:palette.text.color}}>{row.store.name} · {formatMinor(row.totalMinor,row.currency)}</Text><Text style={{fontSize:12,color:palette.muted.color}}>Reference: {row.id}</Text><Text style={{fontWeight:'700',color:palette.text.color}}>{state.label}</Text>{!state.terminal?<Text style={{fontSize:12,color:palette.muted.color}}>Review progress: {state.step}/4</Text>:null}{row.items.map(item=><Text key={item.variantId} style={{fontSize:12,color:palette.muted.color}}>{item.productName} × {item.quantity} · {formatMinor(item.lineMinor,item.currency)}</Text>)}<Pressable accessibilityRole="button" style={{minHeight:44,justifyContent:'center'}} onPress={()=>onOpen(row.store.slug,row.id)}><Text style={{fontWeight:'700',color:palette.accent.color}}>{role==='seller'?'Manage request':'View request'} ›</Text></Pressable></View>}):null}
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,alignItems:'center'}}>{pages.length>0&&<PremiumButton secondary disabled={busy} label="Newer requests" onPress={()=>goPage(null)}/>}<Text style={palette.muted}>Page {pages.length+1}</Text>{data?.nextCursor&&<PremiumButton secondary disabled={busy} label="Older requests" onPress={()=>goPage(data.nextCursor!)}/>}</View>{pages.length>0&&<PremiumButton secondary label="Back to latest" onPress={resetPage}/>}<PremiumButton secondary disabled={busy} label="Refresh activity" onPress={()=>void load()}/></>:null}</View>
}
