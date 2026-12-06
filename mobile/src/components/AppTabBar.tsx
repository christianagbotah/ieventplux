import {darkSurface} from '../lib/appearance-policy'
/** Always-visible, safe-area-aware mobile primary navigation. */
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MAIN_TABS, type MainTabRoute } from '../lib/main-tabs'
import { theme } from '../theme'

type IconName = (typeof MAIN_TABS)[number]['icon']

function TabIcon({ name, selected, dark=false }: { name: IconName; selected: boolean; dark?:boolean }) {
  const color = dark?(selected?darkSurface.accent:darkSurface.muted):selected ? theme.colors.primary : theme.colors.textMuted
  const common = { stroke: color, strokeWidth: 1.85, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' }
  return <Svg width={23} height={23} viewBox="0 0 24 24" accessibilityElementsHidden>
    {name === 'compass' ? <>
      <Circle cx="12" cy="12" r="9" {...common} />
      <Path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z" {...common} />
    </> : name === 'users' ? <>
      <Circle cx="9" cy="8" r="3" {...common} />
      <Path d="M3 20v-1.5c0-3 2.5-5 6-5s6 2 6 5V20M16 5.5a3 3 0 0 1 0 5.5M18 14c2.3.5 3 2.2 3 4.5V20" {...common} />
    </> : name === 'plus' ? <Path d="M12 5v14M5 12h14" {...common} stroke="#fff" strokeWidth={2.4} /> : name === 'bag' ? <>
      <Rect x="3.5" y="7.5" width="17" height="14" rx="2.4" {...common} />
      <Path d="M8.5 9V6a3.5 3.5 0 0 1 7 0v3" {...common} />
    </> : name === 'ticket' ? <>
      <Path d="M4 5h16a1 1 0 0 1 1 1v3a3 3 0 0 0 0 6v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a3 3 0 0 0 0-6V6a1 1 0 0 1 1-1zM14 5v2M14 10v4M14 17v2" {...common} />
    </> : <>
      <Circle cx="12" cy="8" r="3.5" {...common} />
      <Path d="M5.5 20v-1.6c0-3 2.9-5 6.5-5s6.5 2 6.5 5V20" {...common} />
    </>}
  </Svg>
}

export function AppTabBar({ active, onSelect, dark=false }: { active: MainTabRoute; onSelect: (route: MainTabRoute) => void; dark?:boolean }) {
  const insets = useSafeAreaInsets()
  const {fontScale,width}=useWindowDimensions()
  const expanded=fontScale>=1.3||width<340
  return <View style={[styles.outer, dark&&{backgroundColor:darkSurface.card,borderColor:darkSurface.border}, expanded&&styles.outerExpanded, { paddingBottom: Math.max(insets.bottom, 4) }]} accessibilityRole="tablist">
    {MAIN_TABS.map(tab => {
      const selected = tab.route === active
      return <Pressable key={tab.route} accessibilityRole="tab" accessibilityLabel={tab.label}
        accessibilityState={{ selected }} onPress={() => onSelect(tab.route)}
        style={({ pressed }) => [styles.tab, expanded&&styles.tabExpanded, pressed && styles.pressed]}>
        <View style={[styles.iconBox, selected && styles.selectedIcon,selected&&dark&&{backgroundColor:darkSurface.soft},tab.route==='CreateHub'&&styles.createIcon]}>
          <TabIcon name={tab.icon} selected={selected} dark={dark}/>
        </View>
        <Text allowFontScaling numberOfLines={expanded?2:1} adjustsFontSizeToFit={!expanded} minimumFontScale={0.85} style={[styles.label, selected && styles.selectedLabel,dark&&{color:selected?darkSurface.accent:darkSurface.muted}]}>{tab.label}</Text>
        <View style={[styles.indicator,selected&&styles.indicatorActive]}/>
      </Pressable>
    })}
  </View>
}

const styles = StyleSheet.create({
  outer: {
    flexDirection:'row',alignItems:'center',backgroundColor:'#ffffff',
    borderTopWidth:StyleSheet.hairlineWidth,borderColor:theme.colors.border,
    paddingTop:4,paddingHorizontal:3,
    elevation:1,
  },
  outerExpanded:{flexWrap:'wrap'},
  tabExpanded:{flex:0,width:'33.333%'},
  tab:{flex:1,minWidth:0,minHeight:48,alignItems:'center',justifyContent:'center',gap:2,paddingHorizontal:1},
  iconBox:{height:25,minWidth:32,alignItems:'center',justifyContent:'center',borderRadius:14},
  selectedIcon:{backgroundColor:'#e9f7f2'},
  createIcon:{backgroundColor:theme.colors.primary,minWidth:38,height:30,borderRadius:12},
  label:{maxWidth:"100%",fontSize:11,lineHeight:15,textAlign:'center',fontWeight:'600',color:theme.colors.textMuted,letterSpacing:-.1},
  selectedLabel:{color:theme.colors.primaryDark,fontWeight:'700'},
  indicator:{height:2,width:12,borderRadius:2,backgroundColor:'transparent'},
  indicatorActive:{backgroundColor:theme.colors.primary},
  pressed:{opacity:.68},
})
