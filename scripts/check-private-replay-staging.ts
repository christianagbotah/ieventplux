import {privateReplayPreflight} from '../src/server/private-replay-preflight'

if(process.argv.length!==3||process.argv[2]!=='--staging'){
 console.error('Run only from the authorized iEventPlux staging environment: bun run scripts/check-private-replay-staging.ts --staging')
 process.exitCode=2
}else{
 const readiness=privateReplayPreflight(process.env)
 console.log(JSON.stringify(readiness,null,2))
 process.exitCode=readiness.configuration==='COMPLETE'?0:1
}
