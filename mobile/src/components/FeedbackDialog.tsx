import {useCallback,useEffect,useRef,useState} from 'react'
import {AccessibilityInfo,Animated,Easing,Keyboard,Modal,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native'
import {useIsFocused} from '@react-navigation/native'
import {mobileDesign} from '../ui/PremiumUI'
import {feedbackMessage,feedbackDismissMs,type FeedbackKind} from '../lib/feedback-policy'
/** Focus-scoped feedback. A new message is displayed once; errors/info wait for dismissal. */
export function FeedbackDialog({error,notice,kind='success',blocked=false,onDismiss}:{error?:string;notice?:string;kind?:FeedbackKind;blocked?:boolean;onDismiss?:()=>void}){
 const focused=useIsFocused(),message=feedbackMessage(error,notice,kind),key=message?message.kind+':'+message.message:''
 const [dismissed,setDismissed]=useState(''),[ready,setReady]=useState(false),[reduceMotion,setReduceMotion]=useState(false)
 const [progress]=useState(()=>new Animated.Value(0))
 const callback=useRef(onDismiss)
 useEffect(()=>{callback.current=onDismiss},[onDismiss])
 const dismissal=useRef('')
 const dismiss=useCallback(()=>{if(!key||dismissal.current===key)return;dismissal.current=key;setDismissed(key);callback.current?.()},[key])
 useEffect(()=>{let alive=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(alive)setReduceMotion(v)}).catch(()=>{});const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduceMotion);return()=>{alive=false;sub.remove()}},[])
 useEffect(()=>{dismissal.current='';setDismissed('');setReady(false)},[key])
 useEffect(()=>{if(!key||!focused||blocked||dismissed===key){setReady(false);return}const id=setTimeout(()=>setReady(true),220);return()=>clearTimeout(id)},[key,focused,blocked,dismissed])
 const visible=!!message&&focused&&!blocked&&ready&&dismissed!==key
 useEffect(()=>{if(!visible||!message)return;Keyboard.dismiss();progress.setValue(reduceMotion?1:0);const animation=Animated.timing(progress,{toValue:1,duration:reduceMotion?0:210,easing:Easing.out(Easing.cubic),useNativeDriver:true});animation.start();const ms=feedbackDismissMs(message.kind);const timer=ms===null?null:setTimeout(dismiss,ms);return()=>{animation.stop();if(timer!==null)clearTimeout(timer)}},[visible,key,reduceMotion,progress,dismiss])
 if(!message)return null
 const success=message.kind==='success',failure=message.kind==='error'
 return <Modal transparent visible={visible} animationType="fade" onRequestClose={dismiss} onShow={()=>AccessibilityInfo.announceForAccessibility((success?'Success. ':failure?'Error. ':'Information. ')+message.message)}><View style={s.backdrop} accessibilityViewIsModal><Animated.View style={[s.panel,{opacity:progress,transform:[{scale:progress.interpolate({inputRange:[0,1],outputRange:[.96,1]})}]}]}><ScrollView bounces={false} style={s.scroll} contentContainerStyle={s.content}><View style={[s.symbol,failure?s.red:success?s.green:s.blue]}><Text style={[s.glyph,{color:failure?'#b3261e':success?mobileDesign.emerald:'#23559b'}]}>{failure?'!':success?'✓':'i'}</Text></View><Text accessibilityRole="header" style={s.title}>{failure?'Something went wrong':success?'Successful':'Information'}</Text><Text selectable style={s.message}>{message.message}</Text>{success?<Text style={s.hint}>Closes automatically</Text>:null}<Pressable accessibilityRole="button" onPress={dismiss} style={[s.button,failure&&s.errorButton]}><Text style={s.buttonText}>{success?'Done':'Close'}</Text></Pressable></ScrollView></Animated.View></View></Modal>
}
const s=StyleSheet.create({backdrop:{flex:1,alignItems:'center',justifyContent:'center',padding:22,backgroundColor:'rgba(9,21,33,.58)'},panel:{width:'100%',maxWidth:400,maxHeight:'85%',borderRadius:26,backgroundColor:'#fff',elevation:12,overflow:'hidden'},scroll:{flexGrow:0},content:{padding:24,gap:12,alignItems:'center'},symbol:{width:60,height:60,borderRadius:30,alignItems:'center',justifyContent:'center'},green:{backgroundColor:'#e3f6ec'},red:{backgroundColor:'#fcebea'},blue:{backgroundColor:'#e8f0fc'},glyph:{fontSize:30,fontWeight:'800'},title:{fontSize:21,lineHeight:28,fontWeight:'800',color:mobileDesign.ink,textAlign:'center'},message:{fontSize:15,lineHeight:23,color:mobileDesign.inkMuted,textAlign:'center'},hint:{fontSize:12,color:mobileDesign.inkMuted},button:{alignSelf:'stretch',minHeight:48,padding:12,alignItems:'center',justifyContent:'center',backgroundColor:mobileDesign.emerald,borderRadius:14},errorButton:{backgroundColor:'#a52c25'},buttonText:{color:'#fff',fontSize:15,fontWeight:'700'}})
