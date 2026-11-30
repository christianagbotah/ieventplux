import type {ReactNode} from 'react'
import {View,StyleSheet,useWindowDimensions} from 'react-native'
export function useCatalogueColumns(){const {width,fontScale}=useWindowDimensions();return width<320||fontScale>1.25?1:width>=1000?4:width>=680?3:2}
export function CatalogueGrid({children}:{children:ReactNode}){return <View style={styles.grid}>{children}</View>}
export function CatalogueCell({children}:{children:ReactNode}){const columns=useCatalogueColumns();return <View style={{width:columns===1?'100%':columns===2?'48.5%':columns===3?'32%':'24%',minWidth:0}}>{children}</View>}
const styles=StyleSheet.create({grid:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'stretch'}})
