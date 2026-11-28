export type FeedbackKind='success'|'error'|'info'
export const SUCCESS_DISMISS_MS=2800
export function feedbackMessage(error?:string,notice?:string,kind:FeedbackKind='success'){
 const message=error?.trim()||notice?.trim();if(!message)return null
 return {kind:error?.trim()?'error' as const:kind,message}
}
export function feedbackDismissMs(kind:FeedbackKind){return kind==='success'?SUCCESS_DISMISS_MS:null}
