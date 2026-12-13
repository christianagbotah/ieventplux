import {privateReplayUrls} from '../../mobile/src/lib/private-replay-player'
import {streamAccountIdValid,streamApiTokenValid} from './cloudflare-stream-readiness'
import {configuredReplayBudget} from './stream-replay-budget'

const FLAGS=['IEVENTPLUX_STREAM_CERTIFICATION_ENABLED','IEVENTPLUX_STREAM_REPLAY_CERTIFICATION_ENABLED','IEVENTPLUX_STREAM_REPLAY_PLAYER_CERTIFICATION_ENABLED'] as const

/** Reports only configuration categories. Never reads files, reaches a provider,
 * grants access, writes state, or reports any setting value. */
export function privateReplayPreflight(settings:Record<string,string|undefined>){
 const blockers:string[]=[]
 const check=(key:string,valid:(value:string)=>boolean,disabled='invalid')=>{
  const value=settings[key]
  if(!value)blockers.push(key+':missing')
  else if(!valid(value))blockers.push(key+':'+disabled)
 }
 check('CF_STREAM_ACCOUNT_ID',streamAccountIdValid)
 check('CF_STREAM_API_TOKEN',streamApiTokenValid)
 check('CF_STREAM_PLAYER_HOST',host=>{
  try{privateReplayUrls(host,'fixture.fixture.fixture');return true}catch{return false}
 })
 for(const flag of FLAGS)check(flag,value=>value==='yes','off')
 check('IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES',value=>configuredReplayBudget(value)!==null)
 return {
  configuration:blockers.length?'BLOCKED':'COMPLETE',
  blockers,
  providerPlayback:'NOT_TESTED',
  publicRelease:'NOT_AUTHORIZED',
 } as const
}
