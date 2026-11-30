import {Pressable,StyleSheet} from 'react-native'
import Svg,{Circle,Path} from 'react-native-svg'
import {useAppearance} from '../ui/AppearanceProvider'
import {darkSurface} from '../lib/appearance-policy'
import {theme} from '../theme'

/** Shows the destination appearance; the action is independent of authentication. */
export function ThemeToggle({inverted=false}:{inverted?:boolean}){
 const {dark,ready,setPreference}=useAppearance()
 const color=inverted?darkSurface.accent:theme.colors.primaryDark
 const label=dark?'Switch to light theme':'Switch to dark theme'
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!ready}} disabled={!ready} onPress={()=>setPreference(dark?'light':'dark')} style={({pressed})=>[styles.control,pressed&&{opacity:.65},!ready&&{opacity:.5}]}>
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
   {dark?<><Circle cx={12} cy={12} r={4}/><Path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>:<Path d="M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"/>}
  </Svg>
 </Pressable>
}
const styles=StyleSheet.create({control:{width:44,height:44,justifyContent:'center',alignItems:'center',borderRadius:22}})
