/** An explicit organization link must not silently display another tenant. */
export function selectWorkspaceOrg<T extends {orgId:string}>(memberships:readonly T[],activeOrgId:string|null|undefined,requestedOrgId:string|null){
 if(requestedOrgId!==null)return memberships.find(m=>m.orgId===requestedOrgId)??null
 return memberships.find(m=>m.orgId===activeOrgId)??memberships[0]??null
}

/** Keep the currently displayed tenant explicit on internal workspace links. */
export function organizerSectionRoute(orgId: string, section: string, extra: Record<string,string> = {}): string {
 const params = new URLSearchParams(extra)
 params.set('tab', section)
 params.set('orgId', orgId)
 return '/organizer?' + params.toString()
}
