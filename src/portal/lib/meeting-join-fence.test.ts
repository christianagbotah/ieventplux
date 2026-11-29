import {expect,test} from 'bun:test'
import {guardedMeetingJoin} from './meeting-join-fence'
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r});return {promise,resolve}}
test('admission revoked while permission prompt is open never requests token',async()=>{let active=true,calls=0;const gate=deferred<void>();const attempt=guardedMeetingJoin(()=>active,()=>gate.promise,async()=>++calls);active=false;gate.resolve();expect(await attempt).toBeUndefined();expect(calls).toBe(0)})
test('late token cannot reconnect a departed room or changed account',async()=>{let active=true;const gate=deferred<string>();const attempt=guardedMeetingJoin(()=>active,async()=>{},()=>gate.promise);await Promise.resolve();active=false;gate.resolve('late');expect(await attempt).toBeUndefined()})
test('current request succeeds and initial denial does not activate devices',async()=>{let calls=0;expect(await guardedMeetingJoin(()=>false,async()=>{calls++},async()=>{calls++;return 'token'})).toBeUndefined();expect(calls).toBe(0);expect(await guardedMeetingJoin(()=>true,async()=>{},async()=>'token')).toBe('token')})
