import {SelectField} from '../ui/SelectField'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/** Native create-draft and basic metadata editor. Publishing, ticket tiers,
 * payouts, programmes and high-risk permissions remain in the full web studio.
 * The API independently enforces accepted membership + event edit privilege. */
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {ActivityIndicator,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions,type KeyboardTypeOptions} from 'react-native'
import {FeedbackDialog} from '../components/FeedbackDialog'
import {ActionDialog,type ActionPrompt} from '../components/ActionDialog'
import {api,type Membership} from '../api/client'
import {
  BLANK_EVENT_DRAFT,EVENT_MODES,EVENT_VISIBILITY,canManageNativeEvent,
  deviceTimeZone,editEventDraftPayload,formatLocalDraftDateTime,
  newEventDraftPayload,validateEventDraft,type EventDraftForm,
} from '../lib/organizer-event-form'
import {useSession} from '../store/session'
import {theme} from '../theme'
import {PremiumBackdrop,mobileDesign} from '../ui/PremiumUI'
import type {EventEditorScreenProps} from '../navigation'

const COUNTRY_OPTIONS=[{"value":"AF","label":"Afghanistan (AF)"},{"value":"AX","label":"Åland Islands (AX)"},{"value":"AL","label":"Albania (AL)"},{"value":"DZ","label":"Algeria (DZ)"},{"value":"AS","label":"American Samoa (AS)"},{"value":"AD","label":"Andorra (AD)"},{"value":"AO","label":"Angola (AO)"},{"value":"AI","label":"Anguilla (AI)"},{"value":"AQ","label":"Antarctica (AQ)"},{"value":"AG","label":"Antigua & Barbuda (AG)"},{"value":"AR","label":"Argentina (AR)"},{"value":"AM","label":"Armenia (AM)"},{"value":"AW","label":"Aruba (AW)"},{"value":"AU","label":"Australia (AU)"},{"value":"AT","label":"Austria (AT)"},{"value":"AZ","label":"Azerbaijan (AZ)"},{"value":"BS","label":"Bahamas (BS)"},{"value":"BH","label":"Bahrain (BH)"},{"value":"BD","label":"Bangladesh (BD)"},{"value":"BB","label":"Barbados (BB)"},{"value":"BY","label":"Belarus (BY)"},{"value":"BE","label":"Belgium (BE)"},{"value":"BZ","label":"Belize (BZ)"},{"value":"BJ","label":"Benin (BJ)"},{"value":"BM","label":"Bermuda (BM)"},{"value":"BT","label":"Bhutan (BT)"},{"value":"BO","label":"Bolivia (BO)"},{"value":"BA","label":"Bosnia & Herzegovina (BA)"},{"value":"BW","label":"Botswana (BW)"},{"value":"BV","label":"Bouvet Island (BV)"},{"value":"BR","label":"Brazil (BR)"},{"value":"IO","label":"British Indian Ocean Territory (IO)"},{"value":"VG","label":"British Virgin Islands (VG)"},{"value":"BN","label":"Brunei (BN)"},{"value":"BG","label":"Bulgaria (BG)"},{"value":"BF","label":"Burkina Faso (BF)"},{"value":"BI","label":"Burundi (BI)"},{"value":"KH","label":"Cambodia (KH)"},{"value":"CM","label":"Cameroon (CM)"},{"value":"CA","label":"Canada (CA)"},{"value":"CV","label":"Cape Verde (CV)"},{"value":"BQ","label":"Caribbean Netherlands (BQ)"},{"value":"KY","label":"Cayman Islands (KY)"},{"value":"CF","label":"Central African Republic (CF)"},{"value":"TD","label":"Chad (TD)"},{"value":"CL","label":"Chile (CL)"},{"value":"CN","label":"China (CN)"},{"value":"CX","label":"Christmas Island (CX)"},{"value":"CC","label":"Cocos (Keeling) Islands (CC)"},{"value":"CO","label":"Colombia (CO)"},{"value":"KM","label":"Comoros (KM)"},{"value":"CG","label":"Congo - Brazzaville (CG)"},{"value":"CD","label":"Congo - Kinshasa (CD)"},{"value":"CK","label":"Cook Islands (CK)"},{"value":"CR","label":"Costa Rica (CR)"},{"value":"CI","label":"Côte d’Ivoire (CI)"},{"value":"HR","label":"Croatia (HR)"},{"value":"CU","label":"Cuba (CU)"},{"value":"CW","label":"Curaçao (CW)"},{"value":"CY","label":"Cyprus (CY)"},{"value":"CZ","label":"Czechia (CZ)"},{"value":"DK","label":"Denmark (DK)"},{"value":"DJ","label":"Djibouti (DJ)"},{"value":"DM","label":"Dominica (DM)"},{"value":"DO","label":"Dominican Republic (DO)"},{"value":"EC","label":"Ecuador (EC)"},{"value":"EG","label":"Egypt (EG)"},{"value":"SV","label":"El Salvador (SV)"},{"value":"GQ","label":"Equatorial Guinea (GQ)"},{"value":"ER","label":"Eritrea (ER)"},{"value":"EE","label":"Estonia (EE)"},{"value":"SZ","label":"Eswatini (SZ)"},{"value":"ET","label":"Ethiopia (ET)"},{"value":"FK","label":"Falkland Islands (Islas Malvinas) (FK)"},{"value":"FO","label":"Faroe Islands (FO)"},{"value":"FJ","label":"Fiji (FJ)"},{"value":"FI","label":"Finland (FI)"},{"value":"FR","label":"France (FR)"},{"value":"GF","label":"French Guiana (GF)"},{"value":"PF","label":"French Polynesia (PF)"},{"value":"TF","label":"French Southern Territories (TF)"},{"value":"GA","label":"Gabon (GA)"},{"value":"GM","label":"Gambia (GM)"},{"value":"GE","label":"Georgia (GE)"},{"value":"DE","label":"Germany (DE)"},{"value":"GH","label":"Ghana (GH)"},{"value":"GI","label":"Gibraltar (GI)"},{"value":"GR","label":"Greece (GR)"},{"value":"GL","label":"Greenland (GL)"},{"value":"GD","label":"Grenada (GD)"},{"value":"GP","label":"Guadeloupe (GP)"},{"value":"GU","label":"Guam (GU)"},{"value":"GT","label":"Guatemala (GT)"},{"value":"GG","label":"Guernsey (GG)"},{"value":"GN","label":"Guinea (GN)"},{"value":"GW","label":"Guinea-Bissau (GW)"},{"value":"GY","label":"Guyana (GY)"},{"value":"HT","label":"Haiti (HT)"},{"value":"HM","label":"Heard & McDonald Islands (HM)"},{"value":"HN","label":"Honduras (HN)"},{"value":"HK","label":"Hong Kong (HK)"},{"value":"HU","label":"Hungary (HU)"},{"value":"IS","label":"Iceland (IS)"},{"value":"IN","label":"India (IN)"},{"value":"ID","label":"Indonesia (ID)"},{"value":"IR","label":"Iran (IR)"},{"value":"IQ","label":"Iraq (IQ)"},{"value":"IE","label":"Ireland (IE)"},{"value":"IM","label":"Isle of Man (IM)"},{"value":"IL","label":"Israel (IL)"},{"value":"IT","label":"Italy (IT)"},{"value":"JM","label":"Jamaica (JM)"},{"value":"JP","label":"Japan (JP)"},{"value":"JE","label":"Jersey (JE)"},{"value":"JO","label":"Jordan (JO)"},{"value":"KZ","label":"Kazakhstan (KZ)"},{"value":"KE","label":"Kenya (KE)"},{"value":"KI","label":"Kiribati (KI)"},{"value":"KW","label":"Kuwait (KW)"},{"value":"KG","label":"Kyrgyzstan (KG)"},{"value":"LA","label":"Laos (LA)"},{"value":"LV","label":"Latvia (LV)"},{"value":"LB","label":"Lebanon (LB)"},{"value":"LS","label":"Lesotho (LS)"},{"value":"LR","label":"Liberia (LR)"},{"value":"LY","label":"Libya (LY)"},{"value":"LI","label":"Liechtenstein (LI)"},{"value":"LT","label":"Lithuania (LT)"},{"value":"LU","label":"Luxembourg (LU)"},{"value":"MO","label":"Macao (MO)"},{"value":"MG","label":"Madagascar (MG)"},{"value":"MW","label":"Malawi (MW)"},{"value":"MY","label":"Malaysia (MY)"},{"value":"MV","label":"Maldives (MV)"},{"value":"ML","label":"Mali (ML)"},{"value":"MT","label":"Malta (MT)"},{"value":"MH","label":"Marshall Islands (MH)"},{"value":"MQ","label":"Martinique (MQ)"},{"value":"MR","label":"Mauritania (MR)"},{"value":"MU","label":"Mauritius (MU)"},{"value":"YT","label":"Mayotte (YT)"},{"value":"MX","label":"Mexico (MX)"},{"value":"FM","label":"Micronesia (FM)"},{"value":"MD","label":"Moldova (MD)"},{"value":"MC","label":"Monaco (MC)"},{"value":"MN","label":"Mongolia (MN)"},{"value":"ME","label":"Montenegro (ME)"},{"value":"MS","label":"Montserrat (MS)"},{"value":"MA","label":"Morocco (MA)"},{"value":"MZ","label":"Mozambique (MZ)"},{"value":"MM","label":"Myanmar (Burma) (MM)"},{"value":"NA","label":"Namibia (NA)"},{"value":"NR","label":"Nauru (NR)"},{"value":"NP","label":"Nepal (NP)"},{"value":"NL","label":"Netherlands (NL)"},{"value":"NC","label":"New Caledonia (NC)"},{"value":"NZ","label":"New Zealand (NZ)"},{"value":"NI","label":"Nicaragua (NI)"},{"value":"NE","label":"Niger (NE)"},{"value":"NG","label":"Nigeria (NG)"},{"value":"NU","label":"Niue (NU)"},{"value":"NF","label":"Norfolk Island (NF)"},{"value":"KP","label":"North Korea (KP)"},{"value":"MK","label":"North Macedonia (MK)"},{"value":"MP","label":"Northern Mariana Islands (MP)"},{"value":"NO","label":"Norway (NO)"},{"value":"OM","label":"Oman (OM)"},{"value":"PK","label":"Pakistan (PK)"},{"value":"PW","label":"Palau (PW)"},{"value":"PS","label":"Palestine (PS)"},{"value":"PA","label":"Panama (PA)"},{"value":"PG","label":"Papua New Guinea (PG)"},{"value":"PY","label":"Paraguay (PY)"},{"value":"PE","label":"Peru (PE)"},{"value":"PH","label":"Philippines (PH)"},{"value":"PN","label":"Pitcairn Islands (PN)"},{"value":"PL","label":"Poland (PL)"},{"value":"PT","label":"Portugal (PT)"},{"value":"PR","label":"Puerto Rico (PR)"},{"value":"QA","label":"Qatar (QA)"},{"value":"RE","label":"Réunion (RE)"},{"value":"RO","label":"Romania (RO)"},{"value":"RU","label":"Russia (RU)"},{"value":"RW","label":"Rwanda (RW)"},{"value":"WS","label":"Samoa (WS)"},{"value":"SM","label":"San Marino (SM)"},{"value":"ST","label":"São Tomé & Príncipe (ST)"},{"value":"SA","label":"Saudi Arabia (SA)"},{"value":"SN","label":"Senegal (SN)"},{"value":"RS","label":"Serbia (RS)"},{"value":"SC","label":"Seychelles (SC)"},{"value":"SL","label":"Sierra Leone (SL)"},{"value":"SG","label":"Singapore (SG)"},{"value":"SX","label":"Sint Maarten (SX)"},{"value":"SK","label":"Slovakia (SK)"},{"value":"SI","label":"Slovenia (SI)"},{"value":"SB","label":"Solomon Islands (SB)"},{"value":"SO","label":"Somalia (SO)"},{"value":"ZA","label":"South Africa (ZA)"},{"value":"GS","label":"South Georgia & South Sandwich Islands (GS)"},{"value":"KR","label":"South Korea (KR)"},{"value":"SS","label":"South Sudan (SS)"},{"value":"ES","label":"Spain (ES)"},{"value":"LK","label":"Sri Lanka (LK)"},{"value":"BL","label":"St. Barthélemy (BL)"},{"value":"SH","label":"St. Helena (SH)"},{"value":"KN","label":"St. Kitts & Nevis (KN)"},{"value":"LC","label":"St. Lucia (LC)"},{"value":"MF","label":"St. Martin (MF)"},{"value":"PM","label":"St. Pierre & Miquelon (PM)"},{"value":"VC","label":"St. Vincent & Grenadines (VC)"},{"value":"SD","label":"Sudan (SD)"},{"value":"SR","label":"Suriname (SR)"},{"value":"SJ","label":"Svalbard & Jan Mayen (SJ)"},{"value":"SE","label":"Sweden (SE)"},{"value":"CH","label":"Switzerland (CH)"},{"value":"SY","label":"Syria (SY)"},{"value":"TW","label":"Taiwan (TW)"},{"value":"TJ","label":"Tajikistan (TJ)"},{"value":"TZ","label":"Tanzania (TZ)"},{"value":"TH","label":"Thailand (TH)"},{"value":"TL","label":"Timor-Leste (TL)"},{"value":"TG","label":"Togo (TG)"},{"value":"TK","label":"Tokelau (TK)"},{"value":"TO","label":"Tonga (TO)"},{"value":"TT","label":"Trinidad & Tobago (TT)"},{"value":"TN","label":"Tunisia (TN)"},{"value":"TR","label":"Türkiye (TR)"},{"value":"TM","label":"Turkmenistan (TM)"},{"value":"TC","label":"Turks & Caicos Islands (TC)"},{"value":"TV","label":"Tuvalu (TV)"},{"value":"UM","label":"U.S. Outlying Islands (UM)"},{"value":"VI","label":"U.S. Virgin Islands (VI)"},{"value":"UG","label":"Uganda (UG)"},{"value":"UA","label":"Ukraine (UA)"},{"value":"AE","label":"United Arab Emirates (AE)"},{"value":"GB","label":"United Kingdom (GB)"},{"value":"US","label":"United States (US)"},{"value":"UY","label":"Uruguay (UY)"},{"value":"UZ","label":"Uzbekistan (UZ)"},{"value":"VU","label":"Vanuatu (VU)"},{"value":"VA","label":"Vatican City (VA)"},{"value":"VE","label":"Venezuela (VE)"},{"value":"VN","label":"Vietnam (VN)"},{"value":"WF","label":"Wallis & Futuna (WF)"},{"value":"EH","label":"Western Sahara (EH)"},{"value":"YE","label":"Yemen (YE)"},{"value":"ZM","label":"Zambia (ZM)"},{"value":"ZW","label":"Zimbabwe (ZW)"}]
const pad=(n:number)=>String(n).padStart(2,'0')
function DateChoice({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 const styles=useAdaptiveStyles(baseStyles),[open,setOpen]=useState(false),[month,setMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1))
 const y=month.getFullYear(),m=month.getMonth(),offset=month.getDay(),days=new Date(y,m+1,0).getDate()
 const show=()=>{const [year=0,selectedMonth=0,day=0]=value.split('-').map(Number),now=new Date();setMonth(Number.isInteger(year)&&year>0&&selectedMonth>=1&&selectedMonth<=12&&day>=1&&day<=31?new Date(year,selectedMonth-1,1):new Date(now.getFullYear(),now.getMonth(),1));setOpen(true)}
 return <View style={styles.field}><Text style={styles.label}>{label}</Text><Pressable accessibilityRole="button" accessibilityLabel={label+', '+(value||'Choose date')} onPress={show} style={[styles.input,{justifyContent:'center'}]}><Text style={styles.label}>{value||'Choose date'} ▾</Text></Pressable><Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}><View style={{flex:1,backgroundColor:'rgba(0,0,0,.55)',justifyContent:'center',padding:12}}><View accessibilityViewIsModal style={{backgroundColor:styles.input.backgroundColor,borderRadius:16,padding:12,gap:8}}><Text style={styles.label}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={()=>setMonth(new Date(y,m-1,1))} style={{minWidth:44,minHeight:44,justifyContent:'center',alignItems:'center'}}><Text style={styles.label}>‹</Text></Pressable><Text style={styles.label}>{month.toLocaleString('en',{month:'long',year:'numeric'})}</Text><Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={()=>setMonth(new Date(y,m+1,1))} style={{minWidth:44,minHeight:44,justifyContent:'center',alignItems:'center'}}><Text style={styles.label}>›</Text></Pressable></View><View style={{flexDirection:'row'}}>{['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=><Text key={d} style={[styles.label,{width:'14.2857%',textAlign:'center'}]}>{d}</Text>)}</View><View style={{flexDirection:'row',flexWrap:'wrap'}}>{Array.from({length:offset+days},(_,i)=>{const d=i-offset+1,v=y+'-'+pad(m+1)+'-'+pad(d);return d<1?<View key={i} style={{width:'14.2857%',height:44}}/>:<Pressable key={i} accessibilityRole="button" accessibilityLabel={v} accessibilityState={{selected:value===v}} onPress={()=>{onChange(v);setOpen(false)}} style={{width:'14.2857%',minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:8,backgroundColor:value===v?mobileDesign.emerald:'transparent'}}><Text style={[styles.label,value===v&&{color:'#fff'}]}>{d}</Text></Pressable>})}</View><Pressable accessibilityRole="button" onPress={()=>setOpen(false)} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}><Text style={styles.label}>Cancel</Text></Pressable></View></View></Modal></View>
}
function TimeChoice({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){const styles=useAdaptiveStyles(baseStyles);return <View style={{gap:4}}><Text style={styles.label}>{label}</Text><SelectField label="Hour (24-hour)" value={value.slice(0,2)} options={Array.from({length:24},(_,i)=>({value:pad(i),label:pad(i)}))} onChange={v=>onChange(v+':'+(value.slice(3)||'00'))}/><SelectField label="Minute" value={value.slice(3)} options={Array.from({length:60},(_,i)=>({value:pad(i),label:pad(i)}))} onChange={v=>onChange((value.slice(0,2)||'00')+':'+v)}/></View>}
function Field({label,value,onChange,placeholder,multiline=false,maxLength=200,helper,keyboardType='default'}:{
  label:string;value:string;onChange:(value:string)=>void;placeholder:string;multiline?:boolean;maxLength?:number;helper?:string;
  keyboardType?:KeyboardTypeOptions
}){
 const styles=useAdaptiveStyles(baseStyles);

  return <View style={styles.field}><Text style={styles.label}>{label}</Text>
    <TextInput style={[styles.input,multiline&&styles.multiline]} value={value} onChangeText={onChange}
      placeholder={placeholder} placeholderTextColor={styles.label.color} multiline={multiline}
      textAlignVertical={multiline?'top':'center'} maxLength={maxLength} keyboardType={keyboardType}
      autoCorrect={!label.toLowerCase().includes('code')} accessibilityLabel={label}/>
    {helper?<Text style={styles.helper}>{helper}</Text>:null}
  </View>
}
function Options<T extends string>({label,options,value,onChange}:{label:string;options:readonly {value:T;label:string}[];value:T;onChange:(v:T)=>void}){
  return <SelectField label={label} value={value} options={options} onChange={onChange}/>
}

export default function EventEditorScreen({navigation,route}:EventEditorScreenProps){
 const styles=useAdaptiveStyles(baseStyles);
 const {width,fontScale}=useWindowDimensions(),stackDates=width<360||fontScale>1.25

  const {orgId,eventId}=route.params
  const editing=Boolean(eventId)
  const {status}=useSession()
  const [form,setForm]=useState<EventDraftForm>({...BLANK_EVENT_DRAFT})
  const [org,setOrg]=useState<Membership|null>(null)
  const [categories,setCategories]=useState<{slug:string;name:string}[]>([])
  const [prompt,setPrompt]=useState<ActionPrompt|null>(null)
  const submitLock=useRef(false)
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const scroll=useRef<ScrollView>(null)
  const showError=(message:string)=>setError(message)
  const [resultNotice,setResultNotice]=useState('')
  const timeZone=useMemo(()=>deviceTimeZone(),[])
  const update=<K extends keyof EventDraftForm>(key:K,value:EventDraftForm[K])=>setForm(prev=>({...prev,[key]:value}))
  const load=useCallback(async()=>{
    if(status!=='authenticated'){setError('Sign in to manage your event.');setLoading(false);return}
    setLoading(true)
    try{
      const groups=await api.organizer.memberships()
      const selected=groups.items.find(item=>item.orgId===orgId)
      if(!selected||!canManageNativeEvent(selected.role))throw new Error('This account does not have event editing permission for the selected organization.')
      setOrg(selected)
      try{setCategories((await api.discovery.home()).categories)}catch{setCategories([])}
      if(eventId){
        const {event}=await api.events.get(eventId)
        if(event.org.id!==orgId)throw new Error('This event does not belong to your selected organization.')
        const start=formatLocalDraftDateTime(event.startsAt)
        const end=formatLocalDraftDateTime(event.endsAt)
        setForm({
          title:event.title,summary:event.summary||'',description:event.description||'',
          categorySlug:event.categorySlug||'community',country:event.country||'GH',city:event.city||'',
          mode:event.mode==='VIRTUAL'?'VIRTUAL':event.mode==='HYBRID'?'HYBRID':'PHYSICAL',
          visibility:event.visibility==='INVITE_ONLY'?'INVITE_ONLY':event.visibility==='UNLISTED'?'UNLISTED':'PUBLIC',
          startDate:start.date,startTime:start.time,endDate:end.date,endTime:end.time,
        })
      }
      setError('')
    }catch(e){setError(e instanceof Error?e.message:'Could not open the event editor.')}
    finally{setLoading(false)}
  },[orgId,eventId,status])
  useEffect(()=>{void load()},[load])
  const submit=async()=>{
    if(submitLock.current||saving||loading||!org||resultNotice)return
    const issue=validateEventDraft(form,editing)
    if(issue){showError(issue);return}
    submitLock.current=true;setSaving(true);setError('')
    try{
      if(eventId){
        await api.organizer.editDetails(eventId,editEventDraftPayload(form))
        setResultNotice('Event details saved to the server.')
      }else{
        const created=await api.organizer.createDraft(newEventDraftPayload(orgId,form))
        setResultNotice('Draft created: '+created.event.title+(created.occurrencesCreated?' · '+created.occurrencesCreated+' additional drafts':''))
      }
    }catch(e){showError(e instanceof Error?e.message:'The event could not be saved. Please try again.')}
    finally{submitLock.current=false;setSaving(false);setPrompt(null)}
  }
  const confirmSave=()=>{
    const issue=validateEventDraft(form,editing)
    if(issue){showError(issue);return}
    setPrompt({title:editing?'Save event details?':'Create event draft?',description:editing?'Update basic event information. Existing tickets and publication remain unchanged.':'Create '+(1+Number(form.repeatWeeks||0))+' unpublished draft(s). Publish each occurrence separately.',confirmLabel:editing?'Save details':'Create draft',onConfirm:()=>void submit()})
  }
  if(loading)return <View style={styles.center}><ActivityIndicator size="large" color={theme.colors.primary}/><Text style={styles.helper}>Loading authorized event details…</Text></View>
  if(!org)return <View style={styles.center}><Text style={styles.error} accessibilityRole="alert">{error||'Event editing unavailable.'}</Text><Pressable accessibilityRole="button" style={styles.outlined} onPress={()=>navigation.goBack()}><Text style={styles.outlinedText}>Back to organizer studio</Text></Pressable></View>
  return <><KeyboardAvoidingView style={styles.screen} behavior={Platform.OS==='ios'?'padding':undefined}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <PremiumBackdrop mode="midnight"/>
        <Text style={styles.kicker}>{editing?'MANAGE EVENT':'NEW EVENT'}</Text>
        <Text style={styles.title}>{editing?'Edit event details':'Create a new experience'}</Text>
        <Text style={styles.subtitle}>{editing?'Update event information safely. Existing publication, tickets and agenda stay untouched.':'Start an unpublished event draft. After saving, open the event workspace to add artwork, ticket tiers and publish.'}</Text>
        <Text style={styles.orgName}>Organization: {org.orgName}</Text>
      </View>
      <FeedbackDialog error={error} notice={resultNotice} blocked={!!prompt} onDismiss={()=>{setError('');if(resultNotice){setResultNotice('');navigation.replace('OrganizerStudio')}}}/>
      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>About your event</Text>
        <Field label="Event title *" value={form.title} onChange={v=>update('title',v)} placeholder="e.g. Worship & Leadership Conference" maxLength={140}/>
        <Field label="Short description" value={form.summary} onChange={v=>update('summary',v)} placeholder="A short introduction to your event" maxLength={200} multiline/>
        <Field label="Full description" value={form.description} onChange={v=>update('description',v)} placeholder="What should attendees expect?" maxLength={8000} multiline/>
        {categories.length?<Options label="Event category" options={categories.some(c=>c.slug===form.categorySlug)?categories.map(c=>({value:c.slug,label:c.name})):[{value:form.categorySlug,label:form.categorySlug.replaceAll('-',' ')},...categories.map(c=>({value:c.slug,label:c.name}))]} value={form.categorySlug} onChange={v=>update('categorySlug',v)}/>:<Field label="Event category" value={form.categorySlug} onChange={v=>update('categorySlug',v.toLowerCase().trim())} placeholder="community" maxLength={40} helper="Category list unavailable. Enter an existing category code or retry later."/>}
        <Options label="Event format" options={EVENT_MODES} value={form.mode} onChange={v=>update('mode',v)}/>
      </View>
      {!editing?<View style={styles.panel}>
        <Text style={styles.sectionTitle}>When & where</Text>
        <Text style={styles.helper}>Enter the dates and times as shown on this device. iEventPlux converts them into the timezone {timeZone} for the server.</Text>
        <View style={[styles.twoColumns,stackDates&&styles.stackedColumns]}>
          <View style={styles.half}><DateChoice label="Start date *" value={form.startDate} onChange={v=>update('startDate',v)}/></View>
          <View style={styles.half}><TimeChoice label="Start time *" value={form.startTime} onChange={v=>update('startTime',v)}/></View>
        </View>
        <View style={[styles.twoColumns,stackDates&&styles.stackedColumns]}>
          <View style={styles.half}><DateChoice label="End date *" value={form.endDate} onChange={v=>update('endDate',v)}/></View>
          <View style={styles.half}><TimeChoice label="End time *" value={form.endTime} onChange={v=>update('endTime',v)}/></View>
        </View>
        <SelectField label="Country" value={form.country} options={COUNTRY_OPTIONS} searchable onChange={v=>update('country',v)}/>
        <Field label="City" value={form.city} onChange={v=>update('city',v)} placeholder="Accra" maxLength={60}/>
        <Field label="Extra weekly occurrences" value={form.repeatWeeks??'0'} onChange={v=>update('repeatWeeks',v.replace(/\D/g,''))} placeholder="0" maxLength={2} keyboardType="number-pad" helper={'0–26 extra drafts. Each keeps the local event time in '+timeZone+'. Publish each separately.'}/>
        <Options label="Visibility" options={EVENT_VISIBILITY} value={form.visibility} onChange={v=>update('visibility',v)}/>
        <Text style={styles.helper}>All new events start as drafts. Invitations, venue privacy and publication are enforced by the server.</Text>
      </View>:<View style={styles.panel}>
        <Text style={styles.sectionTitle}>Location & scheduling</Text>
        <Field label="City" value={form.city} onChange={v=>update('city',v)} placeholder="Accra" maxLength={60}/>
        <Text style={styles.helper}>Event dates and visibility cannot be changed from this basic native editor. Use the advanced organizer studio for full scheduling and publication controls.</Text>
      </View>}
      <Pressable accessibilityRole="button" disabled={saving||!!resultNotice} onPress={confirmSave} style={[styles.save,saving&&styles.disabled]}>
        {saving?<ActivityIndicator color="#fff"/>:<Text style={styles.saveText}>{editing?'Save event details':'Create unpublished draft'}</Text>}
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.outlined} onPress={()=>navigation.goBack()}><Text style={styles.outlinedText}>Cancel and return</Text></Pressable>
      <Text style={styles.footer}>iEventPlux verifies organizer permissions and subscription limits before any event is created or changed.</Text>
    </ScrollView>
  </KeyboardAvoidingView><ActionDialog prompt={prompt} busy={saving} onDismiss={()=>setPrompt(null)}/></>
}
const baseStyles=StyleSheet.create({
  screen:{flex:1,backgroundColor:theme.colors.bg},content:{padding:12,paddingBottom:32,gap:8},
  center:{flex:1,alignItems:'center',justifyContent:'center',gap:16,padding:22},
  hero:{backgroundColor:mobileDesign.forestDeep,padding:12,borderRadius:14,overflow:'hidden',shadowColor:mobileDesign.forestDeep,shadowOpacity:.17,shadowRadius:16,shadowOffset:{width:0,height:9},elevation:4},kicker:{fontSize:10,color:'#c7f5e4',fontWeight:'900',letterSpacing:1.1},
  title:{fontSize:22,lineHeight:28,color:'#fff',fontWeight:'900',marginTop:8},subtitle:{fontSize:12,lineHeight:20,color:'#d7efe6',marginTop:4},
  orgName:{fontSize:12,fontWeight:'800',color:'#b1f0d5',marginTop:6},
  panel:{borderRadius:12,backgroundColor:'#fff',borderColor:theme.colors.border,borderWidth:1,padding:10,gap:8},
  sectionTitle:{fontSize:18,fontWeight:'900',color:theme.colors.text,marginBottom:2},
  field:{gap:7},label:{fontSize:12,fontWeight:'800',color:theme.colors.text},
  input:{minHeight:48,backgroundColor:theme.colors.bg,borderWidth:1,borderColor:theme.colors.border,borderRadius:13,paddingVertical:10,paddingHorizontal:12,color:theme.colors.text,fontSize:14},
  multiline:{minHeight:92},helper:{fontSize:11,color:theme.colors.textMuted,lineHeight:19},
  optionRow:{flexDirection:'row',flexWrap:'wrap',gap:8},option:{paddingHorizontal:12,paddingVertical:10,borderRadius:13,borderWidth:1,borderColor:theme.colors.border,minHeight:44,justifyContent:'center'},
  optionSelected:{backgroundColor:theme.web.tealSoft,borderColor:theme.colors.primary},
  optionText:{fontSize:12,fontWeight:'800',color:theme.colors.textMuted},optionTextSelected:{color:theme.colors.primary},
  twoColumns:{flexDirection:'row',gap:8},stackedColumns:{flexDirection:'column'},half:{flex:1,minWidth:0},
  errorBox:{padding:13,backgroundColor:'#fff2f1',borderRadius:13},error:{color:theme.colors.danger,fontSize:12,lineHeight:19},
  notice:{fontSize:12,color:theme.colors.primary,fontWeight:'800'},
  save:{minHeight:52,backgroundColor:theme.colors.primary,borderRadius:15,alignItems:'center',justifyContent:'center'},
  saveText:{fontSize:14,fontWeight:'900',color:'#fff'},disabled:{opacity:.55},
  outlined:{minHeight:49,alignItems:'center',justifyContent:'center',borderRadius:15,borderWidth:1,borderColor:theme.colors.border,backgroundColor:'#fff'},
  outlinedText:{color:theme.colors.text,fontWeight:'800'},footer:{textAlign:'center',fontSize:11,lineHeight:18,color:theme.colors.textMuted},
})
