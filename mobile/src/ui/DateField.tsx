import {useRef,useState} from 'react'
import {Modal,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native'
import {useAdaptiveStyles} from './AppearanceProvider'
import {mobileDesign} from './PremiumUI'
import {calendarDate,calendarDays,moveCalendarMonth,padDate,parseCalendarDate,type CalendarMonth} from '../lib/calendar-date'
import {inDateRange,pickerParts,pickerValue,type PickerKind} from '../lib/temporal-picker'

const monthNames=['January','February','March','April','May','June','July','August','September','October','November','December']
const hours=Array.from({length:24},(_,i)=>padDate(i))
const minutes=Array.from({length:60},(_,i)=>padDate(i))
const ROW_HEIGHT=44
type Props={
 label:string;value:string;onChange:(v:string)=>void;disabled?:boolean;optional?:boolean;hint?:string;minYear?:number;maxYear?:number;
 /** Date or datetime picker bounds in the same wall-clock format as value. */
 min?:string;max?:string;utc?:boolean
}

export function DateField(props:Props){return <TemporalField {...props} kind="date"/>}
export function TimeField(props:Props){return <TemporalField {...props} kind="time"/>}
export function DateTimeField(props:Props){return <TemporalField {...props} kind="datetime"/>}

function TemporalField({kind,label,value,onChange,disabled=false,optional=false,hint,minYear=1900,maxYear=2199,min,max,utc=false}:Props&{kind:PickerKind}){
 const s=useAdaptiveStyles(base)
 const [open,setOpen]=useState(false),[cursor,setCursor]=useState<CalendarMonth>({year:2026,month:1})
 const [draftDate,setDate]=useState(''),[hour,setHour]=useState('00'),[minute,setMinute]=useState('00')
 const hourScroll=useRef<ScrollView>(null),minuteScroll=useRef<ScrollView>(null)
 const hasDate=kind!=='time',hasTime=kind!=='date'
 const noun=kind==='datetime'?'date and time':kind
 const minDay=min?.slice(0,10),maxDay=max?.slice(0,10)
 const today=()=>{const d=new Date();return utc?{year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate()}:{year:d.getFullYear(),month:d.getMonth()+1,day:d.getDate()}}
 const goTo=(date:CalendarMonth)=>setCursor(moveCalendarMonth(date,0,minYear,maxYear))
 const show=()=>{
  const current=pickerParts(kind,value),fallback=pickerParts(kind,min??''),now=today()
  const initialDate=current.date||(hasTime&&hasDate?fallback.date||calendarDate(now.year,now.month,now.day):'')
  const time=current.time||fallback.time||'00:00'
  goTo(parseCalendarDate(initialDate||fallback.date)??now)
  setDate(initialDate);setHour(time.slice(0,2));setMinute(time.slice(3));setOpen(true)
 }
 const choose=(next:string)=>{if(!disabled){onChange(next);setOpen(false)}}
 const selectedDate=kind==='date'?value:draftDate
 const selected=pickerValue(kind,draftDate,hour+':'+minute)
 const valid=selected!==null&&(!min||selected>=min)&&(!max||selected<=max)
 const nav=(name:string,caption:string,n:number)=><Pressable accessibilityRole="button" accessibilityLabel={name} style={s.nav} onPress={()=>setCursor(c=>moveCalendarMonth(c,n,minYear,maxYear))}><Text style={s.value}>{caption}</Text></Pressable>
 const options=(name:string,values:readonly string[],selected:string,set:(v:string)=>void,scroll:typeof hourScroll)=><View style={s.column}>
  <Text style={s.hint}>{name}</Text>
  <ScrollView ref={scroll} accessibilityLabel={name} nestedScrollEnabled style={s.scroll} onContentSizeChange={()=>scroll.current?.scrollTo({y:Math.max(0,values.indexOf(selected)-1)*ROW_HEIGHT,animated:false})}>
   {values.map(v=><Pressable key={v} accessibilityRole="button" accessibilityLabel={name+' '+v} accessibilityState={{selected:v===selected}} onPress={()=>set(v)} style={[s.time,v===selected&&s.selected]}><Text style={[s.value,v===selected&&s.selectedText]}>{v}</Text></Pressable>)}
  </ScrollView>
 </View>
 return <View style={s.field}><Text style={s.label}>{label}</Text>
  <Pressable accessibilityRole="button" accessibilityLabel={label+', '+(value||'Choose '+noun)} accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={show} style={[s.input,disabled&&s.disabled]}><Text style={s.value}>{value||'Choose '+noun}</Text><Text accessible={false} style={s.value}>{hasDate?'▦':'◷'}</Text></Pressable>
  {hint?<Text style={s.hint}>{hint}</Text>:null}
  <Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}><View style={s.backdrop}><View accessibilityViewIsModal style={s.sheet}>
   <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled contentContainerStyle={s.content}>
    <Text style={s.heading}>{label}</Text>
    {hasDate&&<>
     <View style={s.row}>{nav('Previous year','«',-12)}{nav('Previous month','‹',-1)}<Text accessibilityLiveRegion="polite" style={[s.value,s.month]}>{monthNames[cursor.month-1]} {cursor.year}</Text>{nav('Next month','›',1)}{nav('Next year','»',12)}</View>
     <View style={s.row}>{['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=><Text key={d} style={[s.hint,s.weekday]}>{d}</Text>)}</View>
     <View style={s.grid}>{calendarDays(cursor).map((day,i)=>{
      if(!day)return <View key={'blank-'+i} style={s.day}/>
      const active=day===selectedDate,blocked=disabled||!inDateRange(day,minDay,maxDay)
      return <Pressable key={day} accessibilityRole="button" accessibilityLabel={day} accessibilityState={{selected:active,disabled:blocked}} disabled={blocked} style={[s.day,active&&s.selected,blocked&&s.disabled]} onPress={()=>hasTime?setDate(day):choose(day)}><Text style={[s.value,active&&s.selectedText]}>{Number(day.slice(-2))}</Text></Pressable>
     })}</View>
    </>}
    {hasTime&&<><Text accessibilityLiveRegion="polite" style={s.value}>{[hasDate&&draftDate,hour+':'+minute].filter(Boolean).join(' · ')}</Text><View style={s.timeRow}>{options('Hour (24-hour)',hours,hour,setHour,hourScroll)}{options('Minute',minutes,minute,setMinute,minuteScroll)}</View></>}
    <View style={s.actions}>{hasDate&&<Pressable accessibilityRole="button" style={s.nav} onPress={()=>goTo(today())}><Text style={s.value}>Today</Text></Pressable>}
      {optional&&<Pressable accessibilityRole="button" disabled={disabled} style={s.nav} onPress={()=>choose('')}><Text style={s.value}>Clear {noun}</Text></Pressable>}
      <Pressable accessibilityRole="button" style={s.nav} onPress={()=>setOpen(false)}><Text style={s.value}>Cancel</Text></Pressable>
      {hasTime&&<Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||!valid}} disabled={disabled||!valid} style={[s.nav,s.selected,(disabled||!valid)&&s.disabled]} onPress={()=>{if(valid&&selected)choose(selected)}}><Text style={[s.value,s.selectedText]}>Use {noun}</Text></Pressable>}
    </View>
    {hasTime&&!valid&&(min||max)?<Text style={s.hint}>Choose a time within the allowed range.</Text>:null}
   </ScrollView>
  </View></View></Modal>
 </View>
}

