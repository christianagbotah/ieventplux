'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Ticket, ShoppingBag, Heart, Bell, UserRound, Share2, Check, RefreshCw, Loader2, Sparkles, CalendarPlus, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { api, ApiClientError } from '../api'
import { navigate, type Route } from '../router'
import { usePortal } from '../store'
import { money, dateLong, relative, humanize, statusTone, initials, countdown } from '../format'
import {QR_ARTWORK_FRACTION,ticketArtworkPath} from '../../../mobile/src/lib/ticket-artwork'
import {ticketClaimLink} from '../../../mobile/src/lib/ticket-transfer-link'
import {appendTicketPage} from '../../../mobile/src/lib/ticket-page'
import {effectiveTicketStatus,ticketStatusLabel,emptyTicketFilter,ticketFilterParams,ticketFilterBounds,matchesTicketFilter,ticketFilterStatuses,ticketFilterYears,ticketFilterMonths,type TicketFilter} from '../../../mobile/src/lib/ticket-lifecycle'
import {nextOrderCursor} from '../../../mobile/src/lib/order-history'
import { EmptyState } from '../components/EventCard'
import SignInContactSettings from '../components/SignInContactSettings'
import AccountSessionOverview from '../components/AccountSessionOverview'
import PushDeviceManager from '../components/PushDeviceManager'
import { cacheTicketList, cacheTicketDetail, readCachedTicketList, readCachedTicketDetail, type CachedTicketDetail, type CachedTicketRow } from '../lib/ticket-cache'

interface TicketRow {
  id: string
  historyOnly?:boolean
  transferredAt?:string
  code: string
  status: string
  checkedInAt?: string | null
  ticketType: { name: string; kind: string; includesVirtualAccess: boolean }
  qrArtworkReady?:boolean
  event: { id: string; title: string; slug: string; coverImageUrl?:string|null; startsAt: string; endsAt: string; status?:string; timezone: string; venue?: { name: string; city?: string | null } | null; org: { name: string } }
}

interface OrderRow {
  id:string
  currency:string
  reference: string
  status: string
  kind: string
  totalMinor: number
  createdAt: string
  event: { title: string; slug: string }
  items: { qty: number; ticketType: { name: string } }[]
}

interface SavedRow {
  kind: string
  event: { id: string; slug: string; title: string; coverImageUrl?: string | null; startsAt: string; city?: string | null; status: string }
}

interface NotificationRow {
  id: string
  type: string
  title: string
  body: string
  link?: string | null
  readAt?: string | null
  createdAt: string
}

