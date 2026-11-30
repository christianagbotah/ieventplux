export type AppearancePreference='system'|'light'|'dark'
export const DARK_SURFACE_ROUTES=['Discover','CreateHub','Following','LiveHub','Notifications','Account','AccountSettings','Services','ServiceEnquiries','TransportCharterPlanner','TransportDriverRoster','Marketplace','MarketplaceStore','SellerStudio','Login','DirectMessages','MyTickets','PersonalMeetings','MeetingAccess','EventDetail','OrganizerStudio','EditProfile','Register','AwardsStudio','EventProgramme','SellerPaymentSettings','SellerProduct','VerifyEmail','OrganizerProfileEditor','EventManagement','EventCompetitions','EventNetwork','EventCommunity','EventEditor','CreateOrganizer'] as const
export function appearancePreference(value:unknown):AppearancePreference{return value==='light'||value==='dark'?value:'system'}
export function prefersDark(preference:AppearancePreference,system:string|null|undefined){return preference==='dark'||(preference==='system'&&system==='dark')}
export function supportsDarkSurface(route:string|undefined){return DARK_SURFACE_ROUTES.some(name=>name===route)}
export const darkSurface={canvas:'#101a23',card:'#1b2933',text:'#f1f5f9',muted:'#b5c4d1',accent:'#8de0c7',soft:'#203e3b',border:'#405460'} as const
const backgrounds:Record<string,string>={'#fff':darkSurface.card,'#ffffff':darkSurface.card,'#f5f7fa':darkSurface.canvas,'#e9f7f2':darkSurface.soft,'#e7f5f0':darkSurface.soft,'#edf7f4':darkSurface.soft,'#d6f9e9':darkSurface.soft,'#e5eaef':darkSurface.border,'#f5f8f7':darkSurface.soft,'#f5faf7':darkSurface.soft,'#e4f5ed':darkSurface.soft,'#ecfdf5':darkSurface.soft,'#edf4f1':darkSurface.soft,'#c7f3de':darkSurface.soft,'#d5f1e4':darkSurface.soft,'#eff2f8':darkSurface.soft,'#f6f9f8':darkSurface.soft,'#f4f6f8':darkSurface.soft,'#fff5da':'#433221','#fff0ee':'#40282b','#fff1ef':'#40282b','#fff4e9':'#433221','#fff4f0':'#40282b','#f9eeee':'#40282b','#fdf2f2':'#40282b','#fff0ef':'#40282b','#fff0ed':'#40282b','#fff0eb':'#40282b'}
const foregrounds:Record<string,string>={'#065f46':darkSurface.accent,'#35665b':darkSurface.muted,'#77470c':'#ffce94','#8b5318':'#ffce94','#b25a24':'#ffce94','#9e2929':'#ffb4ae','#16382f':darkSurface.text,'#23473b':darkSurface.muted,'#334155':darkSurface.muted,'#64748b':darkSurface.muted,'#146b50':darkSurface.accent,'#3b655c':darkSurface.muted,'#142231':darkSurface.text,'#162333':darkSurface.text,'#5c6d7e':darkSurface.muted,'#59697b':darkSurface.muted,'#087a6d':darkSurface.accent,'#06594f':darkSurface.accent,'#a73530':'#ffb4ae','#a9443e':'#ffb4ae','#dc2626':'#ffb4ae','#b74643':'#ffb4ae'}
const borders:Record<string,string>={'#d8e5e0':darkSurface.border,'#e5eaef':darkSurface.border,'#d6eadf':darkSurface.border,'#d1eadf':darkSurface.border,'#c6e6da':darkSurface.border,'#f1d1d1':'#714448'}
export function adaptiveColor(property:string,value:string){
 const key=value.toLowerCase()
 if(property==='color')return foregrounds[key]??value
 if(property==='backgroundColor')return backgrounds[key]??value
 if(property==='borderColor'||property==='borderTopColor'||property==='borderBottomColor')return borders[key]??value
 return value
}