const base=StyleSheet.create({field:{gap:4},label:{fontSize:13,fontWeight:'600',color:mobileDesign.ink},input:{minHeight:44,borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,backgroundColor:'#fff',paddingHorizontal:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},value:{fontSize:14,fontWeight:'600',color:mobileDesign.ink},hint:{fontSize:12,color:mobileDesign.inkMuted},backdrop:{flex:1,backgroundColor:'rgba(0,0,0,.55)',justifyContent:'center',padding:12},sheet:{backgroundColor:'#fff',borderRadius:16,padding:12,maxHeight:'90%',width:'100%',maxWidth:440,alignSelf:'center'},heading:{fontSize:17,fontWeight:'700',color:mobileDesign.ink},content:{gap:8},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},month:{flex:1,textAlign:'center'},weekday:{width:'14.2857%',textAlign:'center'},grid:{flexDirection:'row',flexWrap:'wrap'},day:{width:'14.2857%',minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:8},selected:{backgroundColor:mobileDesign.emerald},selectedText:{color:'#fff'},nav:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',paddingHorizontal:8,borderRadius:8},actions:{flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-end',gap:8},disabled:{opacity:.45},timeRow:{flexDirection:'row',gap:12},column:{flex:1,gap:4},scroll:{height:ROW_HEIGHT*3,borderWidth:1,borderColor:mobileDesign.border,borderRadius:8},time:{height:ROW_HEIGHT,alignItems:'center',justifyContent:'center'}})
