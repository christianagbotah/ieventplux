import {probeStreamReadiness} from '../src/server/cloudflare-stream-readiness'
// Operator-only read probe. No DNS token discovery or file access. The caller
// supplies project-specific CF_STREAM variables through approved configuration.
const result=await probeStreamReadiness({accountId:process.env.CF_STREAM_ACCOUNT_ID,apiToken:process.env.CF_STREAM_API_TOKEN})
console.log(JSON.stringify(result))
if(result.readAccess!=='VERIFIED')process.exitCode=1
