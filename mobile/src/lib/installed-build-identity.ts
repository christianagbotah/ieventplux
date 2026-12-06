/** Display installed bundle metadata only; never imply an installed QA build from remote release state. */
export function installedBuildIdentity(version:unknown,revision:unknown):string{
 const v=typeof version==='string'&&/^[0-9]+(?:\.[0-9]+){1,3}(?:[-+][a-zA-Z0-9.-]+)?$/.test(version)?version:'unknown'
 const sha=typeof revision==='string'&&/^[0-9a-f]{7,40}$/.test(revision)?revision.slice(0,7):null
 return 'Version '+v+(sha?' · Build '+sha:' · Build not embedded')
}
