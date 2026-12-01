import type {ReactNode} from 'react'
import {Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native'
import {useAdaptiveStyles} from './AppearanceProvider'
import {mobileDesign} from './PremiumUI'

export function CompactActionRow({children}:{children:ReactNode}){
 const {width,fontScale}=useWindowDimensions()
 return <View style={[styles.row,(width<340||fontScale>1.25)&&styles.stack]}>{children}</View>
}
export function CompactAction({label,onPress,disabled=false,selected,destructive=false,primary=false}:{label:string;onPress:()=>void;disabled?:boolean;selected?:boolean;destructive?:boolean;primary?:boolean}){
 const s=useAdaptiveStyles(styles)
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress} style={({pressed})=>[s.action,primary&&s.primary,selected===true&&s.selected,(pressed||disabled)&&{opacity:.6}]}>
  <Text style={[s.label,primary&&s.primaryText,destructive&&s.danger]}>{label}</Text>
 </Pressable>
}
const styles=StyleSheet.create({
 row:{flexDirection:'row',gap:6,alignItems:'stretch'},stack:{flexDirection:'column'},
 action:{flex:1,minWidth:0,minHeight:44,paddingHorizontal:8,paddingVertical:6,justifyContent:'center',alignItems:'center',borderRadius:9},
 selected:{backgroundColor:mobileDesign.mintSoft},
 primary:{backgroundColor:mobileDesign.emerald},
 label:{fontSize:13,fontWeight:'700',color:mobileDesign.emerald,textAlign:'center'},
 primaryText:{color:'#fff'},danger:{color:'#a73530'}
})
