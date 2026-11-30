import {NextRequest,NextResponse} from 'next/server'
import {authenticateSandboxWebhook,readBoundedWebhook,sandboxWebhookConfig,classifySandboxWebhook} from '@/server/paystack-sandbox-ingress'
import {storeAuthenticatedSandboxNotification} from '@/server/services/platform-sandbox-attempts'

export const runtime='nodejs'
const reply=(status:number)=>new NextResponse(null,{status,headers:{'Cache-Control':'no-store'}})
export async function POST(req:NextRequest){
 if(!sandboxWebhookConfig(process.env).enabled)return reply(503)
 let raw:Uint8Array
 try{raw=await readBoundedWebhook(req)}catch{return reply(413)}
 if(!authenticateSandboxWebhook(raw,req.headers,process.env))return reply(401)
 let event:ReturnType<typeof classifySandboxWebhook>
 try{event=classifySandboxWebhook(raw)}catch{return reply(400)}
 if(!event)return reply(200)
 try{
  // Store only the minimum event identity. No ticket, invoice, stock or
  // ledger mutation is permitted by this endpoint.
  await storeAuthenticatedSandboxNotification(event)
  return reply(200)
 }catch{return reply(503)}
}