export default function Me(props:{route:Route}){
 const owner=usePortal(state=>state.user?.id)
 return <AccountView key={owner??'guest'} {...props}/>
}
function AccountView({ route }: { route: Route }) {
  const { user, memberships, unread, setUnread, booted, setUser } = usePortal()
  const { toast } = useToast()
  const [tab, setTab] = useState(route.query.get('tab') ?? 'tickets')
  const [tickets, setTickets] = useState<TicketRow[] | null>(null)
  const [orders, setOrders] = useState<OrderRow[] | null>(null)
  const [orderCursor,setOrderCursor]=useState<string|null>(null),[orderBusy,setOrderBusy]=useState(false),[orderError,setOrderError]=useState(''),[orderPaging,setOrderPaging]=useState(true)
  const orderLock=useRef(false)
  const [saved, setSaved] = useState<SavedRow[] | null>(null)
  const [following, setFollowing] = useState<{ orgId: string; org: { name: string; slug: string } }[] | null>(null)
  const [notifications, setNotifications] = useState<NotificationRow[] | null>(null)
  const [notificationError, setNotificationError] = useState('')
  const [notificationBusy, setNotificationBusy] = useState(false)
  const [nextNotificationCursor, setNextNotificationCursor] = useState<string | null>(null)
  const [notificationHistory, setNotificationHistory] = useState<(string | null)[]>([null])
  const notificationHistoryRef = useRef<(string | null)[]>([null])
  const notificationRevision = useRef(0)
  const notificationLoading = useRef(false)
  const notificationActionLock=useRef(false)
  const [notificationActing,setNotificationActing]=useState(false)
  const [selectedTicket, setSelectedTicket] = useState<{ row: TicketRow; qrSvg: string; qrPayload: string; offlineCopy?: boolean; savedAt?: string } | null>(null)
  const [ticketsOffline, setTicketsOffline] = useState(false)
  const [ticketPage,setTicketPage]=useState(1),[ticketHasMore,setTicketHasMore]=useState(false)
  const [ticketBusy,setTicketBusy]=useState(false),[ticketError,setTicketError]=useState('')
  const [filter,setFilter]=useState<TicketFilter>(emptyTicketFilter),[filterError,setFilterError]=useState('')
  const activeFilter=useRef<TicketFilter>(emptyTicketFilter)
  const ticketLock=useRef(false),active=useRef(false)
  const owner=user?.id
  useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
  const isCurrent=()=>Boolean(owner&&active.current&&usePortal.getState().user?.id===owner)
  const [transferUrl, setTransferUrl] = useState<string | null>(null)
  const [transferBusy,setTransferBusy]=useState(false),[transferConfirm,setTransferConfirm]=useState(false)
  const transferLock=useRef(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [profile, setProfile] = useState({ displayName: '', phone: '', city: '', bio: '' })
  const [prefs, setPrefs] = useState<Record<string, boolean>>({})
  const preferenceBaseline=useRef<Record<string,boolean>>({})
  const [savingProfile, setSavingProfile] = useState(false)
  const [brandingBusy,setBrandingBusy]=useState(false)
  const brandingLock=useRef(false)
  const [elevated, setElevated] = useState(false)
  const [elevPassword, setElevPassword] = useState('')
  // R24: minute-resolution clock so the wallet's countdowns tick live without a
  // re-render storm — one setState per minute while the view is mounted.
  const [now, setNow] = useState(() => Date.now())

  // Keep deep links and the five-tab mobile navigation in sync without
  // remounting the entire profile view (which would discard in-progress work).
  useEffect(() => {
    const requested = route.query.get('tab') ?? 'tickets'
    if (['tickets', 'orders', 'saved', 'following', 'notifications', 'profile'].includes(requested)) {
      setTab((previous) => previous === requested ? previous : requested)
    }
  }, [route.raw])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!booted) return // session check still in flight — do not bounce yet
    if (!user) {
      navigate('/signin')
      return
    }
    setProfile({ displayName: user.displayName, phone: user.phone ?? '', city: user.city ?? '', bio: user.bio ?? '' })
    const next={ email: true, push: false, sms: Boolean(user.phone), marketing: false, ...user.notifPrefs }
    preferenceBaseline.current=next;setPrefs(next)
  // Branding refresh must not discard unrelated unsaved profile fields.
  }, [user?.id, user?.displayName, user?.phone, user?.city, user?.bio, user?.notifPrefs, booted])

  const loadTickets = useCallback(async () => {
    if(!owner||ticketLock.current)return
    ticketLock.current=true;setTicketBusy(true);setTicketError('')
    const current=()=>active.current&&usePortal.getState().user?.id===owner
    try{
      const query=ticketFilterParams(activeFilter.current)
      const data=await api.get<{items:TicketRow[];page:number;hasMore:boolean}>('/tickets?page=1&pageSize=20&history=1'+(query?'&'+query:''))
      if(!current())return
      setTickets(data.items);setTicketsOffline(false);setTicketPage(data.page);setTicketHasMore(data.hasMore)
      if(!query)cacheTicketList(owner,data.items as CachedTicketRow[])
    }catch(err){
      if(!current())return
      // A rejected or expired session is not an offline ticket entitlement.
      const cached=err instanceof ApiClientError&&err.code==='NETWORK_ERROR'?readCachedTicketList(owner):null
      setTicketHasMore(false)
      if(cached?.rows.length){setTickets((cached.rows as TicketRow[]).filter(t=>matchesTicketFilter(t,activeFilter.current)));setTicketsOffline(true)}
      else{setTickets([]);setTicketsOffline(false);setTicketError(err instanceof Error?err.message:'Could not load your tickets.')}
    }finally{ticketLock.current=false;if(current())setTicketBusy(false)}
  }, [owner])
  const loadMoreTickets=async()=>{
    if(!owner||ticketLock.current||!ticketHasMore||ticketsOffline||!tickets)return
    ticketLock.current=true;setTicketBusy(true);setTicketError('')
    try{
      const query=ticketFilterParams(activeFilter.current)
      const data=await api.get<{items:TicketRow[];page:number;hasMore:boolean}>('/tickets?page='+(ticketPage+1)+'&pageSize=20&history=1'+(query?'&'+query:''))
      if(!isCurrent())return
      if(data.page!==ticketPage+1)throw Error('Unexpected ticket page. Refresh to continue.')
      const rows=appendTicketPage(tickets,data.items)
      setTickets(rows);setTicketPage(data.page);setTicketHasMore(data.hasMore)
      if(!query)cacheTicketList(owner,rows as CachedTicketRow[])
    }catch(err){if(isCurrent())setTicketError(err instanceof Error?err.message:'Could not load more tickets.')}
    finally{ticketLock.current=false;if(isCurrent())setTicketBusy(false)}
  }

  const loadOrders = useCallback(async(before:string|null=null)=>{
    if(!owner||orderLock.current)return
    orderLock.current=true;setOrderBusy(true);setOrderError('')
    const current=()=>active.current&&usePortal.getState().user?.id===owner
    try{
      const data=await api.get<{items:OrderRow[];hasMore?:boolean;nextCursor?:string|null}>('/orders?'+new URLSearchParams({expectedUserId:owner,pageSize:'20',...(before?{before}:{})}).toString())
      if(!current())return
      setOrderCursor(nextOrderCursor(data,before));setOrderPaging(typeof data.hasMore==='boolean')
      setOrders(prev=>before?Array.from(new Map([...(prev??[]),...data.items].map(row=>[row.reference,row])).values()):data.items)
    }catch(err){if(current()){setOrderError(err instanceof Error?err.message:'Could not load orders.');if(!before){setOrders([]);setOrderCursor(null)}}}
    finally{orderLock.current=false;if(current())setOrderBusy(false)}
  },[owner])

  const loadOthers = useCallback(async () => {
    const [savedData, followingData] = await Promise.all([
      api.get<{ items: SavedRow[] }>('/social/saved').catch(() => ({ items: [] })),
      api.get<{ items: { orgId: string; org: { name: string; slug: string } }[] }>('/social/following').catch(() => ({ items: [] })),
    ])
    setSaved(savedData.items)
    setFollowing(followingData.items.filter((item) => Boolean(item.orgId && item.org)))
  }, [])

  useEffect(() => {
    if (!user) return
    if (tab === 'tickets' && tickets === null) void loadTickets()
    if (tab === 'orders' && orders === null) void loadOrders()
    if (['saved', 'following'].includes(tab)) void loadOthers()
  }, [tab, user, tickets, orders, loadTickets, loadOrders, loadOthers])

  const notificationUserId = user?.id
  const loadNotifications = useCallback(async (history = notificationHistoryRef.current) => {
    if (!notificationUserId||notificationActionLock.current) return
    const revision = ++notificationRevision.current
    notificationLoading.current = true
    setNotificationBusy(true)
    const cursor = history[history.length - 1]
    const path = '/notifications?pageSize=20&expectedUserId='+encodeURIComponent(notificationUserId) + (cursor ? '&before=' + encodeURIComponent(cursor) : '')
    const current = () => revision === notificationRevision.current && usePortal.getState().user?.id === notificationUserId
    try {
      const result = await api.get<{ items: NotificationRow[]; unread: number; nextCursor?: string | null }>(path)
      if (!current()) return
      notificationHistoryRef.current = history
      setNotificationHistory(history)
      setNextNotificationCursor(result.nextCursor ?? null)
      setNotifications(result.items); setUnread(result.unread); setNotificationError('')
    } catch (err) {
      if (current()) setNotificationError(err instanceof Error ? err.message : 'Could not load notifications.')
    } finally {
      if (current()) { notificationLoading.current = false; setNotificationBusy(false) }
    }
  }, [notificationUserId, setUnread])
  useEffect(() => {
    if (!notificationUserId || tab !== 'notifications') return
    const refresh = () => { if (!notificationLoading.current) void loadNotifications() }
    refresh()
    window.addEventListener('ievx:notifications-changed', refresh)
    return () => {
      window.removeEventListener('ievx:notifications-changed', refresh)
      notificationRevision.current++
      notificationLoading.current = false
    }
  }, [notificationUserId, tab, loadNotifications])

  const openTicket = async (row: TicketRow) => {
    if(row.historyOnly)return
    if(!owner||!isCurrent())return
    try {
      const detail = await api.get<{ ticket: TicketRow & { qrSvg: string; qrPayload: string } }>(`/tickets/${row.id}?lifecycle=1`)
      if(!isCurrent()||detail.ticket.id!==row.id)return
      setSelectedTicket({ row: detail.ticket, qrSvg: detail.ticket.qrSvg, qrPayload: detail.ticket.qrPayload, offlineCopy: false })
      setTransferUrl(null);setTransferConfirm(false)
      setCopiedCode(false)
      // Saved the moment it is seen — this exact QR stays scannable offline.
      cacheTicketDetail(owner,{ row: detail.ticket as unknown as CachedTicketRow, qrSvg: detail.ticket.qrSvg, qrPayload: detail.ticket.qrPayload })
    } catch (err) {
      if(!isCurrent())return
      const cached: CachedTicketDetail | null = err instanceof ApiClientError&&err.code==='NETWORK_ERROR'?readCachedTicketDetail(owner,row.id):null
      if (cached) {
        setSelectedTicket({ row: cached.row as TicketRow, qrSvg: cached.qrSvg, qrPayload: cached.qrPayload, offlineCopy: true, savedAt: cached.savedAt })
        setTransferUrl(null);setTransferConfirm(false)
        setCopiedCode(false)
        return
      }
      toast({ description: err instanceof Error?err.message:'Could not load the ticket. Connect and retry.', variant: 'destructive' })
    }
  }

  const createTransfer = async () => {
    if(!owner||!isCurrent()||!selectedTicket||selectedTicket.offlineCopy||effectiveTicketStatus(selectedTicket.row)!=='VALID'||transferLock.current)return
    const id=selectedTicket.row.id
    transferLock.current=true;setTransferBusy(true);setTransferUrl(null)
    try {
      const result = await api.post<{ transferToken: string }>(`/tickets/${encodeURIComponent(id)}`, { action: 'transfer',expectedUserId:owner })
      if(!isCurrent())return
      const link=ticketClaimLink(window.location.origin,result.transferToken)
      if(!link)throw Error('Secure transfer link unavailable.')
      setTransferUrl(link);setTransferConfirm(false)
      let copied=false
      try{await navigator.clipboard.writeText(link);copied=true}catch{/* manual copying is available */}
      if(isCurrent())toast({ title:'Transfer link ready',description:copied?'Copied to clipboard. Share only with the intended recipient.':'Select and copy the link below. Share only with the intended recipient.' })
    } catch (err) {
      if(isCurrent())toast({ description: err instanceof Error ? err.message : 'Could not create the transfer.', variant: 'destructive' })
    }finally{transferLock.current=false;if(isCurrent())setTransferBusy(false)}
  }

  const acknowledgeNotification=async(id?:string)=>{
    if(!notificationUserId||!isCurrent()||notificationActionLock.current||notificationLoading.current)return false
    notificationActionLock.current=true;setNotificationActing(true);setNotificationError('')
    try{
      const result=await api.post<{ok:boolean;unread:number}>('/notifications',id?{id,expectedUserId:notificationUserId}:{all:true,expectedUserId:notificationUserId})
      if(!isCurrent()||result.ok!==true)return false
      setUnread(result.unread)
      const stamp=new Date().toISOString()
      setNotifications(rows=>rows?.map(row=>(!id||row.id===id)&&!row.readAt?{...row,readAt:stamp}:row)??null)
      return true
    }catch(err){if(isCurrent())setNotificationError(err instanceof Error?err.message:'Could not mark notifications read.');return false}
    finally{notificationActionLock.current=false;if(isCurrent()){setNotificationActing(false);void loadNotifications()}}
  }
  const markAllRead=()=>acknowledgeNotification()

  const uploadBranding=async(file:File|undefined,purpose:'avatar'|'banner')=>{
    if(!file||!user||brandingLock.current)return
    const owner=user.id
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1||file.size>5*1024*1024){toast({description:'Choose a JPG, PNG or WebP image up to 5 MB.',variant:'destructive'});return}
    brandingLock.current=true;setBrandingBusy(true)
    try{const form=new FormData();form.append('file',file);form.append('purpose',purpose);form.append('expectedUserId',owner);const result=await api.upload<{url:string}>('/auth/branding',form);const current=usePortal.getState().user;if(current?.id===owner)setUser({...current,...(purpose==='avatar'?{avatarUrl:result.url}:{bannerUrl:result.url})});toast({title:'Profile image saved'})}catch(e){toast({description:e instanceof Error?e.message:'Image upload failed.',variant:'destructive'})}finally{brandingLock.current=false;setBrandingBusy(false)}
  }
  const saveProfile = async () => {
    setSavingProfile(true)
    try {
      const changed=Object.fromEntries(Object.entries(prefs).filter(([key,value])=>preferenceBaseline.current[key]!==value))
      await api.post('/auth/profile', { expectedUserId:user?.id,displayName: profile.displayName, phone: profile.phone || null, city: profile.city || null, bio: profile.bio, notifPrefs: changed })
      preferenceBaseline.current={...prefs}
      await api.post('/messages/consent', { channel: 'SMS', grant: prefs.marketing }).catch(() => {})
      toast({ title: 'Profile saved', description: prefs.marketing ? undefined : 'Marketing SMS unsubscribed.' })
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Could not save the profile.', variant: 'destructive' })
    } finally {
      setSavingProfile(false)
    }
  }

  const doElevate = async () => {
    try {
      await api.post('/auth/elevate', { password: elevPassword })
      setElevated(true)
      setElevPassword('')
      toast({ title: 'Privileged access confirmed', description: 'Financial actions are unlocked for 10 minutes.' })
    } catch {
      toast({ description: 'Incorrect password.', variant: 'destructive' })
    }
  }

  if (!user) return null

  // R24: split the wallet into Upcoming (soonest first) and Past (most recent
  // first). A ticket is "upcoming" while its event has not ENDED — an event in
  // progress stays up top with its countdown reading "happening now". endsAt
  // falls back to startsAt defensively even though the API always returns it,
  // so the offline-cached rows group identically to the fresh ones.
  const eventEnd = (t: TicketRow) => new Date(t.event.endsAt ?? t.event.startsAt).getTime()
  const upcomingTickets = (tickets ?? [])
    .filter((t) => eventEnd(t) > now&&effectiveTicketStatus(t,now)==='VALID')
    .sort((a, b) => a.event.startsAt.localeCompare(b.event.startsAt))
  const pastTickets = (tickets ?? [])
    .filter((t) => eventEnd(t) <= now||effectiveTicketStatus(t,now)!=='VALID')
    .sort((a, b) => b.event.startsAt.localeCompare(a.event.startsAt))
  const nextUp = upcomingTickets[0]

  /** One wallet row — shared by the Upcoming and Past sections. */
  const ticketRow = (t: TicketRow, opts: { countdownChip?: boolean; muted?: boolean } = {}) => t.historyOnly?(
    <div key={t.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
      <div className="min-w-0 flex-1"><p className="font-semibold break-words">{t.event.title}</p><p className="text-xs text-muted-foreground">{t.ticketType.name} · {dateLong(t.event.startsAt,t.event.timezone)}</p><p className="text-xs text-muted-foreground">Transferred{t.transferredAt?' · '+dateLong(t.transferredAt,'UTC'):''} · Not valid for admission</p></div>
      <Badge variant="secondary">Transferred</Badge>
    </div>
  ):(
    <button
      key={t.id}
      className={`flex w-full items-center gap-3 rounded-xl bg-card p-3 text-left ievx-card-hover${opts.muted ? ' opacity-75 hover:opacity-100' : ''}`}
      onClick={() => void openTicket(t)}
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10">
        <Ticket className="h-6 w-6 text-primary" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{t.event.title}</p>
        <p className="text-xs text-muted-foreground">{t.ticketType.name} · {dateLong(t.event.startsAt, t.event.timezone)}</p>
        <p className="text-xs text-muted-foreground">{t.event.venue?.name ?? 'Online'} · <span className="font-mono">{t.code}</span></p>
      </div>
      <div className="flex flex-col items-end gap-1.5 shrink-0">
        {opts.countdownChip && (() => {
          const cd = countdown(t.event.startsAt)
          return <span className="text-[11px] font-bold tabular-nums text-primary" aria-label={`Starts ${cd}`}>{cd === 'happening now' ? cd : `in ${cd}`}</span>
        })()}
        <Badge variant={effectiveTicketStatus(t,now) === 'VALID' ? 'default' : 'secondary'} className="relative overflow-visible capitalize">
          {ticketStatusLabel(effectiveTicketStatus(t,now))}
          {effectiveTicketStatus(t,now) === 'VALID' && !opts.muted && <span className="efx-badge-ping__ping" aria-hidden />}
        </Badge>
      </div>
    </button>
  )

  const applyFilters=(next:TicketFilter)=>{
    if(ticketLock.current)return
    try{ticketFilterBounds(next);activeFilter.current=next;setFilter(next);setFilterError('');void loadTickets()}catch(e){setFilterError(e instanceof Error?e.message:'Invalid filters')}
  }
  const setField=(key:keyof TicketFilter,value:string)=>setFilter(previous=>({...previous,[key]:value}))
  const navTrigger = (active: boolean) =>
    `efx-underline-slide-nav__link flex-none rounded-none border-0 bg-transparent shadow-none data-[state=active]:bg-transparent data-[state=active]:shadow-none dark:data-[state=active]:bg-transparent dark:data-[state=active]:border-transparent${active ? ' efx-underline-slide-nav__link--active' : ''}`

  return (
    <div className="mx-auto max-w-5xl px-3 py-3 sm:px-5 sm:py-5">
      <header className="relative isolate mb-3 overflow-hidden rounded-xl bg-gradient-to-br from-[#102b34] via-[#0b2028] to-[#33232e] p-3 text-white sm:p-5" aria-label="Account profile">
        {user.bannerUrl?<img src={user.bannerUrl} alt="Your profile banner" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-25"/>:null}
        <div className="flex min-w-0 items-center gap-3">
          {user.avatarUrl?<img src={user.avatarUrl} alt="Your profile picture" className="size-14 shrink-0 rounded-full border border-white/60 object-cover sm:size-16"/>:<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#d6f9e9] text-lg font-semibold text-[#06594f] sm:size-16" aria-hidden="true">{initials(user.displayName)}</span>}
          <div className="min-w-0 flex-1"><h1 className="min-w-0 text-xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-2xl">{user.displayName}</h1><p className="mt-1 text-xs text-[#dfedea] [overflow-wrap:anywhere] sm:text-sm">{user.email}</p></div>
          <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Edit profile and branding" onClick={()=>{setTab('profile');navigate('/me?tab=profile',{replace:true})}}><Pencil className="size-4" aria-hidden/></button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/20 pt-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-[#dfedea]"><span className="rounded-lg bg-white/15 px-2 py-1 font-bold text-white">{memberships.length}</span><span>{memberships.length===1?'Organization':'Organizations'}</span>{user.city&&<span>· {user.city}</span>}</div>
          {user.emailVerifiedAt?<span className="ml-auto rounded-lg border border-emerald-300/30 bg-emerald-950/80 px-2 py-1 text-xs font-semibold text-emerald-200">✓ Email verified</span>:user.phoneVerifiedAt?<span className="ml-auto rounded-lg border border-emerald-300/30 bg-emerald-950/80 px-2 py-1 text-xs font-semibold text-emerald-200">✓ Mobile verified</span>:user.email?<a href="#/verify-email" className="ml-auto inline-flex min-h-11 items-center text-xs font-semibold text-amber-200">Verify email address ›</a>:null}
        </div>
      </header>
      <div className="mb-2 flex flex-wrap gap-2">{memberships.length>0?<Button variant="outline" className="min-h-11 rounded-xl" onClick={()=>navigate('/organizer')}>Organizer workspace</Button>:<Button className="min-h-11 rounded-xl" onClick={()=>navigate('/create-org')}><Sparkles className="size-4" aria-hidden/>Start organizing</Button>}</div>
      <div className="mb-2"><Button variant="ghost" size="sm" className="min-h-11" onClick={()=>navigate('/purchase-requests')}><ShoppingBag className="mr-2 size-4"/>My purchase requests</Button></div>

      <Tabs value={tab} onValueChange={(next) => {
        setTab(next)
        navigate(`/me?tab=${next}`, { replace: true })
      }}>
        <TabsList
          className="efx-underline-slide-nav h-auto w-full rounded-none border-0 bg-transparent"
          style={{ maxWidth: '100%', margin: 0, justifyContent: 'flex-start', flexWrap: 'wrap', gap: '0.25rem 0.6rem', paddingBottom: '0.5rem' }}
        >
          <TabsTrigger value="tickets" aria-current={tab === 'tickets' ? 'true' : undefined} className={navTrigger(tab === 'tickets')}><Ticket className="h-4 w-4" /> Tickets</TabsTrigger>
          <TabsTrigger value="orders" aria-current={tab === 'orders' ? 'true' : undefined} className={navTrigger(tab === 'orders')}><ShoppingBag className="h-4 w-4" /> Orders</TabsTrigger>
          <TabsTrigger value="saved" aria-current={tab === 'saved' ? 'true' : undefined} className={navTrigger(tab === 'saved')}><Heart className="h-4 w-4" /> Saved</TabsTrigger>
          <TabsTrigger value="following" aria-current={tab === 'following' ? 'true' : undefined} className={navTrigger(tab === 'following')}><UserRound className="h-4 w-4" /> Following</TabsTrigger>
          <TabsTrigger value="notifications" aria-current={tab === 'notifications' ? 'true' : undefined} className={navTrigger(tab === 'notifications')}>
            <Bell className="h-4 w-4" /> Notifications {unread > 0 && <Badge className="ml-1 h-4 min-w-4 px-1 text-[10px]">{unread}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="profile" aria-current={tab === 'profile' ? 'true' : undefined} className={navTrigger(tab === 'profile')}>Profile</TabsTrigger>
        </TabsList>

        {/* Tickets */}
        <TabsContent value="tickets" className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Your QR tickets — saved copies may be available offline. Admission is verified at the venue.</p>
            <Button variant="outline" size="sm" className="rounded-full" disabled={ticketBusy} onClick={() => void loadTickets()}><RefreshCw className="mr-1 h-3.5 w-3.5" /> Refresh</Button>
          </div>
          <div className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm">Event name<Input value={filter.query} maxLength={100} onChange={e=>setField('query',e.target.value)} placeholder="Search event"/></label>
            <label className="text-sm">Status<select className="block min-h-10 w-full rounded-md border bg-background px-2" value={filter.status} onChange={e=>setField('status',e.target.value)}><option value="">All statuses</option>{ticketFilterStatuses.map(v=><option key={v} value={v}>{ticketStatusLabel(v)}</option>)}</select></label>
            <label className="text-sm">Year<select className="block min-h-10 w-full rounded-md border bg-background px-2" value={filter.year} onChange={e=>{const year=e.target.value;setFilter(previous=>({...previous,year,month:year?previous.month:''}))}}><option value="">All years</option>{ticketFilterYears.map(y=><option key={y.value} value={y.value}>{y.label}</option>)}</select></label>
            <label className="text-sm">Month<select className="block min-h-10 w-full rounded-md border bg-background px-2 disabled:opacity-60" value={filter.month} disabled={!filter.year} onChange={e=>setField('month',e.target.value)}><option value="">All months</option>{ticketFilterMonths.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
            {(['from','to'] as const).map(key=><label className="text-sm" key={key}>{key==='from'?'From date':'To date'}<Input type="date" value={filter[key]} onChange={e=>setField(key,e.target.value)}/></label>)}
            <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">Event start dates in UTC. Choose a year before selecting a month.</p>
            {filterError&&<p className="text-sm text-destructive" role="alert">{filterError}</p>}
            <div className="flex gap-2 sm:col-span-2 lg:col-span-3"><Button disabled={ticketBusy} onClick={()=>applyFilters(filter)}>Apply filters</Button><Button variant="outline" disabled={ticketBusy} onClick={()=>applyFilters({...emptyTicketFilter})}>Clear</Button></div>
          </div>
          {ticketsOffline && (
            <p role="status" className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">
              Offline — showing your saved tickets.
            </p>
          )}
          {ticketError?<p role="alert" className="text-sm text-destructive">{ticketError}</p>:null}
          {tickets === null ? (
            Array.from({ length: 3 }).map((_, i) => <div key={i} className="ievx-skeleton h-24 rounded-2xl" />)
          ) : tickets.length === 0 && ticketError ? <Button variant="outline" disabled={ticketBusy} onClick={()=>void loadTickets()}>Retry tickets</Button> : tickets.length === 0 ? (
            <EmptyState title={ticketFilterParams(activeFilter.current)?"No matching tickets":"No tickets yet"} description={ticketFilterParams(activeFilter.current)?"Try changing your filters.":"Your purchases and RSVPs will appear here with their QR codes."} action={<Button className="rounded-full" onClick={() => navigate('/')}>Discover events</Button>} />
          ) : (
            <>
              {/* Next up — the first un-ended event, promoted to a hero card */}
              {nextUp ? (
                <section aria-label="Next up">
                  <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Next up</h2>
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                    <button className="flex w-full items-center gap-4 text-left" onClick={() => void openTicket(nextUp)}>
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                        <Ticket className="h-6 w-6 text-primary" aria-hidden />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{nextUp.event.title}</p>
                        <p className="text-xs text-muted-foreground">{nextUp.ticketType.name} · {dateLong(nextUp.event.startsAt, nextUp.event.timezone)}</p>
                        <p className="text-xs text-muted-foreground">{nextUp.event.venue?.name ?? 'Online'} · <span className="font-mono">{nextUp.code}</span></p>
                      </div>
                      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold tabular-nums text-primary-foreground" aria-label={`Starts ${countdown(nextUp.event.startsAt)}`}>
                        <span className="efx-badge-ping__dot" aria-hidden />
                        {countdown(nextUp.event.startsAt)}
                      </span>
                    </button>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-primary/15 pt-3">
                      <div className="space-y-1"><Badge variant="default">Valid</Badge><p className="text-xs text-muted-foreground">Tap the card to open and save your QR. Admission remains subject to verification.</p></div>
                      <a
                        href={`/api/v1/events/${nextUp.event.id}/ics`}
                        download
                        aria-label="Add this event to your calendar (downloads an .ics file)"
                        className="flex items-center gap-1.5 rounded-full border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary/60"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" aria-hidden /> Add to calendar
                      </a>
                    </div>
                  </div>
                </section>
              ) : (
                <div className="rounded-2xl border border-dashed border-border p-5 text-center">
                  <p className="text-sm font-semibold">Nothing coming up</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Your past tickets live below — find your next event.</p>
                  <Button size="sm" className="mt-3 rounded-full" onClick={() => navigate('/')}>Discover events</Button>
                </div>
              )}

              {/* Remaining upcoming events */}
              {upcomingTickets.length > 1 && (
                <section aria-label="Upcoming events">
                  <h2 className="mb-2 mt-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Upcoming · {upcomingTickets.length - 1}</h2>
                  <div className="space-y-3">
                    {upcomingTickets.slice(1).map((t) => ticketRow(t, { countdownChip: true }))}
                  </div>
                </section>
              )}

              {/* Past events — most recent first, visually settled */}
              {pastTickets.length > 0 && (
                <section aria-label="Past events">
                  <h2 className="mb-2 mt-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Past or inactive · {pastTickets.length}</h2>
                  <div className="space-y-3">
                    {pastTickets.map((t) => ticketRow(t, { muted: true }))}
                  </div>
                </section>
              )}
            </>
          )}
          {ticketHasMore&&!ticketsOffline?<Button variant="outline" className="w-full min-h-11" disabled={ticketBusy} onClick={()=>void loadMoreTickets()}>{ticketBusy?'Loading…':ticketError?'Retry loading tickets':'Load more tickets'}</Button>:null}
        </TabsContent>

        {/* Orders */}
        <TabsContent value="orders" className="space-y-3">
          <div className="flex justify-end"><Button variant="outline" size="sm" disabled={orderBusy} onClick={()=>void loadOrders()}>Refresh orders</Button></div>
          {orderError&&<p role="alert" className="text-sm text-destructive">{orderError} <button className="underline" disabled={orderBusy} onClick={()=>void loadOrders(orderCursor)}>Retry</button></p>}
          {orders === null ? (
            Array.from({ length: 3 }).map((_, i) => <div key={i} className="ievx-skeleton h-20 rounded-2xl" />)
          ) : orders.length === 0 ? (
            orderError?null:<EmptyState title="No orders yet" description="When you book an event, your order history lands here." />
          ) : (
            orders.map((o) => (
              <button key={o.reference} className="flex w-full items-center gap-4 rounded-2xl border border-border/70 bg-card p-4 text-left ievx-card-hover" onClick={() => navigate(`/order/${o.reference}`)}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{o.event.title}</p>
                  <p className="text-xs text-muted-foreground">{o.items.map((i) => `${i.qty}× ${i.ticketType.name}`).join(', ')}</p>
                  <p className="text-xs text-muted-foreground"><span className="font-mono">{o.reference}</span> · {relative(o.createdAt)}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-primary">{o.totalMinor === 0 ? 'Free' : money(o.totalMinor,o.currency)}</p>
                  <Badge variant={statusTone(o.status) === 'success' ? 'default' : 'secondary'} className="capitalize text-[10px]">{humanize(o.status)}</Badge>
                </div>
              </button>
            ))
          )}
          {orderCursor&&<Button variant="outline" className="w-full min-h-11" disabled={orderBusy} onClick={()=>void loadOrders(orderCursor)}>{orderBusy?'Loading…':'Load older orders'}</Button>}
          {!orderPaging&&!orderError&&<p className="text-sm text-muted-foreground">Older orders require the updated server.</p>}
        </TabsContent>

        {/* Saved */}
        <TabsContent value="saved" className="space-y-3">
          {saved === null ? (
            Array.from({ length: 3 }).map((_, i) => <div key={i} className="ievx-skeleton h-16 rounded-xl" />)
          ) : saved.length === 0 ? (
            <EmptyState title="Nothing saved yet" description="Tap the bookmark on any event to keep it here." />
          ) : (
            saved.map((s, i) => (
              <button key={i} className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card p-3 text-left ievx-card-hover" onClick={() => navigate(`/event/${s.event.slug}`)}>
                {s.event.coverImageUrl ? (
                  <img src={s.event.coverImageUrl} alt="" className="h-12 w-12 rounded-lg object-cover" loading="lazy" />
                ) : <div className="h-12 w-12 rounded-lg bg-secondary" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.event.title}</p>
                  <p className="text-xs text-muted-foreground">{dateLong(s.event.startsAt)}{s.event.city ? ` · ${s.event.city}` : ''}</p>
                </div>
                <Badge variant="secondary" className="capitalize text-[10px]">{humanize(s.kind)}</Badge>
              </button>
            ))
          )}
        </TabsContent>

        {/* Following */}
        <TabsContent value="following" className="space-y-3">
          {following === null ? (
            Array.from({ length: 2 }).map((_, i) => <div key={i} className="ievx-skeleton h-16 rounded-xl" />)
          ) : following.length === 0 ? (
            <EmptyState title="Not following anyone yet" description="Follow organizers to build a personalized feed." />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Your Following feed shows only public events and announcements from followed organizers.</p>
              {following.map((f) => (
                <button key={f.orgId} className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card p-3 text-left ievx-card-hover" onClick={() => navigate(`/org/${f.org.slug}`)}>
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-sm font-bold text-primary">{initials(f.org.name)}</span>
                  <p className="flex-1 truncate font-semibold">{f.org.name}</p>
                  <Button variant="ghost" size="sm" className="rounded-full" onClick={(e) => { e.stopPropagation(); navigate('/following') }}>View feed</Button>
                </button>
              ))}
            </>
          )}
        </TabsContent>

        {/* Notifications */}
        <TabsContent value="notifications" className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{unread} unread</p>
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => void markAllRead()} disabled={unread === 0 || notificationBusy||notificationActing}><Check className="mr-1 h-3.5 w-3.5" /> Mark all read</Button>
          </div>
          {notificationError && <p role="alert" className="text-sm text-destructive">{notificationError} <button className="underline" onClick={() => void loadNotifications()}>Retry</button></p>}
          {notificationHistory.length > 1 && <Button variant="ghost" size="sm" className="rounded-full" disabled={notificationBusy} onClick={() => void loadNotifications([null])}>Back to newest</Button>}
          {notifications === null ? (
            Array.from({ length: 3 }).map((_, i) => <div key={i} className="ievx-skeleton h-16 rounded-xl" />)
          ) : notifications.length === 0 ? (
            <EmptyState title="No notifications" description="Ticket receipts, reminders and live alerts will arrive here." />
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                disabled={notificationBusy||notificationActing}
                className={`flex w-full gap-3 rounded-xl border p-4 text-left transition-colors ${n.readAt ? 'border-border/50 bg-card' : 'border-primary/30 bg-primary/5'}`}
                onClick={async () => {
                  if (!n.readAt && !await acknowledgeNotification(n.id)) return
                  if(!isCurrent())return
                  if(n.link==='/services/enquiries')navigate('/services/enquiries')
                  else if (n.link?.startsWith('#/') && !n.link.startsWith('#//')) navigate(n.link.slice(1))
                }}
              >
                {n.readAt ? (
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-border" aria-hidden />
                ) : (
                  <span className="efx-badge-ping__dot shrink-0" style={{ position: 'static', width: '8px', height: '8px', marginTop: '4px' }} aria-hidden />
                )}
                <div className="min-w-0">
                  <p className="font-medium">{n.title}</p>
                  <p className="text-sm text-muted-foreground">{n.body}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{relative(n.createdAt)} · {humanize(n.type)}</p>
                </div>
              </button>
            ))
          )}
          {notifications !== null && <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <Button variant="outline" size="sm" className="rounded-full" disabled={notificationBusy||notificationActing || notificationHistory.length <= 1} onClick={() => void loadNotifications(notificationHistory.slice(0, -1))}>Newer</Button>
            <span className="text-xs text-muted-foreground" aria-live="polite">{notificationBusy ? 'Updating…' : 'Page ' + notificationHistory.length}</span>
            <Button variant="outline" size="sm" className="rounded-full" disabled={notificationBusy||notificationActing || !nextNotificationCursor} onClick={() => nextNotificationCursor && void loadNotifications([...notificationHistory, nextNotificationCursor])}>Older</Button>
          </div>}
        </TabsContent>

        {/* Profile */}
        <TabsContent value="profile">
          <Card className="rounded-2xl">
            <CardHeader><CardTitle className="text-base">Profile & preferences</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="profileAvatar">Profile picture</Label><Input id="profileAvatar" type="file" accept="image/jpeg,image/png,image/webp" disabled={brandingBusy||savingProfile} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void uploadBranding(file,'avatar')}}/></div><div className="space-y-2"><Label htmlFor="profileBanner">Profile banner</Label><Input id="profileBanner" type="file" accept="image/jpeg,image/png,image/webp" disabled={brandingBusy||savingProfile} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void uploadBranding(file,'banner')}}/></div><p className="text-xs text-muted-foreground sm:col-span-2">{brandingBusy?'Uploading image…':'JPG, PNG or WebP up to 5 MB. Choose images suitable for public display.'}</p></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="displayName">Display name</Label>
                  <Input id="displayName" value={profile.displayName} onChange={(e) => setProfile((p) => ({ ...p, displayName: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Phone</Label>
                  <Input id="phone" value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} placeholder="+233 …" inputMode="tel" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="city">City</Label>
                  <Input id="city" value={profile.city} onChange={(e) => setProfile((p) => ({ ...p, city: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label>Account</Label>
                  <p className="rounded-lg bg-secondary/60 px-3 py-2.5 text-sm text-muted-foreground">{user.email} · {humanize(user.role)} · {user.timezone}</p>
                </div>
              </div>
              <div className="space-y-1.5"><Label htmlFor="profileBio">About you</Label><textarea id="profileBio" className="w-full rounded-lg border bg-background p-3 text-sm" maxLength={300} value={profile.bio} onChange={e=>setProfile(p=>({...p,bio:e.target.value}))}/></div>
              <div className="space-y-3 rounded-xl border border-border/60 p-4">
                <p className="text-sm font-semibold">Notifications</p>
                {[
                  { key: 'email', label: 'Email notifications', desc: 'Receipts, reminders and account emails' },
                  { key: 'sms', label: 'Transactional SMS', desc: 'Ticket access and critical updates to your phone' },
                  { key: 'push', label: 'Phone notifications', desc: 'Allow registered phones to receive activity alerts when delivery is available' },
                  { key: 'marketing', label: 'Marketing SMS', desc: 'Offers and event suggestions (unsubscribe anytime)' },
                ].map((row) => (
                  <div key={row.key} className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">{row.label}</p>
                      <p className="text-xs text-muted-foreground">{row.desc}</p>
                    </div>
                    <Switch checked={Boolean(prefs[row.key])} onCheckedChange={(v) => setPrefs((p) => ({ ...p, [row.key]: v }))} aria-label={row.label} />
                  </div>
                ))}
              </div>
              <PushDeviceManager key={user.id} userId={user.id}/>
              <AccountSessionOverview key={'sessions:'+user.id} owner={user.id}/>
              {user.role==='USER'&&(!user.email||!user.phoneVerifiedAt)&&<SignInContactSettings key={'contact:'+user.id+':'+Boolean(user.email)} owner={user.id} channel={user.email?'SMS':'EMAIL'} onVerified={async()=>{const result=await api.get<{user:typeof user}>('/auth/me');if(result.user?.id===user.id&&usePortal.getState().user?.id===user.id)setUser(result.user)}}/>}
              <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
                <p className="text-sm font-semibold text-amber-800">Security</p>
                <p className="text-xs text-muted-foreground">Privileged actions (payouts, refunds) require a recent password confirmation.</p>
                {!elevated && !user.elevated ? (
                  <div className="flex gap-2">
                    <Input type="password" value={elevPassword} onChange={(e) => setElevPassword(e.target.value)} placeholder="Current password" aria-label="Current password" className="max-w-56" />
                    <Button variant="outline" className="rounded-full" onClick={() => void doElevate()}>Confirm identity</Button>
                  </div>
                ) : (
                  <Badge className="w-fit gap-1 bg-primary text-primary-foreground"><Check className="h-3 w-3" /> Privileged access active (10 min)</Badge>
                )}
              </div>
              <Button className="rounded-full ievx-press" onClick={() => void saveProfile()} disabled={savingProfile}>
                {savingProfile && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />} Save changes
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Ticket QR dialog */}
      <Dialog open={Boolean(selectedTicket)} onOpenChange={(open) => {if(!open&&!transferBusy){setSelectedTicket(null);setTransferUrl(null);setTransferConfirm(false)}}}>
        <DialogContent className="max-w-sm max-h-[85dvh] overflow-y-auto overflow-x-hidden">
          {selectedTicket && (
            <>
              <DialogHeader>
                <DialogTitle className="text-center">{selectedTicket.row.event.title}</DialogTitle>
              </DialogHeader>
              {selectedTicket.offlineCopy && (
                <p role="status" className="mx-auto flex w-fit items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  Offline copy{selectedTicket.savedAt ? ` · saved ${relative(selectedTicket.savedAt)}` : ''}
                </p>
              )}
              <div className="flex flex-col items-center gap-3 text-center">
                {effectiveTicketStatus(selectedTicket.row,now)==='VALID'&&selectedTicket.qrPayload?<TicketArtworkQr key={selectedTicket.row.id} svg={selectedTicket.qrSvg} artwork={selectedTicket.row.qrArtworkReady?ticketArtworkPath(selectedTicket.row.event.coverImageUrl):null}/>:<p className="text-sm font-semibold text-destructive">Not valid for admission.</p>}
                <div className="w-full min-w-0">
                  <p className="break-all font-mono text-sm font-bold tracking-wider">{selectedTicket.row.code}</p>
                  <p className="max-w-full select-all break-all text-xs leading-relaxed text-muted-foreground">{effectiveTicketStatus(selectedTicket.row,now)==='VALID'?selectedTicket.qrPayload:''}</p>
                  <p className="text-xs text-muted-foreground">{selectedTicket.row.ticketType.name} · {dateLong(selectedTicket.row.event.startsAt, selectedTicket.row.event.timezone)}</p>
                  <p className="text-xs text-muted-foreground">{selectedTicket.row.event.venue?.name ?? 'Online'} · {selectedTicket.row.event.org.name}</p>
                </div>
                <label
                  className="efx-copy-success-checkmark cursor-pointer"
                  style={{ margin: '0.25rem 0 0' }}
                  onClick={() => {
                    if (selectedTicket && !copiedCode) {
                      void navigator.clipboard.writeText(selectedTicket.row.code).catch(() => {})
                      setCopiedCode(true)
                    }
                  }}
                >
                  <input type="checkbox" className="efx-copy-success-checkmark__input" checked={copiedCode} onChange={() => {}} aria-label="Copy ticket reference" />
                  <span className="efx-copy-success-checkmark__button">
                    <span className="efx-copy-success-checkmark__badge" aria-hidden="true">
                      <svg className="efx-copy-success-checkmark__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path className="efx-copy-success-checkmark__path" d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    </span>
                    <span className="efx-copy-success-checkmark__text">
                      <span className="efx-copy-success-checkmark__text-copy">Copy ticket ref</span>
                      <span className="efx-copy-success-checkmark__text-done">Copied!</span>
                    </span>
                  </span>
                </label>
                <a
                  href={`/api/v1/events/${selectedTicket.row.event.id}/ics`}
                  download
                  aria-label="Add this event to your calendar (downloads an .ics file)"
                  className="flex w-full items-center justify-center gap-1.5 rounded-full border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-secondary/60"
                >
                  <CalendarPlus className="h-4 w-4" aria-hidden /> Add to calendar
                </a>
                <Badge variant={effectiveTicketStatus(selectedTicket.row,now) === 'VALID' ? 'default' : 'secondary'} className="capitalize">{ticketStatusLabel(effectiveTicketStatus(selectedTicket.row,now))}</Badge>
                {effectiveTicketStatus(selectedTicket.row,now) === 'VALID'&&!selectedTicket.offlineCopy ? (
                  transferConfirm?<div className="w-full space-y-2 rounded-xl border p-3 text-left">
                    <p className="text-sm font-semibold">Create a one-time transfer link?</p>
                    <p className="text-xs text-muted-foreground">Anyone with the link can claim this ticket. Once claimed, you lose ownership and your old entry pass stops working. A new link replaces any previous unused link.</p>
                    <Button className="w-full min-h-11" disabled={transferBusy} onClick={()=>void createTransfer()}>{transferBusy?'Creating link…':'Confirm and create link'}</Button>
                    <Button variant="ghost" className="w-full" disabled={transferBusy} onClick={()=>setTransferConfirm(false)}>Cancel</Button>
                  </div>:<Button variant="outline" className="w-full rounded-full" disabled={transferBusy} onClick={()=>setTransferConfirm(true)}>
                    <Share2 className="mr-1.5 h-4 w-4" /> {transferUrl?'Create replacement link':'Transfer this ticket'}
                  </Button>
                ) : null}
                {transferUrl && (
                  <div className="w-full rounded-xl bg-secondary/60 p-3 text-left">
                    <p className="text-xs font-semibold">One-time claim link:</p>
                    <input aria-label="Transfer link" readOnly className="mt-1 w-full rounded-md border bg-background p-2 text-xs" value={transferUrl} onFocus={e=>e.currentTarget.select()}/>
                    <Button variant="ghost" size="sm" onClick={async()=>{try{await navigator.clipboard.writeText(transferUrl);toast({title:'Link copied'})}catch{toast({description:'Select and copy the link manually.'})}}}>Copy link</Button>
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">The QR carries no personal data — only an opaque code with an HMAC signature.</p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function TicketArtworkQr({svg,artwork}:{svg:string;artwork:string|null}){
 const [plain,setPlain]=useState(false),[failed,setFailed]=useState(false)
 return <div className="flex max-w-full flex-col items-center">
  <div className="relative aspect-square w-[240px] max-w-full overflow-hidden rounded-xl bg-white shadow-lg [&>div>svg]:block [&>div>svg]:h-auto [&>div>svg]:w-full"><div dangerouslySetInnerHTML={{__html:svg}} aria-label="Ticket QR code" role="img"/>{artwork&&!plain&&!failed&&<img src={artwork} alt="" onError={()=>setFailed(true)} className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded border-2 border-white bg-white object-cover" style={{width:QR_ARTWORK_FRACTION*100+'%',height:QR_ARTWORK_FRACTION*100+'%'}}/>}</div>
  {artwork&&!failed&&<button type="button" className="min-h-11 text-xs font-semibold text-primary" onClick={()=>setPlain(v=>!v)}>{plain?'Show event artwork':'Use plain QR for scanning'}</button>}
 </div>
}
