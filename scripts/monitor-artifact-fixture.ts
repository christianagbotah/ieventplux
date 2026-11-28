/** Disposable CI-only loopback health responders. Never bind a public socket. */
import {existsSync} from 'node:fs'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_MONITOR_TEST!=='yes')throw Error('CI-only fixture')
const flag=process.env.IEVENTPLUX_MONITOR_FIXTURE_DOWN_FILE
if(!flag)throw Error('Missing isolated state path')
Bun.serve({hostname:'127.0.0.1',port:17890,fetch:()=>Response.json({status:'healthy',database:'up'})})
Bun.serve({hostname:'127.0.0.1',port:17891,fetch:()=>existsSync(flag)?Response.json({status:'down'},{status:503}):Response.json({status:'healthy'})})
Bun.serve({hostname:'127.0.0.1',port:17892,fetch:()=>Response.json({status:'healthy'})})
