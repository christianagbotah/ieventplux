import {useCallback,useRef,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {ActionDialog,type ActionPrompt} from './ActionDialog'
import {subscribeActivity} from '../lib/activity-signal'
import {serviceSlot,appointmentStatus} from '../lib/service-slot'
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native'
import {api,type ServiceAppointment,type ServiceEnquiry} from '../api/client'
import {SectionHeading} from '../ui/PremiumUI'
const display=(s:string)=>new Date(s).toLocaleString('en-GH',{timeZone:'Africa/Accra'})
export function ServiceAppointments({enquiries,owner}:{enquiries:ServiceEnquiry[];owner:string}){
 const styles=useAdaptiveStyles(baseStyles)
 const [rows,setRows]=useState<ServiceAppointment[]>([]),[selected,setSelected]=useState(''),[date,setDate]=useState(''),[time,setTime]=useState(''),[duration,setDuration]=useState(60),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false)
 const active=useRef(false),rev=useRef(0),lock=useRef(false)
 const [error,setError]=useState(''),[prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const load=useCallback(async()=>{const n=++rev.current;try{const r=await api.serviceAppointments.list(owner);if(active.current&&n===rev.current){setRows(r.items);setReady(true);setError('')}}catch(e){if(active.current&&n===rev.current){setRows([]);setReady(false);setError(e instanceof Error?e.message:'Appointments unavailable.')}}},[owner])
 useFocusEffect(useCallback(()=>{active.current=true;void load();const refresh=()=>{if(!lock.current)void load()};const off=subscribeActivity(owner,refresh);const timer=setInterval(refresh,15000);return()=>{active.current=false;rev.current++;off();clearInterval(timer);setPrompt(null)}},[owner,load]))
 const options=enquiries.filter(q=>q.role==='CUSTOMER'&&q.status==='QUOTE_ACCEPTED'&&q.quoteExpiresAt&&Date.parse(q.quoteExpiresAt)>Date.now()&&!rows.some(r=>r.enquiryId===q.id))
 const startsAt=serviceSlot(date+'T'+time,duration),choice=options.find(q=>q.id===selected)
 const perform=(title:string,description:string,task:()=>Promise<string>)=>{
  if(lock.current||!active.current)return
  setPrompt({title,description,confirmLabel:'Confirm',onConfirm:()=>void(async()=>{
   if(lock.current||!active.current)return;lock.current=true;setBusy(true);setNotice('');setError('')
   try{const message=await task();if(active.current){setNotice(message);await load()}}catch(e){if(active.current)setError(e instanceof Error?e.message:'Appointment update failed.')}
   finally{lock.current=false;if(active.current){setBusy(false);setPrompt(null)}}
  })()})
 }
 function request(){if(!startsAt||!choice||!ready)return;perform('Request this appointment?',choice.provider.displayName+' · '+display(startsAt)+' · '+duration+' minutes. No payment or dispatch.',async()=>{const r=await api.serviceAppointments.create({enquiryId:selected,startsAt,durationMinutes:duration},owner);if(!r.item.id)throw Error('Appointment was not confirmed by server.');if(active.current){setSelected('');setDate('');setTime('')}return 'Appointment request recorded: '+r.item.status.toLowerCase()+'.'})}
 function decide(id:string,action:string){perform(action==='CANCEL'?'Cancel appointment?':'Confirm appointment decision?','This coordinates an appointment only. No payment or dispatch.',async()=>{const r=await api.serviceAppointments.decide(id,action,owner);if(r.item.id!==id||r.item.status!==appointmentStatus(action))throw Error('Appointment decision not confirmed.');return 'Appointment '+r.item.status.toLowerCase()+'.'})}
 const button=(t:string,fn:()=>void,disabled=busy)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={fn} style={[styles.button,disabled&&{opacity:.45}]}><Text style={styles.buttonText}>{t}</Text></Pressable>
 return <View style={{gap:12}}><SectionHeading eyebrow="SCHEDULE A SERVICE" title="Appointments" subtitle="Coordinate a time in Ghana (UTC). No payment or dispatch."/>
 {!!notice&&<Text style={styles.body}>{notice}</Text>}{!!error&&<Text accessibilityRole="alert" style={styles.body}>{error}</Text>}{button("Refresh appointments",()=>void load())}
 {ready&&options.length>0&&<View style={styles.card}><Text style={styles.heading}>Choose an accepted quotation</Text>{options.map(q=><Pressable key={q.id} accessibilityRole="button" accessibilityState={{selected:selected===q.id}} disabled={busy} onPress={()=>setSelected(q.id)} style={[styles.choice,selected===q.id&&{backgroundColor:'#d5f1e4'}]}><Text style={styles.body}>{q.provider.displayName}</Text></Pressable>)}<TextInput style={styles.input} value={date} onChangeText={setDate} accessibilityLabel="Ghana appointment date" placeholder="YYYY-MM-DD" placeholderTextColor="#64748b" maxLength={10}/><TextInput style={styles.input} value={time} onChangeText={setTime} accessibilityLabel="Ghana appointment time" placeholder="HH:mm (24 hour)" placeholderTextColor="#64748b" maxLength={5}/><Text style={styles.body}>Estimated duration: {duration} min</Text><View style={styles.row}>{[15,30,45,60,90,120,180,240,360,480].map(n=><Pressable key={n} disabled={busy} accessibilityRole="button" accessibilityState={{selected:duration===n}} onPress={()=>setDuration(n)} style={[styles.choice,duration===n&&{backgroundColor:'#d5f1e4'}]}><Text style={styles.body}>{n}m</Text></Pressable>)}</View>{date&&time&&!startsAt?<Text style={styles.body}>Choose a valid time from 30 minutes to 30 days ahead.</Text>:null}{button('Request appointment',()=>void request(),busy||!choice||!startsAt||!ready)}</View>}
 {ready&&!rows.length&&<Text style={styles.body}>No appointments yet.</Text>}
 {rows.map(r=><View style={styles.card} key={r.id}><Text style={styles.heading}>{r.role==='CUSTOMER'?r.provider.displayName:r.customer.displayName}</Text><Text style={styles.body}>{r.status.toLowerCase()} · {display(r.startsAt)} — {display(r.endsAt)}</Text>{r.role==='PROVIDER'&&r.status==='REQUESTED'&&<>{button('Confirm time',()=>void decide(r.id,'CONFIRM'),busy||Date.parse(r.startsAt)<=Date.now())}{button('Decline',()=>void decide(r.id,'DECLINE'))}</>}{['REQUESTED','CONFIRMED'].includes(r.status)&&Date.parse(r.startsAt)>Date.now()&&button('Cancel appointment',()=>void decide(r.id,'CANCEL'))}</View>)}
 <ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/></View>
}
const baseStyles=StyleSheet.create({card:{backgroundColor:'#fff',borderColor:'#d8e5e0',borderWidth:1,borderRadius:18,padding:16,gap:12},heading:{color:'#16382f',fontSize:18,fontWeight:'800'},body:{fontSize:14,color:'#23473b',lineHeight:21},row:{flexDirection:'row',flexWrap:'wrap',gap:8},choice:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:10,padding:10},input:{color:'#16382f',borderWidth:1,borderColor:'#d8e5e0',borderRadius:12,padding:12,minHeight:48},button:{backgroundColor:'#146b50',borderRadius:12,padding:14,minHeight:46,justifyContent:'center'},buttonText:{color:'#fff',fontSize:14,fontWeight:'700'}})
