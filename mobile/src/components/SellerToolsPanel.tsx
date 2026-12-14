import {useState} from 'react'
import {Pressable,StyleSheet,Text,View} from 'react-native'
import Svg,{Path} from 'react-native-svg'
import {sellerToolState} from '../lib/seller-tool-state'
import {darkSurface} from '../lib/appearance-policy'
import {useAppearance} from '../ui/AppearanceProvider'

type Props = {
  status:string
  emailVerified:boolean
  busy:boolean
  onAddProduct:()=>void
  onChangeLogo:()=>void
  onChangeBanner:()=>void
  onPayments:()=>void
  onVerify:()=>void
  onVisibilityChange:()=>void
  onAllStores:()=>void
}

const light={card:'#ffffff',text:'#142231',muted:'#4b5f70',accent:'#08685d',soft:'#e9f7f2',border:'#dae4e8'}
const icons={
  store:'M4 9 6 4h12l2 5v11H4V9zm0 0h16M9 20v-7h6v7',
  image:'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 8h1',
  payment:'M4 6h16v12H4zM4 10h16m-13 4h4',
  visible:'M2.5 12s3-6 9.5-6 9.5 6 9.5 6-3 6-9.5 6-9.5-6-9.5-6zm9.5 2.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  plus:'M12 5v14M5 12h14',
  next:'m9 6 6 6-6 6',
  down:'m6 9 6 6 6-6',
  up:'m6 15 6-6 6 6',
} as const

function Glyph({name,color,size=20}:{name:keyof typeof icons;color:string;size?:number}){
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={icons[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"/>
    </Svg>
  </View>
}

export function SellerToolsPanel(props:Props){
  const {dark}=useAppearance()
  const c=dark?darkSurface:light
  const [appearanceOpen,setAppearanceOpen]=useState(false)
  const state=sellerToolState(props.status,props.emailVerified)
  const warning=props.status==='SUSPENDED'
  const badgeInk=warning?(dark?'#ffc4bc':'#8a3027'):props.status==='ACTIVE'?c.accent:c.text
  const badgeSurface=warning?(dark?'#3e2628':'#fcebe7'):props.status==='ACTIVE'?c.soft:(dark?'#20363d':'#eef2f5')
  type Row = {label:string;hint?:string;icon:keyof typeof icons;onPress:()=>void;disabled?:boolean;expanded?:boolean}
  function row({label,hint,icon,onPress,disabled=false,expanded}:Row){
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{disabled,expanded}} onPress={onPress} disabled={disabled}
      style={({pressed})=>[styles.row,{backgroundColor:pressed?c.soft:undefined,opacity:disabled ? .55 : 1}]}>
      <View style={[styles.rowIcon,{backgroundColor:c.soft}]}><Glyph name={icon} color={c.accent} size={18}/></View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle,{color:c.text}]}>{label}</Text>
        {hint?<Text style={[styles.rowHint,{color:c.muted}]}>{hint}</Text>:null}
      </View>
      <Glyph name={expanded===undefined?'next':expanded?'up':'down'} color={c.accent} size={17}/>
    </Pressable>
  }
  return <View testID="seller-tools-panel" style={[styles.panel,{backgroundColor:c.card,borderColor:c.border}]}>
    <View style={styles.header}>
      <View style={styles.headerTitle}>
        <View style={[styles.headerIcon,{backgroundColor:c.soft}]}><Glyph name="store" color={c.accent}/></View>
        <View style={styles.headerCopy}>
          <Text style={[styles.eyebrow,{color:c.accent}]}>STOREFRONT MANAGEMENT</Text>
          <Text accessibilityRole="header" style={[styles.title,{color:c.text}]}>Seller tools</Text>
        </View>
      </View>
      <View style={[styles.badge,{backgroundColor:badgeSurface}]}><Text style={[styles.badgeText,{color:badgeInk}]}>{state.label}</Text></View>
    </View>
    <Text style={[styles.description,{color:c.muted}]}>{state.description}</Text>
    {state.canEdit?<Pressable accessibilityRole="button" accessibilityLabel="Add product" accessibilityState={{disabled:props.busy}}
      disabled={props.busy} onPress={props.onAddProduct} style={({pressed})=>[styles.primary,{opacity:props.busy || pressed ? .73 : 1}]}>
      <Glyph name="plus" color="#ffffff"/>
      <Text style={styles.primaryLabel}>Add product</Text>
    </Pressable>:null}
    <View style={[styles.rows,{borderColor:c.border}]}>
      {state.canEdit?<><View>
        {row({label:"Store appearance",hint:'Logo and banner',icon:'image',expanded:appearanceOpen,onPress:()=>setAppearanceOpen(!appearanceOpen)})}
        {appearanceOpen?<View style={[styles.brandActions,{borderColor:c.border}]}>
          {row({label:'Change store logo',icon:'image',onPress:props.onChangeLogo,disabled:props.busy})}
          {row({label:'Change store banner',icon:'image',onPress:props.onChangeBanner,disabled:props.busy})}
        </View>:null}
      </View>
      <View style={{borderTopColor:c.border,borderTopWidth:StyleSheet.hairlineWidth}}>
        {row({label:"Payments & settlement",icon:'payment',onPress:props.onPayments,disabled:props.busy})}
      </View>
      {state.visibilityAction?<View style={{borderTopColor:c.border,borderTopWidth:StyleSheet.hairlineWidth}}>
        {row({
          label:state.visibilityAction==='verify'?'Verify email to publish':state.visibilityAction==='publish'?'Publish store':'Unpublish store',
          icon:'visible',onPress:state.visibilityAction==='verify'?props.onVerify:props.onVisibilityChange,
          disabled:state.visibilityAction!=='verify'&&props.busy,
        })}
      </View>:null}</>:null}
      <View style={state.canEdit?{borderTopColor:c.border,borderTopWidth:StyleSheet.hairlineWidth}:undefined}>
        {row({label:"All my stores",icon:'store',onPress:props.onAllStores})}
      </View>
    </View>
  </View>
}

const styles=StyleSheet.create({
  panel:{borderWidth:1,borderRadius:18,padding:14,gap:12},
  header:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center',justifyContent:'space-between'},
  headerTitle:{flexDirection:'row',gap:10,alignItems:'center',flexShrink:1},
  headerIcon:{width:42,height:42,borderRadius:14,alignItems:'center',justifyContent:'center'},
  headerCopy:{flexShrink:1},
  eyebrow:{fontSize:10,fontWeight:'800',letterSpacing:1},
  title:{fontSize:22,fontWeight:'800'},
  badge:{alignSelf:'flex-start',borderRadius:14,paddingHorizontal:9,paddingVertical:4},
  badgeText:{fontSize:12,fontWeight:'800'},
  description:{fontSize:14},
  primary:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,minHeight:48,paddingVertical:10,paddingHorizontal:12,borderRadius:12,backgroundColor:'#087568'},
  primaryLabel:{flexShrink:1,fontSize:16,fontWeight:'800',color:'#ffffff',textAlign:'center'},
  rows:{borderWidth:1,borderRadius:13,overflow:'hidden'},
  row:{flexDirection:'row',alignItems:'center',gap:9,minHeight:48,paddingHorizontal:10,paddingVertical:8},
  rowIcon:{width:30,height:30,borderRadius:10,alignItems:'center',justifyContent:'center'},
  rowText:{flex:1,minWidth:0,gap:2},
  rowTitle:{fontSize:14,fontWeight:'700'},
  rowHint:{fontSize:12},
  brandActions:{marginLeft:15,borderLeftWidth:1},
})
