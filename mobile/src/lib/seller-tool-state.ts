type VisibilityAction = 'publish' | 'unpublish' | 'verify'
type SellerToolState = {
  label:string
  description:string
  canEdit:boolean
  visibilityAction:VisibilityAction|null
}
export function sellerToolState(status:string,emailVerified:boolean):SellerToolState{
  switch(status){
    case 'ACTIVE':
      return {label:'Published',description:'Buyers can discover this storefront.',canEdit:true,visibilityAction:'unpublish'}
    case 'DRAFT':
      return {label:'Draft',description:'Only you can see this storefront until you publish it.',canEdit:true,visibilityAction:emailVerified?'publish':'verify'}
    case 'SUSPENDED':
      return {label:'Suspended',description:'Editing and publishing are paused pending platform review.',canEdit:false,visibilityAction:null}
    default:
      return {label:'Unavailable',description:'Store tools are unavailable for this status.',canEdit:false,visibilityAction:null}
  }
}
