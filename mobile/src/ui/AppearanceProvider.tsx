import {createContext,useContext,useEffect,useMemo,useRef,useState,type ComponentType,type ReactNode} from 'react'
import {StyleSheet,useColorScheme} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {adaptiveColor,appearancePreference,prefersDark,type AppearancePreference} from '../lib/appearance-policy'
const KEY='ieventplux.appearance.v1'
const Preference=createContext<{preference:AppearancePreference;dark:boolean;ready:boolean;setPreference:(value:AppearancePreference)=>void}>({preference:'system',dark:false,ready:false,setPreference:()=>{}})
const Surface=createContext<boolean|null>(null)
export function AppearanceProvider({children}:{children:ReactNode}){
 const system=useColorScheme(),[preference,update]=useState<AppearancePreference>('system'),[ready,setReady]=useState(false),writes=useRef(Promise.resolve())
 useEffect(()=>{let alive=true;void AsyncStorage.getItem(KEY).then(value=>{if(alive)update(appearancePreference(value))}).catch(()=>{}).finally(()=>{if(alive)setReady(true)});return()=>{alive=false}},[])
 function setPreference(value:AppearancePreference){if(!ready)return;update(value);writes.current=writes.current.catch(()=>{}).then(()=>AsyncStorage.setItem(KEY,value)).catch(()=>{})}
 return <Preference.Provider value={{preference,dark:prefersDark(preference,system),ready,setPreference}}>{children}</Preference.Provider>
}
export const useAppearance=()=>useContext(Preference)
export function LightSurface({children}:{children:ReactNode}){return <Surface.Provider value={false}>{children}</Surface.Provider>}
export function withDarkSurface<P extends object>(Component:ComponentType<P>){
 return function AdaptiveScreen(props:P){const {dark}=useAppearance();return <Surface.Provider value={dark}><Component {...props}/></Surface.Provider>}
}
export function useAdaptiveStyles<T extends object>(base:T):T{
 const override=useContext(Surface)
 const {dark:globalDark}=useAppearance()
 const dark=override??globalDark
 return useMemo(()=>{
  if(!dark)return base
  return Object.fromEntries(Object.entries(base).map(([key,style])=>{
   const flat=StyleSheet.flatten(style) as Record<string,unknown>
   return [key,Object.fromEntries(Object.entries(flat??{}).map(([property,value])=>[property,typeof value==='string'?adaptiveColor(property,value):value]))]
  })) as unknown as T
 },[base,dark])
}
