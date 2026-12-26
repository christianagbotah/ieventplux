'use client'

import { useCallback, useEffect, useRef, useState, type ComponentType, type CSSProperties } from 'react'
import {
  Search, ShieldCheck, Users, Building2, CalendarDays, Flag, Percent, CreditCard, Wallet, RotateCw, Bell, ScrollText, Plug, Settings2, Landmark, Loader2, Check, X, Play, Tags, Church, Music, Presentation, Wrench, Code2, Heart, Users as UsersIcon, Sparkles, PartyPopper, Activity, Calendar, Trash2, Pencil, Plus, HeartPulse, Database, ShieldAlert, Archive, TrendingUp,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm-dialog-provider'
import {operationalReadAllowed} from '@/server/admin-operational-policy'
import { moderationStatus } from '@/server/moderation-decision-policy'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { api, ApiClientError } from '../api'
import { navigate, type Route } from '../router'
import { usePortal, isPlatformStaff } from '../store'
import { money, relative, humanize, statusTone } from '../format'
import {isSimulatorPayout,refundProgress} from '../lib/finance-status'
import { refundActionFeedback } from '../lib/refund-feedback'
import { EmptyState } from '../components/EventCard'
import { VerificationDocuments } from '../components/VerificationDocuments'
import { AdminCommunicationsConfig } from '../components/AdminCommunicationsConfig'
import { WorkspaceNavigation } from '../components/WorkspaceNavigation'
import { WorkspaceMetric } from '../components/WorkspaceMetric'
import { MarketplaceCommissionSettings } from '../components/MarketplaceCommissionSettings'
import { ProviderCredentialReviews } from '../components/ProviderCredentialReviews'
import { ServiceAreaAdmin } from '../components/ServiceAreaAdmin'
import {JobReviews} from '../components/JobReviews'
import { ServiceProviderReviews } from '../components/ServiceProviderReviews'
import { PaymentCertificationConsole } from '../components/PaymentCertificationConsole'
import { kycRequirements, type KycRequirement, type IdentityEvidence } from '@/server/kyc-requirements'

const SECTIONS = [
  { key: 'overview', group: 'Workspace', label: 'Overview', icon: ShieldCheck },
  { key: 'users', group: 'Management', label: 'Users', icon: Users },
  { key: 'orgs', group: 'Management', label: 'Organizations', icon: Building2 },
  { key: 'events', group: 'Management', label: 'Events', icon: CalendarDays },
  { key: 'jobs', group: 'Management', label: 'Vacancy reviews', icon: Flag },
  { key: 'providers', group: 'Management', label: 'Service providers', icon: Wrench },
  { key: 'moderation', group: 'Management', label: 'Moderation', icon: Flag },
  { key: 'payments', group: 'Finance', label: 'Payments', icon: Wallet },
  { key: 'refunds', group: 'Finance', label: 'Refunds', icon: RotateCw },
  { key: 'payouts', group: 'Finance', label: 'Historical payouts', icon: Landmark },
  { key: 'fees', group: 'Finance', label: 'Fees & Plans', icon: Percent },
  { key: 'integrations', group: 'System', label: 'Integrations', icon: Plug },
  { key: 'sms', group: 'System', label: 'Message Log', icon: Bell },
  { key: 'audit', group: 'System', label: 'Audit Log', icon: ScrollText },
  { key: 'taxonomy', group: 'System', label: 'Taxonomy', icon: Tags },
  { key: 'ops', group: 'System', label: 'Ops Health', icon: HeartPulse },
  { key: 'sweeps', group: 'System', label: 'Operations', icon: Settings2 },
]

export default function AdminConsole({ route }: { route: Route }) {
  const { user, booted } = usePortal()

  useEffect(() => {
    if (!booted) return // session check still in flight — do not bounce yet
    if (!user) {
      navigate('/signin')
      return
    }
    if (!isPlatformStaff(user)) navigate('/')
  }, [user, booted])

  // Desktop has an independent, viewport-height content scroller; the sidebar
  // never moves when a section is opened. Mobile still scrolls the document.
  const contentRef = useRef<HTMLDivElement>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const rawTab = route.query.get('tab') ?? 'overview'
  const allowedSections=SECTIONS.filter(s=>operationalReadAllowed(user?.role??'USER',s.key)&&(!['jobs','providers','taxonomy'].includes(s.key)||user?.role==='SUPER_ADMIN')&&(!['payments','refunds','payouts','fees'].includes(s.key)||['FINANCE_ADMIN','SUPER_ADMIN'].includes(user?.role??''))&&(s.key!=='users'||['SUPPORT','SUPER_ADMIN'].includes(user?.role??''))&&(s.key!=='moderation'||['MODERATOR','SUPER_ADMIN'].includes(user?.role??'')))
  const section = allowedSections.some((s) => s.key === rawTab) ? rawTab : 'overview'

  useEffect(() => {
    if (window.innerWidth >= 768) contentRef.current?.scrollTo(0, 0)
    else window.scrollTo(0, 0)
  }, [section])

  if (!user || !isPlatformStaff(user)) return null

  const goSection = (key: string) => {
    // Also reset a click on the already-active section.
    if (window.innerWidth >= 768) contentRef.current?.scrollTo(0, 0)
    else window.scrollTo(0, 0)
    navigate(`/admin?tab=${key}`, { replace: true })
  }

  return (
    <div className="ievx-workspace-shell mx-auto max-w-[1440px] px-3 py-3 sm:px-5 md:gap-4 md:overflow-hidden md:px-6 md:py-4">

      {/* Fourteen admin sections require a usable mobile chooser, not a
          horizontally-scrolling row whose most important actions are hidden. */}
      <div className="sticky top-[calc(3.5rem+1px)] z-20 mb-3 rounded-xl border border-border bg-card p-2.5 shadow-sm md:hidden">
        <label htmlFor="admin-section" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted-foreground">Admin section</label>
        <Select value={section} onValueChange={goSection}>
          <SelectTrigger id="admin-section" aria-label="Choose administration section" className="h-11 w-full rounded-xl">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {allowedSections.map((entry) => (
              <SelectItem key={entry.key} value={entry.key}>{entry.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* The navigation rail and content pane scroll independently on desktop. */}
      <aside className={`ievx-workspace-sidebar ievx-scrollbar hidden shrink-0 p-2.5 md:block ${sidebarCollapsed ? 'md:w-[72px]' : 'md:w-[248px]'}`}>
        <div className="ievx-workspace-sidebar-brand">
          <span className="ievx-workspace-brand-icon"><ShieldCheck className="size-[18px]" aria-hidden /></span>
          {!sidebarCollapsed && <span className="ievx-workspace-brand-copy">
            <strong>Administration</strong><small>Platform control center</small>
          </span>}
        </div>
        <WorkspaceNavigation
          title="Platform navigation"
          items={allowedSections}
          active={section}
          onSelect={goSection}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((value) => !value)}
        />
        {!sidebarCollapsed && <div className="ievx-workspace-sidebar-footer">
          <p className="text-[11px] font-semibold">Lightworld Technologies</p>
          <p className="mt-1 text-[10px]">Secure administrative actions are logged.</p>
        </div>}
      </aside>
      <div ref={contentRef} className="ievx-workspace-content ievx-scrollbar min-w-0 flex-1 px-1 pb-8 md:px-3 md:pb-8">
        <div className="ievx-workspace-toolbar">
          <div className="min-w-0">
            <p className="ievx-workspace-eyebrow">Platform administration / {humanize(user.role)}</p>
            <h1 className="ievx-workspace-toolbar-title">{SECTIONS.find((entry) => entry.key === section)?.label ?? 'Overview'}</h1>
          </div>
          <span className="hidden items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[11px] font-semibold text-muted-foreground sm:inline-flex">
            <ShieldCheck className="size-4 text-primary" aria-hidden /> Restricted workspace
          </span>
        </div>
          <div key={user.id+':'+section} className="ievx-view-enter">
            {section === 'overview' && <Overview />}
            {section === 'users' && <UsersAdmin />}
            {section === 'orgs' && <Orgs />}
            {section === 'events' && <EventsAdmin />}
            {section === 'moderation' && <Moderation />}
            {section === 'jobs' && (user.role==='SUPER_ADMIN'?<JobReviews/>:<p>Super administrator review required.</p>)}
            {section === 'providers' && (user.role==='SUPER_ADMIN'?<><ServiceAreaAdmin/><ServiceProviderReviews/><ProviderCredentialReviews/></>:<p>Super administrator review required.</p>)}
            {section === 'payments' && <Payments />}
            {section === 'refunds' && <Refunds />}
            {section === 'payouts' && <Payouts />}
            {section === 'fees' && <><FeesPlans />{['FINANCE_ADMIN','SUPER_ADMIN'].includes(user.role)&&<><MarketplaceCommissionSettings/><PaymentCertificationConsole/></>}</>}
            {section === 'integrations' && <Integrations />}
            {section === 'sms' && <SmsLog />}
            {section === 'audit' && <AuditLog />}
            {section === 'taxonomy' && <Taxonomy />}
            {section === 'ops' && <Ops />}
            {section === 'sweeps' && <Sweeps />}
          </div>
      </div>
    </div>
  )
}

type ManagedMember={id:string;email:string|null;phone:string|null;displayName:string;role:string;status:string}
function UsersAdmin(){
  const [search,setSearch]=useState('')
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  const [page,setPage]=useState(1)
  const [busy,setBusy]=useState('')
  const {toast}=useToast()
  const confirm=useConfirm()
  const [data,reload,loading]=useAdmin<{items:ManagedMember[];total:number}>('/admin/users?'+new URLSearchParams({q:query,status,page:String(page),pageSize:'25'}))
  async function change(member:ManagedMember){
    const owner=usePortal.getState().user?.id
    if(busy||!owner)return
    const suspend=member.status==='ACTIVE'
    const decision=await confirm({title:suspend?'Suspend member?':'Reactivate member?',description:suspend?'The member will be signed out of all devices.':'The member will be able to sign in again.',confirmLabel:suspend?'Suspend':'Reactivate'})
    if(!decision||usePortal.getState().user?.id!==owner)return
    setBusy(member.id)
    try{await api.post('/admin/users/'+encodeURIComponent(member.id)+'/suspend',{suspend,expectedUserId:owner});toast({title:suspend?'Member suspended':'Member reactivated'});reload()}
    catch(e){toast({title:'Could not update member',description:e instanceof Error?e.message:'Try again.',variant:'destructive'})}
    finally{setBusy('')}
  }
  return <div className="space-y-3">
    <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();setPage(1);setQuery(search.trim())}}>
      <label className="grow text-sm">Search name, email, or mobile number<Input value={search} onChange={e=>setSearch(e.target.value)} maxLength={254}/></label>
      <label className="text-sm">Status<select className="block h-9 rounded border bg-background px-2" value={status} onChange={e=>{setPage(1);setStatus(e.target.value)}}><option value="">All</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option></select></label>
      <Button type="submit">Search</Button>
    </form>
    {loading?<AdminLoader label="Loading accounts…"/>:!data?<AdminReadFailure title="Accounts unavailable" reload={reload}/>:<>
      {!data.items.length&&<p>No matching accounts.</p>}
      {data.items.map(member=><div key={member.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"><div className="min-w-0"><p className="font-semibold">{member.displayName}</p><p className="break-words text-sm text-muted-foreground">{[member.email,member.phone].filter(Boolean).join(' · ')||'No contact listed'}</p><p className="text-xs">{humanize(member.role)} · {humanize(member.status)}</p></div>
        {member.role==='USER'&&['ACTIVE','SUSPENDED'].includes(member.status)&&<Button variant="outline" disabled={Boolean(busy)} onClick={()=>void change(member)}>{member.status==='ACTIVE'?'Suspend':'Reactivate'}</Button>}
      </div>)}
      <div className="flex items-center gap-2"><Button variant="outline" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</Button><span>Page {page}</span><Button variant="outline" disabled={page*25>=data.total} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
    </>}
  </div>
}

function useAdmin<T>(path: string): [T | null, () => void, boolean] {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ path: string; revision: number; data: T | null } | null>(null)
  const reload = useCallback(() => setRevision(value => value + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    void api.get<T>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ path, revision, data })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ path, revision, data: null })
    })
    return () => controller.abort()
  }, [path, revision])
  // Never display a previous filter or refresh result while a new read is pending.
  const current = result?.path === path && result.revision === revision ? result : null
  return [current?.data ?? null, reload, current === null]
}

function AdminReadFailure({ title, reload }: { title: string; reload: () => void }) {
  return <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 sm:p-5">
    <h2 className="text-base font-semibold">{title}</h2>
    <p className="mt-1 text-sm text-muted-foreground">The latest records could not be loaded. Check your connection or access and try again.</p>
    <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={reload}><RotateCw className="mr-2 size-4" aria-hidden /> Retry</Button>
  </div>
}

function AdminLoader({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-12" role="status" aria-live="polite">
      <span className="efx-orbit-dots-loader" aria-hidden="true" style={{ margin: 0, transform: 'scale(0.59)' }} />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}

function StatGrid({ stats }: { stats: { label: string; value: string; tone?: string }[] }) {
  const icons = [Users, Building2, CalendarDays, CreditCard, Wallet, TrendingUp, Landmark, ShieldAlert]
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat, index) => (
        <WorkspaceMetric
          key={stat.label}
          icon={icons[index] ?? Activity}
          label={stat.label}
          value={stat.value}
          description={index === 4 ? 'Across confirmed ticket orders' : index === 5 ? 'Recorded platform fees' : undefined}
          status={stat.tone === 'text-destructive' ? 'danger' : stat.tone === 'text-amber-600' ? 'warning' : 'neutral'}
        />
      ))}
    </div>
  )
}

function Overview() {
  const [data, reload, loading] = useAdmin<{
    counts: Record<string, number>
    grossVolumeMinor: number
    platformRevenueMinor: number
    orderStatuses: { status: string; _count: number }[]
  }>('/admin/overview')

  if (loading) return <AdminLoader label="Loading platform overview…" />
  if (!data) return <AdminReadFailure title="Overview unavailable" reload={reload} />
  return (
    <div className="space-y-5">
      <StatGrid
        stats={[
          { label: 'Users', value: data.counts.users.toLocaleString() },
          { label: 'Organizations', value: data.counts.orgs.toLocaleString() },
          { label: 'Events', value: data.counts.events.toLocaleString() },
          { label: 'Tickets issued', value: data.counts.tickets.toLocaleString() },
          { label: 'Gross ticket volume', value: money(data.grossVolumeMinor) },
          { label: 'Platform revenue (fees)', value: money(data.platformRevenueMinor), tone: 'text-primary' },
          { label: 'Payouts pending', value: String(data.counts.payoutsPending), tone: 'text-amber-600' },
          { label: 'Payment exceptions', value: String(data.counts.paymentExceptions), tone: 'text-destructive' },
        ]}
      />
      <Card className="rounded-2xl">
        <CardHeader className="pb-2"><CardTitle className="text-base">Order pipeline</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {data.orderStatuses.map((o) => (
            <Badge key={o.status} variant={statusTone(o.status) === 'success' ? 'default' : 'secondary'} className="capitalize gap-1">
              {humanize(o.status)} <span className="font-bold">{o._count}</span>
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

type AdminOrg = {
  id: string
  name: string
  slug: string
  status: string
  orgType: string
  city?: string | null
  address?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  website?: string | null
  mapsUrl?: string | null
  logoUrl?: string | null
  verifiedAt?: string | null
  verification?: { status: string; evidenceCount?: number; submittedAt: string } | null
  _count: { events: number }
}

function Orgs() {
  const { toast } = useToast()
  const { user } = usePortal()
  const canReviewKyc = user?.role === 'SUPER_ADMIN' || user?.role === 'FINANCE_ADMIN'
  const [reviewOrgId, setReviewOrgId] = useState<string | null>(null)
  const [reviewDecision, setReviewDecision] = useState<{ id: string; name: string; decision: 'APPROVE' | 'REJECT' } | null>(null)
  const [reviewAttested, setReviewAttested] = useState(false)
  const [reviewNotes, setReviewNotes] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const [reviewRequirements, setReviewRequirements] = useState<KycRequirement[] | null>(null)
  const [reviewEvidenceError, setReviewEvidenceError] = useState('')
  const [reviewProviderJobs, setReviewProviderJobs] = useState<{ id: string; state: string; createdAt: string }[]>([])
  const reviewRequestRef = useRef(0)
  const [data, reload, loading] = useAdmin<{ items: AdminOrg[] }>('/admin/orgs')

  const beginReview = (org: AdminOrg, decision: 'APPROVE' | 'REJECT') => {
    setReviewOrgId(org.id) // Keep the private list available for inspection.
    setReviewDecision({ id: org.id, name: org.name, decision })
    setReviewAttested(false)
    setReviewNotes('')
    setReviewRequirements(null)
    setReviewEvidenceError('')
    setReviewProviderJobs([])
    const request = ++reviewRequestRef.current
    if (decision === 'APPROVE') {
      void api.get<{ documents: IdentityEvidence[]; orgType: string; providerJobs?: { id: string; state: string; createdAt: string }[] }>('/orgs/' + org.id + '/kyc')
        .then(({ documents, orgType, providerJobs }) => {
          if (request === reviewRequestRef.current) {
            setReviewRequirements(kycRequirements(orgType, documents))
            setReviewProviderJobs(providerJobs ?? [])
          }
        })
        .catch((error) => {
          if (request === reviewRequestRef.current) setReviewEvidenceError(error instanceof ApiClientError ? error.message : 'Could not verify the uploaded evidence.')
        })
    }
  }

  const submitDecision = async () => {
    if (!reviewDecision || reviewBusy) return
    setReviewBusy(true)
    try {
      await api.post(`/admin/orgs/${reviewDecision.id}/verify`, {
        decision: reviewDecision.decision,
        reviewerAttested: reviewAttested,
        notes: reviewNotes.trim(),
      })
      toast({ title: `Organization ${reviewDecision.decision === 'APPROVE' ? 'verified' : 'rejected'}` })
      reviewRequestRef.current++
      setReviewDecision(null)
      setReviewOrgId(null)
      reload()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Verification decision failed.', variant: 'destructive' })
    } finally {
      setReviewBusy(false)
    }
  }

  if (loading) return <AdminLoader label="Loading organizations…" />
  if (!data) return <AdminReadFailure title="Organizations unavailable" reload={reload} />
  return (
    <div className="space-y-3">
      {data.items.map((o) => {
        // Decision state machine: the admin list must reflect the VERIFICATION
        // decision, not just the org lifecycle status. On REJECT the org row
        // intentionally resets to PENDING_VERIFICATION (so the organizer can
        // resubmit) — surfacing that raw status here made a decided case look
        // still-pending and re-rendered both decision buttons forever.
        // - PENDING  → decision buttons (the only state a decision is asked for)
        // - REJECTED → destructive badge + "Approve now" reconsider path
        //              (admin can reverse the decision without waiting for a
        //              resubmission; organizer resubmit ALSO returns to PENDING)
        // - APPROVED → verified badge (+ Suspend when the org is active)
        const vStatus = o.verification?.status ?? 'PENDING'
        const decidedRejected = vStatus === 'REJECTED'
        const decidedApproved = vStatus === 'APPROVED'
        const awaitingDecision = !decidedRejected && !decidedApproved && o.status !== 'ACTIVE' && o.status !== 'SUSPENDED'
        const evidenceCount = o.verification?.evidenceCount ?? 0
        return (
          <Card key={o.id} className="rounded-2xl">
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {o.logoUrl && <img src={o.logoUrl} alt="" className="h-10 w-10 rounded-lg border bg-white object-contain" />}
                  <p className="font-semibold">{o.name}</p>
                  {decidedRejected ? (
                    <Badge variant="destructive" className="text-[10px]">Rejected</Badge>
                  ) : decidedApproved ? (
                    <Badge variant="default" className="text-[10px]">Verified</Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">{o.status === 'SUSPENDED' ? 'Suspended' : 'Pending Review'}</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {o.city ?? '—'} · {o._count.events} events · /{o.slug}
                  {o.verification?.submittedAt ? ` · submitted ${relative(o.verification.submittedAt)}` : ''}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {o.contactEmail && <a href={'mailto:' + o.contactEmail} className="text-primary underline">{o.contactEmail}</a>}
                  {o.contactPhone && <span>{o.contactPhone}</span>}
                  {o.website?.startsWith('https://') && <a href={o.website} target="_blank" rel="noopener noreferrer" className="text-primary underline">Website</a>}
                  {o.mapsUrl?.startsWith('https://') && <a href={o.mapsUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">Google Maps</a>}
                  {o.address && <span>{o.address}</span>}
                  <button type="button" className="text-primary underline" onClick={() => navigate('/org/' + o.slug)}>Public profile</button>
                </div>
                {decidedRejected && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    <span className="text-destructive">Declined —</span> the organizer must resubmit for a new review, or approve now to reverse this decision.
                  </p>
                )}
                {awaitingDecision && evidenceCount === 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">No documents submitted yet.</p>
                )}
              </div>
              {canReviewKyc && (
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => setReviewOrgId((previous) => previous === o.id ? null : o.id)}>
                  <ShieldCheck className="mr-1 h-3.5 w-3.5" /> {reviewOrgId === o.id ? 'Hide KYC' : 'Review KYC'}
                </Button>
              )}
              {canReviewKyc && awaitingDecision && (
                <div className="flex gap-1.5">
                  <Button size="sm" className="rounded-full" onClick={() => beginReview(o, 'APPROVE')}><Check className="mr-1 h-3.5 w-3.5" /> Approve</Button>
                  <Button size="sm" variant="outline" className="rounded-full text-destructive" onClick={() => beginReview(o, 'REJECT')}><X className="mr-1 h-3.5 w-3.5" /> Reject</Button>
                </div>
              )}
              {canReviewKyc && decidedRejected && (
                <Button size="sm" variant="outline" className="rounded-full" title="Reverse the earlier rejection and verify this organization now" onClick={() => beginReview(o, 'APPROVE')}><Check className="mr-1 h-3.5 w-3.5" /> Approve now</Button>
              )}
              {o.status === 'ACTIVE' && (
                <Button size="sm" variant="outline" className="rounded-full" onClick={async () => { await api.post(`/admin/orgs/${o.id}/suspend`, {}); reload() }}>Suspend</Button>
              )}
              {canReviewKyc && reviewOrgId === o.id && <div className="w-full border-t pt-3"><VerificationDocuments orgId={o.id} reviewerMode /></div>}
            </CardContent>
          </Card>
        )
      })}
      <Dialog open={Boolean(reviewDecision)} onOpenChange={(open) => { if (!open && !reviewBusy) { reviewRequestRef.current++; setReviewDecision(null) } }}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{reviewDecision?.decision === 'APPROVE' ? 'Approve organization verification' : 'Reject organization verification'}</DialogTitle>
          </DialogHeader>
          <p className="text-sm font-semibold">{reviewDecision?.name}</p>
          {reviewDecision?.decision === 'APPROVE' ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-border bg-secondary/30 p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide">Required evidence</p>
                {reviewEvidenceError ? (
                  <p role="alert" className="text-xs text-destructive">{reviewEvidenceError}. Open Review KYC and retry.</p>
                ) : !reviewRequirements ? (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Checking uploaded evidence…</p>
                ) : (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {reviewRequirements.map((item) => (
                        <p key={item.key} className="flex items-center gap-2 text-xs">
                          {item.complete ? <Check className="size-4 shrink-0 text-emerald-600" aria-hidden /> : <X className="size-4 shrink-0 text-amber-600" aria-hidden />}
                          <span className={item.complete ? '' : 'font-semibold text-amber-700 dark:text-amber-300'}>{item.label}</span>
                          <span className="ml-auto text-[10px] text-muted-foreground">{item.complete ? 'Ready' : 'Missing'}</span>
                        </p>
                      ))}
                    </div>
                    {reviewRequirements.some((item) => !item.complete) && (
                      <p role="status" className="mt-3 rounded-lg border border-amber-300/40 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                        Approval is blocked. Ask the organizer to upload the missing items under Organizer Settings → Private KYC Documents. Already uploaded files remain available for preview under Review KYC.
                      </p>
                    )}
                  </>
                )}
              </div>
              {reviewProviderJobs.length > 0 && (
                <div className="rounded-xl border border-amber-400/40 p-3 text-xs">
                  <p className="font-semibold">External identity-check history</p>
                  {reviewProviderJobs.map((job) => <p className="mt-1" key={job.id}>{job.state.replaceAll('_', ' ')} · {new Date(job.createdAt).toLocaleDateString()}</p>)}
                  {reviewProviderJobs[0]?.state !== 'CLEAR' && <p className="mt-2 text-amber-700 dark:text-amber-300">The latest provider result is not clear. A detailed manual-review reason is required before overriding it.</p>}
                </div>
              )}
              <Button type="button" size="sm" variant="outline" className="self-start" disabled={reviewBusy} onClick={() => { reviewRequestRef.current++; setReviewDecision(null) }}>
                <ShieldCheck className="mr-1.5 size-4" /> Inspect documents before approving
              </Button>
              <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-xs leading-relaxed">
                <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={reviewAttested} disabled={!reviewRequirements || reviewRequirements.some((item) => !item.complete)} onChange={(event) => setReviewAttested(event.target.checked)} />
                <span>I personally viewed the front and back of the government ID, the selfie and any required registration documents and verified they reasonably match the organization's records. This is a manual review, not automated biometric verification.</span>
              </label>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Provide clear correction instructions. These notes are visible to authorized organization administrators.</p>
          )}
          <div className="space-y-1.5">
            <label htmlFor="kyc-review-notes" className="text-sm font-semibold">{reviewDecision?.decision === 'APPROVE' ? (reviewProviderJobs[0] && reviewProviderJobs[0].state !== 'CLEAR' ? 'Manual override justification (required)' : 'Review notes (optional)') : 'Rejection reason (required)'}</label>
            <Textarea id="kyc-review-notes" value={reviewNotes} maxLength={500} rows={3} onChange={(event) => setReviewNotes(event.target.value)} placeholder={reviewDecision?.decision === 'APPROVE' ? 'Explain how documents and identity were verified, especially if the provider was inconclusive or unsuccessful…' : 'Explain which document needs correcting or replacing…'} />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={reviewBusy} onClick={() => setReviewDecision(null)}>Cancel</Button>
            <Button type="button" disabled={reviewBusy || (reviewDecision?.decision === 'APPROVE' ? !reviewAttested || !reviewRequirements || reviewRequirements.some((item) => !item.complete) || Boolean(reviewProviderJobs[0] && reviewProviderJobs[0].state !== 'CLEAR' && reviewNotes.trim().length < 20) : reviewNotes.trim().length < 10)} onClick={() => void submitDecision()}>
              {reviewBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {reviewDecision?.decision === 'APPROVE' ? 'Confirm manual approval' : 'Submit rejection'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

interface AdminEventRow {
  id: string
  title: string
  slug: string
  status: string
  visibility: string
  org: { name: string }
  _count: { tickets: number }
}

function EventsAdmin() {
  const { toast } = useToast()
  const [data, reload, loading] = useAdmin<{ items: AdminEventRow[] }>('/admin/events')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('ALL')
  const [pending, setPending] = useState<AdminEventRow | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const canSuspend = (event: AdminEventRow) => ['PUBLISHED', 'LIVE', 'SCHEDULED'].includes(event.status)
  const confirmSuspend = async () => {
    if (!pending || reason.trim().length < 10 || busy) return
    setBusy(true)
    try {
      await api.post('/admin/events/' + pending.id + '/suspend', { reason: reason.trim() })
      toast({ title: 'Event suspended', description: 'Event status updated; any notifications are handled by the delivery queue.' })
      setPending(null)
      setReason('')
      reload()
    } catch (error) {
      toast({
        title: 'Suspension failed',
        description: error instanceof ApiClientError ? error.message : 'The event was not changed.',
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <AdminLoader label="Loading events…" />
  if (!data) return <AdminReadFailure title="Events unavailable" reload={reload} />
  const items = data.items.filter((event) => {
    const term = query.trim().toLowerCase()
    return (status === 'ALL' || event.status === status) &&
      (!term || [event.title, event.org.name, event.slug].some((value) => value.toLowerCase().includes(term)))
  })
  const confirmButton = (event: AdminEventRow) => canSuspend(event) ? (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="rounded-full text-destructive hover:bg-destructive/10"
      onClick={() => { setPending(event); setReason('') }}
      aria-label={'Suspend event: ' + event.title}
    >
      Suspend
    </Button>
  ) : null

  return (
    <div className="space-y-4">
      <div>
        <h2 className="ievx-section-title">Event oversight</h2>
        <p className="mt-1 text-sm text-muted-foreground">Review published and pending event listings. Suspensions require a recorded reason.</p>
      </div>
      <div className="ievx-surface grid gap-2 p-2 sm:grid-cols-[minmax(0,1fr)_175px_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            className="h-11 rounded-xl pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search events and organizers…"
            aria-label="Search platform events"
          />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-11 w-full rounded-xl" aria-label="Filter platform events by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            {['ALL', 'DRAFT', 'PUBLISHED', 'SCHEDULED', 'LIVE', 'CANCELLED', 'ENDED', 'SUSPENDED'].map((value) => (
              <SelectItem key={value} value={value}>{value === 'ALL' ? 'All statuses' : humanize(value)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="sm" className="min-h-11" disabled={!query&&status==='ALL'} onClick={()=>{setQuery('');setStatus('ALL')}}>Clear filters</Button>
      </div>
      <p role="status" className="text-xs text-muted-foreground">{items.length} matching events on this page</p>
      <p className="text-xs text-muted-foreground" aria-live="polite">{items.length} of {data.items.length} loaded events</p>
      {items.length === 0 ? (
        <EmptyState title="No events match" description="Try a different search or clear the status filter." action={<Button variant="outline" onClick={() => { setQuery(''); setStatus('ALL') }}>Clear filters</Button>} />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {items.map((event) => (
              <article key={event.id} className="ievx-surface space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button type="button" className="text-left font-semibold text-primary hover:underline" onClick={() => navigate('/event/' + event.slug)}>{event.title}</button>
                    <p className="mt-1 text-xs text-muted-foreground">{event.org.name}</p>
                  </div>
                  <Badge variant={statusTone(event.status) === 'success' ? 'default' : 'secondary'}>{humanize(event.status)}</Badge>
                </div>
                <div className="flex items-end justify-between gap-2 border-t border-border/70 pt-3">
                  <div className="text-xs text-muted-foreground">
                    <p>Visibility: {humanize(event.visibility)}</p>
                    <p>Tickets: {event._count.tickets.toLocaleString()}</p>
                  </div>
                  {confirmButton(event)}
                </div>
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-2xl border border-border/70 md:block">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr><th scope="col" className="p-3">Event</th><th scope="col" className="p-3">Organizer</th><th scope="col" className="p-3">Status</th><th scope="col" className="p-3">Visibility</th><th scope="col" className="p-3">Tickets</th><th scope="col" className="p-3">Actions</th></tr>
              </thead>
              <tbody>
                {items.map((event) => (
                  <tr key={event.id} className="border-t border-border/50 hover:bg-secondary/30">
                    <td className="p-3"><button type="button" className="max-w-52 text-left font-medium text-primary hover:underline" onClick={() => navigate('/event/' + event.slug)}>{event.title}</button></td>
                    <td className="p-3 text-xs">{event.org.name}</td>
                    <td className="p-3"><Badge variant={statusTone(event.status) === 'success' ? 'default' : 'secondary'}>{humanize(event.status)}</Badge></td>
                    <td className="p-3 text-xs">{humanize(event.visibility)}</td>
                    <td className="p-3 tabular-nums">{event._count.tickets}</td>
                    <td className="p-3">{confirmButton(event)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Dialog open={Boolean(pending)} onOpenChange={(open) => { if (!open && !busy) { setPending(null); setReason('') } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm event suspension</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Suspending <strong>{pending?.title}</strong> can interrupt ticket sales or a live broadcast. Financial history is retained.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="event-suspend-reason">Reason (at least 10 characters)</Label>
            <Textarea
              id="event-suspend-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="State the moderation or compliance reason…"
            />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" disabled={busy} onClick={() => { setPending(null); setReason('') }}>Cancel</Button>
            <Button variant="destructive" disabled={busy || reason.trim().length < 10} onClick={() => void confirmSuspend()}>
              {busy ? 'Suspending…' : 'Suspend event'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Moderation() {
  const account=usePortal(s=>s.user)
  if(!account||!['MODERATOR','SUPER_ADMIN'].includes(account.role))return <EmptyState title="Moderator access required" description="Only authorized moderators can review private reports."/>
  return <ModerationWorkspace key={account.id} owner={account.id}/>
}
function ModerationWorkspace({owner}:{owner:string}) {
  const { toast } = useToast()
  const confirm=useConfirm()
  const active=useRef(false),lock=useRef(false),revision=useRef(0)
  const current=()=>active.current&&usePortal.getState().user?.id===owner
  const [notes,setNotes]=useState<Record<string,string>>({})
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(true)
  const [data,setData]=useState<{items:{id:string;targetType:string;targetId:string;reason:string;details?:string|null;status:string;createdAt:string;reporter?:{displayName:string}|null;actions:string[]}[]}|null>(null)
  const [evidence,setEvidence]=useState<{reportId:string;message:{body:string;createdAt:string;removedAt:string|null;sender:{displayName:string};attachment?:{filename:string;mime:string;size:number}|null}}|null>(null)
  const [reviewBusy,setReviewBusy]=useState<string|null>(null)
  const viewMessage=async(id:string)=>{
    if(lock.current||!current())return;lock.current=true;setReviewBusy(id);setEvidence(null)
    try{const result=await api.get<{message:{body:string;createdAt:string;removedAt:string|null;sender:{displayName:string};attachment?:{filename:string;mime:string;size:number}|null}}>(`/admin/moderation/${id}/message`);if(current())setEvidence({reportId:id,message:result.message})}
    catch(err){toast({description:err instanceof ApiClientError?err.message:'Could not view reported message.',variant:'destructive'})}
    finally{lock.current=false;if(current())setReviewBusy(null)}
  }
  const reload=useCallback(async()=>{
    const rev=++revision.current
    setLoading(true);setError('');setEvidence(null)
    try{const result=await api.get<NonNullable<typeof data>>('/admin/moderation');if(current()&&rev===revision.current)setData(result)}
    catch(err){if(current()&&rev===revision.current){setData(null);setError(err instanceof Error?err.message:'Could not load reports.')}}
    finally{if(current()&&rev===revision.current)setLoading(false)}
  },[owner])
  useEffect(()=>{active.current=true;void reload();return()=>{active.current=false;revision.current++}},[reload])
  const action = async (id: string, act: string) => {
    const report=data?.items.find(r=>r.id===id)
    if(!report?.actions.includes(act)||lock.current||!current())return
    const note=(notes[id]??'').trim()
    const impact=act==='REMOVE_CONTENT'||act==='SUSPEND_USER'
    if(impact&&note.length<10){setError('Enter a review reason of at least 10 characters.');return}
    lock.current=true;setReviewBusy(id);setError('')
    try {
      if(!await confirm({title:humanize(act)+'?',description:'Apply this decision to the selected '+humanize(report.targetType)+' report. '+(impact?'Reason: '+note:'The decision will be recorded in the audit log.'),tone:impact?'danger':'normal',confirmLabel:'Confirm decision'})||!current())return
      const result=await api.post<{status:string}>(`/admin/moderation/${id}/action`, { action:act,note,expectedUserId:owner })
      if(!current())return
      if(result.status!==moderationStatus(act))throw Error('Decision was not confirmed. Refresh the queue.')
      setEvidence(null)
      setNotes(prev=>{const next={...prev};delete next[id];return next})
      toast({ title: 'Report '+humanize(result.status) })
      await reload()
    } catch (err) {
      if(current())setError(err instanceof Error?err.message:'Action failed.')
    }finally{lock.current=false;if(current())setReviewBusy(null)}
  }

  if (loading) return <AdminLoader label="Loading reports…" />
  if (!data) return <div className="space-y-2"><p role="alert" className="text-destructive text-sm">{error||'Report queue unavailable.'}</p><Button onClick={()=>void reload()}>Retry</Button></div>
  if (data.items.length === 0) return <EmptyState title="No open reports" description="User reports on events, comments, broadcasts and private messages land here." />
  return (
    <div className="space-y-3">
      <Button variant="outline" disabled={!!reviewBusy} onClick={()=>void reload()}>Refresh report queue</Button>{error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
      {data.items.map((r) => (
        <Card key={r.id} className="rounded-2xl">
          <CardContent className="space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="capitalize">{humanize(r.targetType)}</Badge>
              <Badge variant="secondary" className="capitalize">{humanize(r.reason)}</Badge>
              <span className="text-xs text-muted-foreground">{relative(r.createdAt)} · by {r.reporter?.displayName ?? 'anonymous'}</span>
            </div>
            <p className="font-mono text-xs text-muted-foreground">target: {r.targetId}</p>
            {r.details && <p className="text-sm">{r.details}</p>}
            {r.targetType==='DIRECT_MESSAGE'&&<div className="space-y-2 rounded-xl border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Access is limited to this reported message and recorded in the audit log.</p>
              <Button size="sm" variant="outline" disabled={!!reviewBusy} onClick={()=>evidence?.reportId===r.id?setEvidence(null):void viewMessage(r.id)}>{evidence?.reportId===r.id?'Hide message':reviewBusy===r.id?'Loading…':'View reported message'}</Button>
              {evidence?.reportId===r.id&&<div className="space-y-1"><p className="text-xs font-semibold">{evidence.message.sender.displayName} · {relative(evidence.message.createdAt)}</p><p className="whitespace-pre-wrap break-words text-sm">{evidence.message.body}</p>{evidence.message.attachment&&<a className="block text-sm underline" href={'/api/v1/admin/moderation/'+encodeURIComponent(r.id)+'/attachment'}>Download reported attachment (review carefully)</a>}</div>}
            </div>}
            <p className="text-xs text-muted-foreground">Status: {humanize(r.status)}</p>
            <Label htmlFor={'moderation-note-'+r.id}>Review reason (required for removal or suspension)</Label>
            <Textarea id={'moderation-note-'+r.id} value={notes[r.id]??''} onChange={e=>setNotes(prev=>({...prev,[r.id]:e.target.value}))} maxLength={500} disabled={!!reviewBusy} placeholder="Record a concise, factual review reason."/>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {r.actions.map(act=><Button key={act} size="sm" variant={act==='REMOVE_CONTENT'||act==='SUSPEND_USER'?'destructive':'outline'} className="rounded-full" disabled={!!reviewBusy} onClick={()=>void action(r.id,act)}>{humanize(act)}</Button>)}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function Payments() {
  const { toast } = useToast()
  const [reviewOnly,setReviewOnly]=useState(false)
  const [data, reload, loading] = useAdmin<{
    items: { id: string; reference: string; status: string; provider: string; amountMinor: number; callbackCount: number; reconcileCheckCount: number; initiatedAt: string; failureReason?: string | null; order?: { reference: string; status: string; buyerEmail: string } | null }[]
    providerEvents: { id: string; reference?: string | null; status: string; receivedAt: string; errorNote?: string | null }[]
  }>(reviewOnly?'/admin/payments?status=REVIEW':'/admin/payments')

  const reconcile = async () => {
    try {
      const result = await api.post<{ sweep: string; result: unknown }>('/admin/sweeps/reconcile')
      toast({ title: 'Reconciliation sweep executed', description: JSON.stringify(result.result).slice(0, 140) })
      reload()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Sweep failed.', variant: 'destructive' })
    }
  }

  if (loading) return <AdminLoader label="Loading payment attempts…" />
  if (!data) return <AdminReadFailure title="Payments unavailable" reload={reload} />
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{data.items.length} recent attempts · callbacks durable + deduplicated · ≥5-min reconciliation rule</p>
        <div className="flex flex-wrap gap-2"><Button variant={reviewOnly?"default":"outline"} size="sm" onClick={()=>setReviewOnly(v=>!v)}>{reviewOnly?"Show all attempts":"Receipts needing review"}</Button><Button variant="outline" className="rounded-full" onClick={() => void reconcile()}><RotateCw className="mr-1.5 h-4 w-4" /> Run reconciliation now</Button></div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border/70">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">Reference</th><th className="p-3">Order</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Callbacks</th><th className="p-3">Reconcile</th><th className="p-3">Initiated</th></tr>
          </thead>
          <tbody>
            {data.items.map((a) => (
              <tr key={a.id} className="border-t border-border/50 hover:bg-secondary/30">
                <td className="p-3 font-mono text-xs">{a.reference}</td>
                <td className="p-3 text-xs">{a.order?.reference ?? '—'}<br /><span className="text-muted-foreground">{a.order?.buyerEmail}</span></td>
                <td className="p-3 font-semibold">{money(a.amountMinor)}</td>
                <td className="p-3">
                  <Badge variant={statusTone(a.status) === 'success' ? 'default' : a.status === 'UNKNOWN' || a.status === 'FAILED' ? 'destructive' : 'secondary'} className="capitalize text-[10px]">{a.failureReason?.startsWith('REVIEW:')?'Receipt needs review':humanize(a.status)}</Badge>
                  {a.failureReason && <p className="mt-1 max-w-52 text-[10px] text-destructive">{a.failureReason}</p>}
                </td>
                <td className="p-3 text-xs">{a.callbackCount}</td>
                <td className="p-3 text-xs">{a.reconcileCheckCount} checks</td>
                <td className="p-3 text-xs text-muted-foreground">{relative(a.initiatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Card className="rounded-2xl">
        <CardHeader className="pb-2"><CardTitle className="text-base">Provider events (redacted)</CardTitle></CardHeader>
        <CardContent className="max-h-64 space-y-1.5 overflow-y-auto ievx-scrollbar">
          {data.providerEvents.map((pe) => (
            <div key={pe.id} className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2 text-xs">
              <span className="font-mono">{pe.reference ?? '—'}</span>
              <span className="flex items-center gap-2">
                <Badge variant={pe.status === 'PROCESSED' ? 'default' : pe.status === 'DUPLICATE' ? 'secondary' : 'destructive'} className="text-[9px] capitalize">{humanize(pe.status)}</Badge>
                <span className="text-muted-foreground">{relative(pe.receivedAt)}</span>
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function Refunds() {
  const { toast } = useToast()
  const [data, reload, loading] = useAdmin<{ items: { id: string; type: string; status: string; amountMinor: number; reason: string; createdAt: string; order: { reference: string; status: string; totalMinor: number; event?: { title: string } | null } }[] }>('/admin/refunds')

  const act = async (id: string, op: 'approve' | 'process' | 'reject') => {
    try {
      const result = await api.post<{ status: string }>(`/admin/refunds/${id}/${op}`, op === 'process' ? {} : { note: 'Platform finance decision.' })
      toast(refundActionFeedback(op, result.status))
      reload()
    } catch (err) {
      if (err instanceof ApiClientError && err.extra && (err.extra as { elevated?: boolean }).elevated) {
        toast({ title: 'Password confirmation required', description: 'Open My Account → Profile → Security, confirm your password, then retry within 10 minutes.', variant: 'destructive' })
      } else {
        toast({ description: err instanceof ApiClientError ? err.message : 'Action failed.', variant: 'destructive' })
      }
    }
  }

  if (loading) return <AdminLoader label="Loading refund cases…" />
  if (!data) return <AdminReadFailure title="Refunds unavailable" reload={reload} />
  return (
    <div className="space-y-3">
      <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5">
        <CardContent className="p-4 text-sm text-amber-800 dark:text-amber-300">
          Confirm your password before processing (Profile → Security → Confirm identity). For real payments, finance must process the refund in the original provider back office and obtain independent evidence. Internal review does not return money or revoke tickets.
        </CardContent>
      </Card>
      {data.items.length === 0 && <EmptyState title="No refund cases" />}
      {data.items.map((rc) => (
        <Card key={rc.id} className="rounded-2xl">
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm">{rc.order.reference}</span>
                <Badge variant={statusTone(rc.status) === 'success' ? 'default' : 'secondary'} className="capitalize text-[10px]">{humanize(rc.status)}</Badge>
                <Badge variant="outline" className="text-[10px]">{rc.type === 'FULL' ? 'Full order' : rc.type === 'PARTIAL' ? 'Partial' : 'Manual only'}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{rc.order.event?.title ?? ''} · {money(rc.amountMinor)} · {rc.reason}</p>
              <p className="text-xs text-muted-foreground">Opened {relative(rc.createdAt)}</p>
            </div>
            <div className="flex gap-1.5">
              {rc.status === 'REQUESTED' && (
                <>
                  <Button size="sm" variant="outline" className="rounded-full" onClick={() => void act(rc.id, 'approve')}>Approve</Button>
                  <Button size="sm" variant="ghost" className="rounded-full" onClick={() => void act(rc.id, 'reject')}>Reject</Button>
                </>
              )}
              {rc.status === 'APPROVED' && (
                <Button size="sm" className="rounded-full" onClick={() => void act(rc.id, 'process')}><Play className="mr-1 h-3.5 w-3.5" /> Process / review</Button>
              )}
              {rc.status === 'MANUAL_TRACKED' && <span className="text-xs text-muted-foreground">{refundProgress(rc.status).title}</span>}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function Payouts() {
  const [data, reload, loading] = useAdmin<{ items: { id: string; amountMinor: number; status: string; createdAt: string; org: { name: string }; failureReason?: string | null; providerRef?: string | null }[] }>('/admin/payouts')

  if (loading) return <AdminLoader label="Loading payouts…" />
  if (!data) return <AdminReadFailure title="Payouts unavailable" reload={reload} />
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Historical payout records only. New third-party sales must settle directly through Paystack; Lightworld does not hold or redistribute seller proceeds. Resolve any historical liabilities through independent finance review. No payout approval, submission or simulator settlement action is offered here.
      </p>
      {data.items.length === 0 && <EmptyState title="No payouts" />}
      {data.items.map((p) => (
        <Card key={p.id} className="rounded-2xl">
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="font-bold">{money(p.amountMinor)}</p>
                <Badge variant={statusTone(p.status) === 'success' ? 'default' : 'secondary'} className="capitalize text-[10px]">{humanize(p.status)}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{p.org.name} · requested {relative(p.createdAt)}{p.providerRef ? ` · ${p.providerRef}` : ''}</p>
              {p.failureReason && <p className="mt-1 max-w-md text-[11px] text-amber-700">{p.failureReason}</p>}
            </div>
            <div className="flex gap-1.5">
              {isSimulatorPayout(p.id,p.providerRef) ? <span className="text-xs text-muted-foreground">Historical simulation · no real funds</span> : <span className="text-xs text-muted-foreground">Read-only historical record</span>}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function FeesPlans() {
  const { toast } = useToast()
  const [fees, reloadFees, feesLoading] = useAdmin<{ items: { id: string; version: number; name: string; ticketCommissionPct: number; processingFeePct: number; smsRateMinor: number; active: boolean }[] }>('/admin/fees')
  const [plans, reloadPlans, plansLoading] = useAdmin<{ items: { id: string; code: string; name: string; priceMinor: number; billingPeriodDays: number; entitlements: string }[] }>('/admin/plans')
  const [newFee, setNewFee] = useState({ name: '', commission: '5.00', processing: '1.95' })

  const createFee = async () => {
    if (!fees || feesLoading) return
    try {
      await api.post('/admin/fees', {
        name: newFee.name || undefined,
        ticketCommissionPct: Math.round(Number(newFee.commission) * 100),
        processingFeePct: Math.round(Number(newFee.processing) * 100),
      })
      toast({ title: 'New fee version active', description: 'Existing orders keep their immutable snapshots.' })
      setNewFee({ name: '', commission: '5.00', processing: '1.95' })
      reloadFees()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Failed.', variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-5">
      <Card className="rounded-2xl">
        <CardHeader className="pb-2"><CardTitle className="text-base">Fee versions (snapshot at purchase)</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {feesLoading ? <AdminLoader label="Loading fee versions…" /> : !fees ? <AdminReadFailure title="Fee versions unavailable" reload={reloadFees} /> : fees.items.length === 0 ? <EmptyState title="No fee versions" /> : null}
          {fees?.items.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2 text-sm">
              <span>v{f.version} · {f.name}</span>
              <span className="text-xs text-muted-foreground">
                commission {(f.ticketCommissionPct / 100).toFixed(2)}% · processing {(f.processingFeePct / 100).toFixed(2)}% · SMS {money(f.smsRateMinor)}/segment
              </span>
              {f.active && <Badge>Active</Badge>}
            </div>
          ))}
          <div className="grid gap-2 sm:grid-cols-[1fr_120px_120px_auto] pt-1">
            <Input value={newFee.name} onChange={(e) => setNewFee((f) => ({ ...f, name: e.target.value }))} placeholder="Version name" aria-label="Fee version name" />
            <Input value={newFee.commission} onChange={(e) => setNewFee((f) => ({ ...f, commission: e.target.value }))} placeholder="Commission %" inputMode="decimal" aria-label="Commission percent" />
            <Input value={newFee.processing} onChange={(e) => setNewFee((f) => ({ ...f, processing: e.target.value }))} placeholder="Processing %" inputMode="decimal" aria-label="Processing percent" />
            <Button className="rounded-full" disabled={!fees || feesLoading} onClick={() => void createFee()}>Publish version</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader className="pb-2"><CardTitle className="text-base">Subscription plans (editable dev labels)</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {plansLoading ? <AdminLoader label="Loading subscription plans…" /> : !plans ? <AdminReadFailure title="Subscription plans unavailable" reload={reloadPlans} /> : plans.items.length === 0 ? <EmptyState title="No subscription plans" /> : null}
          {plans?.items.map((p) => (
            <div key={p.id} className="rounded-lg bg-secondary/50 px-3 py-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{p.name} ({p.code})</span>
                <span className="font-bold text-primary">{p.priceMinor === 0 ? 'Free' : money(p.priceMinor)}/{p.billingPeriodDays}d</span>
              </div>
              <p className="text-xs text-muted-foreground">{p.entitlements}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

interface HubtelProbe {
  at: string
  ok: boolean
  verdict: string
  httpStatus: number | null
  detail: string
  snippet: string
}

function HubtelConnection() {
  const { toast } = useToast()
  const [data, reload, loading] = useAdmin<{ credentials: {
    checkout: { clientIdMasked: string; clientSecretMasked: string; base: string; source: string; configured: boolean }
    sendMoney: { clientIdMasked: string; clientSecretMasked: string; accountIdMasked: string; source: string; configured: boolean }
    sms: { clientIdMasked: string; clientSecretMasked: string; senderIdMasked: string; source: string; configured: boolean }
    paymentsMode: string
  }; lastProbe: HubtelProbe | null }>('/admin/hubtel')
  const [form, setForm] = useState({ clientId: '', clientSecret: '', accountId: '', smsSenderId: '', checkoutBase: '' })
  const [busy, setBusy] = useState<'save' | 'probe' | null>(null)

  const save = async () => {
    setBusy('save')
    try {
      const res = await api.post<{ saved: number; note: string }>('/admin/hubtel/credentials', form)
      toast({ title: 'Hubtel credentials saved', description: res.note })
      setForm({ clientId: '', clientSecret: '', accountId: '', smsSenderId: '', checkoutBase: '' })
      reload()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Failed to save credentials.', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  const probe = async () => {
    setBusy('probe')
    try {
      const res = await api.post<{ probe: HubtelProbe }>('/admin/hubtel/probe', {})
      toast({
        title: res.probe.ok ? 'Connection verified' : `Probe verdict: ${res.probe.verdict}`,
        description: res.probe.detail,
        variant: res.probe.ok ? 'default' : 'destructive',
      })
      reload()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Probe failed.', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <AdminLoader label="Loading Hubtel connection…" />
  if (!data) return <AdminReadFailure title="Hubtel connection unavailable" reload={reload} />
  const c = data.credentials

  return (
    <Card className="rounded-2xl">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-primary" /> Hubtel platform collections</span>
          <Badge variant={c.paymentsMode === 'UNAVAILABLE' ? 'destructive' : 'secondary'}>
            {c.paymentsMode === 'REAL' ? 'Credentials configured · verification pending' : c.paymentsMode === 'SIMULATOR' ? 'Development simulator' : 'Checkout unavailable'}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Legacy shared configuration remains for compatibility. Use the dedicated SMS card for SMS-only configuration. Hubtel checkout is restricted to platform-owned revenue; third-party payments must use certified direct Paystack settlement. Seller payout dispatch is disabled. Provider certification is required before real collections.
          Saved keys take effect immediately (no redeploy). Checkout base: <code className="rounded bg-secondary/60 px-1">{c.checkout.base}</code> (source: {c.checkout.source}).
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="hubtel-client-id">Client ID {c.checkout.clientIdMasked && <span className="text-xs text-muted-foreground">(saved: {c.checkout.clientIdMasked})</span>}</Label>
            <Input id="hubtel-client-id" value={form.clientId} onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))} placeholder="Paste from the Hubtel console" autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hubtel-client-secret">Client secret {c.checkout.clientSecretMasked && <span className="text-xs text-muted-foreground">(saved: {c.checkout.clientSecretMasked})</span>}</Label>
            <Input id="hubtel-client-secret" type="password" value={form.clientSecret} onChange={(e) => setForm((f) => ({ ...f, clientSecret: e.target.value }))} placeholder="Leave blank to keep the saved secret" autoComplete="new-password" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hubtel-account">Merchant account number {c.sendMoney.accountIdMasked && <span className="text-xs text-muted-foreground">(saved: {c.sendMoney.accountIdMasked})</span>}</Label>
            <Input id="hubtel-account" value={form.accountId} onChange={(e) => setForm((f) => ({ ...f, accountId: e.target.value }))} placeholder="Legacy merchant reference (payout dispatch disabled)" autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hubtel-sender">Approved SMS sender ID {c.sms.senderIdMasked && <span className="text-xs text-muted-foreground">(saved: {c.sms.senderIdMasked})</span>}</Label>
            <Input id="hubtel-sender" value={form.smsSenderId} onChange={(e) => setForm((f) => ({ ...f, smsSenderId: e.target.value }))} placeholder="e.g. IEVENTPLUX" autoComplete="off" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="hubtel-base">Checkout base URL (advanced — leave default unless the provider documents a change)</Label>
            <Input id="hubtel-base" value={form.checkoutBase} onChange={(e) => setForm((f) => ({ ...f, checkoutBase: e.target.value }))} placeholder={`Default: ${c.checkout.base}`} autoComplete="off" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button className="rounded-full" onClick={() => void save()} disabled={busy !== null}>
            {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Save credentials
          </Button>
          <Button variant="outline" className="rounded-full" onClick={() => void probe()} disabled={busy !== null}>
            {busy === 'probe' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
            Test connection
          </Button>
          <p className="text-[11px] text-muted-foreground">This diagnostic creates an unpaid platform-owned checkout session for ₵1.00; it is not proof of settlement. No seller collection or payout is initiated.</p>
        </div>
        {data.lastProbe && (
          <div className={`rounded-xl border px-3 py-2.5 text-xs ${data.lastProbe.ok ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-800' : 'border-amber-500/30 bg-amber-500/5 text-amber-800'}`}>
            <p className="font-bold">Last probe: {data.lastProbe.verdict}{data.lastProbe.httpStatus !== null ? ` (HTTP ${data.lastProbe.httpStatus})` : ''} · {relative(data.lastProbe.at)}</p>
            <p className="mt-0.5">{data.lastProbe.detail}</p>
            {data.lastProbe.snippet && (
              <details className="mt-1">
                <summary className="cursor-pointer select-none font-medium">Provider response snippet</summary>
                <pre className="ievx-scrollbar mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-background/70 p-2 text-[10px] leading-relaxed">{data.lastProbe.snippet}</pre>
              </details>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Integrations() {
  const { user } = usePortal()
  const [data, reload, loading] = useAdmin<{ integrations: { key: string; name: string; stage: string; configured: boolean; mode: string; detail: string }[]; validation: { errors: string[]; warnings: string[] } }>('/admin/integrations')

  if (loading) return <AdminLoader label="Loading integration health…" />
  if (!data) return <AdminReadFailure title="Integration health unavailable" reload={reload} />
  return (
    <div className="space-y-4">
      {user?.role === 'SUPER_ADMIN' && <AdminCommunicationsConfig onSaved={reload} />}
      {user?.role === 'SUPER_ADMIN' && <HubtelConnection />}
      {data.validation.warnings.length > 0 && (
        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5">
          <CardContent className="p-4 text-xs text-amber-800">
            <p className="font-bold">Configuration warnings</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              {data.validation.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          </CardContent>
        </Card>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {data.integrations.map((i) => (
          <Card key={i.key} className="rounded-2xl">
            <CardContent className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold">{i.name}</p>
                <Badge variant={i.mode === 'real' ? 'default' : i.mode === 'simulated' ? 'secondary' : 'outline'} className="capitalize">
                  {i.mode === 'real' && (
                    <span
                      aria-hidden="true"
                      className="efx-badge-ping__ping"
                      style={{ position: 'static', width: 7, height: 7, background: 'rgba(16, 185, 129, 0.55)', flex: 'none' }}
                    />
                  )}
                  {i.mode}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">{i.detail}</p>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">stage: {i.stage.replace('-', ' ')} · {i.configured ? 'credentials present' : 'credentials missing'}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

function useOperationalPage<T>(path:string,page:number):[T|null,()=>void,boolean]{
 const owner=usePortal(s=>s.user?.id),[data,setData]=useState<T|null>(null),[loading,setLoading]=useState(true),[revision,bump]=useState(0)
 useEffect(()=>{let active=true;const c=new AbortController();setLoading(true);setData(null)
 if(owner)void api.get<T>(path+'?page='+page+'&pageSize=50&expectedUserId='+encodeURIComponent(owner),{signal:c.signal}).then(result=>{if(active&&usePortal.getState().user?.id===owner)setData(result)}).catch(()=>{}).finally(()=>{if(active)setLoading(false)})
 else setLoading(false)
 return()=>{active=false;c.abort()}},[path,page,owner,revision])
 return [data,()=>bump(v=>v+1),loading]
}
function LogPager({page,hasMore,change,refresh}:{page:number;hasMore:boolean;change:(p:number)=>void;refresh:()=>void}){
 return <div className="flex flex-wrap items-center gap-2 py-2"><Button variant="outline" size="sm" disabled={page===1} onClick={()=>change(page-1)}>Previous</Button><span className="text-sm text-muted-foreground">Page {page}</span><Button variant="outline" size="sm" disabled={!hasMore||page>=10000} onClick={()=>change(page+1)}>Next</Button><Button variant="outline" size="sm" onClick={refresh}>Refresh</Button></div>
}

function SmsLog() {
  const [page,setPage]=useState(1)
  const [data,reload,loading] = useOperationalPage<{ items: { id: string; channel: string; status: string; provider: string; purpose: string; segmentsCount?: number | null; createdAt: string; }[]; mode: string;page:number;hasMore:boolean }>('/admin/sms',page)

  if (loading) return <AdminLoader label="Loading SMS log…" />
  if (!data) return <AdminReadFailure title="Message log unavailable" reload={reload} />
  return (
    <div className="space-y-3">
      <Badge variant={data.mode === 'real' ? 'default' : 'secondary'}>
        {data.mode === 'real' && (
          <span
            aria-hidden="true"
            className="efx-badge-ping__ping"
            style={{ position: 'static', width: 7, height: 7, background: 'rgba(16, 185, 129, 0.55)', flex: 'none' }}
          />
        )}
        {data.mode === 'real' ? 'Hubtel SMS credentials present · delivery unverified' : data.mode === 'unavailable' ? 'SMS not configured — no live delivery' : 'Dev simulator — no live messages'}
      </Badge>
      <div className="overflow-x-auto rounded-2xl border border-border/70">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">Channel</th><th className="p-3">Purpose</th><th className="p-3">Status</th><th className="p-3">Provider</th><th className="p-3">Segments</th><th className="p-3">When</th></tr>
          </thead>
          <tbody>
            {data.items.map((m) => (
              <tr key={m.id} className="border-t border-border/50 hover:bg-secondary/30">
                <td className="p-3 text-xs"><Badge variant="outline" className="text-[10px]">{m.channel}</Badge></td>

                <td className="p-3 text-xs capitalize">{humanize(m.purpose)}</td>
                <td className="p-3"><Badge variant={statusTone(m.status) === 'success' ? 'default' : 'secondary'} className="capitalize text-[10px]">{humanize(m.status)}</Badge></td>
                <td className="p-3 text-xs">{m.provider}</td>
                <td className="p-3 text-xs">{m.segmentsCount ?? '—'}</td>
                <td className="p-3 text-xs text-muted-foreground">{relative(m.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <LogPager page={page} hasMore={data.hasMore} change={setPage} refresh={reload}/><p className="text-[11px] text-muted-foreground">Message content and recipient addresses are not displayed in this operational summary. SMS provider acceptance is not handset delivery. SMTP server acceptance marks an email Sent; inbox delivery cannot be inferred. This log includes both channels and authorized provider tests.</p>
    </div>
  )
}

function AuditLog() {
  const [page,setPage]=useState(1)
  const [data,reload,loading] = useOperationalPage<{ items: { id: string; actorLabel: string; action: string; entityType: string; entityId: string; createdAt: string }[];page:number;hasMore:boolean }>('/admin/audit',page)

  if (loading) return <AdminLoader label="Loading audit trail…" />
  if (!data) return <AdminReadFailure title="Audit log unavailable" reload={reload} />
  return (
    <div className="space-y-1.5">
      <p className="text-sm text-muted-foreground">Read-only audit summary. Raw evidence and private request details are excluded.</p>
      {data.items.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary/40 px-3 py-2 text-xs">
          <Badge variant="outline" className="text-[9px]">{a.action}</Badge>
          <span className="font-medium">{a.actorLabel}</span>
          <span className="text-muted-foreground">→ {a.entityType} {a.entityId.slice(0, 10)}…</span>
          <span className="ml-auto text-muted-foreground">{relative(a.createdAt)}</span>
        </div>
      ))}
      <LogPager page={page} hasMore={data.hasMore} change={setPage} refresh={reload}/>
    </div>
  )
}

/* ───────────────────────────── Ops Health (R32) ───────────────────────────── */

type OpsTargetRow = {
  target: string
  status: string
  lastCheckedAt: string | null
  latencyMs: number | null
  detail: string | null
  uptime24h: number | null
  uptime7d: number | null
}

type OpsAlertRow = {
  id: string
  target: string
  severity: string
  title: string
  detail: string | null
  status: string
  checksWhileOpen: number
  createdAt: string
  resolvedAt: string | null
}

type BackupRunRow = {
  id: string
  status: string
  startedAt: string
  finishedAt: string | null
  tables: number
  tableRows: number
  bytes: string
  path: string
  checksum: string | null
  error: string | null
}

type OpsData = {
  targets: OpsTargetRow[]
  alerts: OpsAlertRow[]
  backups: BackupRunRow[]
  lastCheckedAt: string | null
  commands: { monitor: string; backup: string }
}

const TARGET_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  app: HeartPulse,
  worker: Loader2,
  realtime: Activity,
  database: Database,
}

function Ops() {
  const { toast } = useToast()
  const [data, reload, loading] = useAdmin<OpsData>('/admin/ops')
  const [checking, setChecking] = useState(false)

  const runCheck = async () => {
    setChecking(true)
    try {
      const res = await api.post<{ probes: { target: string; status: string; latencyMs: number }[]; alertsOpened: number; alertsResolved: number }>('/admin/ops/check', {})
      const up = res.probes.filter((p) => p.status === 'UP').length
      toast({
        title: `Health check: ${up}/${res.probes.length} targets UP`,
        description: res.alertsOpened > 0 ? `${res.alertsOpened} new alert(s) opened.` : res.alertsResolved > 0 ? `${res.alertsResolved} alert(s) resolved.` : 'Recorded to the uptime history.',
        variant: up === res.probes.length ? 'default' : 'destructive',
      })
      reload()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Check failed.', variant: 'destructive' })
    } finally {
      setChecking(false)
    }
  }

  if (loading) return <AdminLoader label="Loading ops history…" />
  if (!data) return <AdminReadFailure title="Ops unavailable" reload={reload} />

  const openAlerts = data.alerts.filter((a) => a.status === 'OPEN')
  const kb = (raw: string) => `${(Number(raw) / 1024).toFixed(1)} KB`

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Uptime history, alerts and backups — written by <span className="font-mono text-xs">ops:monitor</span> / <span className="font-mono text-xs">ops:backup</span>; the button records an on-demand cycle through the same runner.
        </p>
        <Button size="sm" className="rounded-full" disabled={checking} onClick={() => void runCheck()}>
          {checking ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <HeartPulse className="mr-1 h-4 w-4" aria-hidden />}
          Run check now
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {data.targets.map((t) => {
          const Icon = TARGET_ICONS[t.target] ?? Activity
          const fresh = t.status !== 'UNKNOWN'
          return (
            <Card key={t.target} className="rounded-2xl">
              <CardContent className="flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-secondary/40">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold capitalize">{t.target}</p>
                    {fresh ? (
                      <Badge variant={t.status === 'UP' ? 'default' : t.status === 'DOWN' ? 'destructive' : 'secondary'} className="text-[10px]">{t.status}</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">no check recorded yet</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t.lastCheckedAt ? `checked ${relative(t.lastCheckedAt)}` : 'never checked'}
                    {t.latencyMs != null && ` · ${t.latencyMs} ms`}
                    {t.target !== 'storage' && t.uptime24h != null && ` · 24h uptime ${t.uptime24h}%`}
                    {t.target !== 'storage' && t.uptime7d != null && ` · 7d ${t.uptime7d}%`}
                  </p>
                  {t.detail && <p className="mt-1 truncate text-xs text-destructive/80" title={t.detail}>{t.detail}</p>}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <Card className="rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm"><ShieldAlert className="h-4 w-4" aria-hidden /> Alerts{openAlerts.length > 0 && <Badge variant="destructive" className="text-[10px]">{openAlerts.length} open</Badge>}</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {data.alerts.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No alerts recorded — transitions only: an alert opens when a target first goes non-UP and closes when it recovers.</p>
          ) : (
            <div className="ievx-scrollbar max-h-72 overflow-y-auto">
              {data.alerts.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-2 border-b border-border/60 py-2.5 last:border-0">
                  <Badge variant={a.status === 'OPEN' ? 'destructive' : 'secondary'} className="text-[10px]">{a.severity}</Badge>
                  <p className="min-w-0 flex-1 truncate text-sm">{a.title}<span className="ml-1 text-xs text-muted-foreground">· {a.target} · {relative(a.createdAt)}</span></p>
                  <Badge variant={a.status === 'OPEN' ? 'default' : 'secondary'} className="text-[10px]">{a.status}</Badge>
                  {a.status === 'RESOLVED' && a.resolvedAt && <span className="text-xs text-muted-foreground">after {a.checksWhileOpen} non-UP checks</span>}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm"><Archive className="h-4 w-4" aria-hidden /> Backups</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {data.backups.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              No backups recorded yet — run <span className="font-mono text-xs">bun run ops:backup</span> from the project root (logical JSONL.gz snapshot of every table; PostgreSQL deployments additionally schedule pg_dump per the runbook).
            </p>
          ) : (
            <div className="ievx-scrollbar max-h-72 overflow-y-auto">
              {data.backups.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center gap-2 border-b border-border/60 py-2.5 last:border-0">
                  <Badge variant={b.status === 'OK' ? 'default' : b.status === 'FAILED' ? 'destructive' : 'secondary'} className="text-[10px]">{b.status}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{b.path.split('/').pop() ?? b.path}</p>
                    <p className="text-xs text-muted-foreground">
                      {relative(b.startedAt)} · {b.tables} tables · {b.tableRows.toLocaleString()} rows · {kb(b.bytes)}
                      {b.checksum && ` · sha256 ${b.checksum.slice(0, 12)}…`}
                    </p>
                    {b.error && <p className="truncate text-xs text-destructive/80" title={b.error}>{b.error}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/* ───────────────────────────── Taxonomy (R31) ───────────────────────────── */

// Icon slugs the public surfaces render (Discover chips fall back to Sparkles
// for anything unknown — the select only offers the known set).
const CATEGORY_ICON_CHOICES: { slug: string; label: string; Icon: ComponentType<{ className?: string; style?: CSSProperties }> }[] = [
  { slug: 'calendar', label: 'Calendar', Icon: Calendar },
  { slug: 'church', label: 'Church', Icon: Church },
  { slug: 'music', label: 'Music', Icon: Music },
  { slug: 'presentation', label: 'Presentation', Icon: Presentation },
  { slug: 'wrench', label: 'Wrench', Icon: Wrench },
  { slug: 'code', label: 'Code', Icon: Code2 },
  { slug: 'heart', label: 'Heart', Icon: Heart },
  { slug: 'users', label: 'Users', Icon: UsersIcon },
  { slug: 'sparkles', label: 'Sparkles', Icon: Sparkles },
  { slug: 'party-popper', label: 'Party popper', Icon: PartyPopper },
  { slug: 'activity', label: 'Activity', Icon: Activity },
]

const CategoryIconPreview = ({ icon, color }: { icon: string; color?: string | null }) => {
  const found = CATEGORY_ICON_CHOICES.find((c) => c.slug === icon)
  const Icon = found?.Icon ?? Sparkles
  return <Icon className="h-4 w-4" style={color ? { color } : undefined} aria-hidden />
}

type AdminCategory = {
  id: string
  name: string
  slug: string
  icon: string
  color: string
  sortOrder: number
  active: boolean
  eventCount: number
}

function Taxonomy() {
  const { toast } = useToast()
  const [data, reload, loading] = useAdmin<{ items: AdminCategory[] }>('/admin/categories')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<AdminCategory | null>(null)

  const toggleActive = async (c: AdminCategory) => {
    try {
      await api.post(`/admin/categories/${c.id}/update`, { active: !c.active })
      toast({ title: c.active ? 'Category deactivated' : 'Category activated', description: c.active ? 'It disappears from discovery filters and the event editor; existing events keep their label.' : 'It is selectable again everywhere.' })
      reload()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Action failed.', variant: 'destructive' })
    }
  }

  const remove = async (c: AdminCategory) => {
    try {
      await api.post(`/admin/categories/${c.id}/delete`, {})
      toast({ title: 'Category deleted' })
      reload()
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Delete failed.', variant: 'destructive' })
    }
  }

  if (loading) return <AdminLoader label="Loading categories…" />
  if (!data) return <AdminReadFailure title="Taxonomy unavailable" reload={reload} />

  const activeCount = data.items.filter((c) => c.active).length
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {activeCount} active of {data.items.length} — new categories are live immediately in discovery filters, homepage chips and the event editor.
        </p>
        <Button size="sm" className="rounded-full" onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" aria-hidden /> New category</Button>
      </div>
      {data.items.map((c) => (
        <Card key={c.id} className="rounded-2xl">
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-secondary/40">
              <CategoryIconPreview icon={c.icon} color={c.color} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{c.name}</p>
                {!c.active && <Badge variant="secondary" className="text-[10px]">Inactive</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">/{c.slug} · {c.eventCount} event{c.eventCount === 1 ? '' : 's'} · order {c.sortOrder} · <span className="font-mono">{c.color}</span></p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="rounded-full" onClick={() => setEditing(c)}><Pencil className="mr-1 h-3.5 w-3.5" aria-hidden /> Edit</Button>
              <Button size="sm" variant="outline" className="rounded-full" onClick={() => void toggleActive(c)}>{c.active ? 'Deactivate' : 'Activate'}</Button>
              <Button
                size="sm"
                variant="outline"
                className="rounded-full text-destructive"
                disabled={c.eventCount > 0}
                title={c.eventCount > 0 ? `In use by ${c.eventCount} event${c.eventCount === 1 ? '' : 's'} — deactivate instead` : 'Delete this category'}
                onClick={() => void remove(c)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}

      {creating && (
        <CategoryDialog
          onClose={() => setCreating(false)}
          onSubmit={async (form) => {
            await api.post('/admin/categories', form)
            setCreating(false)
            toast({ title: 'Category created', description: 'Live immediately across discovery.' })
            reload()
          }}
        />
      )}
      {editing && (
        <CategoryDialog
          category={editing}
          onClose={() => setEditing(null)}
          onSubmit={async (form) => {
            await api.post(`/admin/categories/${editing.id}/update`, form)
            setEditing(null)
            toast({ title: 'Category updated' })
            reload()
          }}
        />
      )}
    </div>
  )
}

function CategoryDialog({ category, onClose, onSubmit }: {
  category?: AdminCategory
  onClose: () => void
  onSubmit: (form: { name: string; icon: string; color: string; sortOrder: number }) => Promise<void>
}) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    name: category?.name ?? '',
    icon: category?.icon ?? 'calendar',
    color: category?.color ?? '#10b981',
    sortOrder: String(category?.sortOrder ?? 0),
  })
  const preview = CATEGORY_ICON_CHOICES.find((c) => c.slug === form.icon)

  const submit = async () => {
    setBusy(true)
    try {
      await onSubmit({ name: form.name.trim(), icon: form.icon, color: form.color, sortOrder: Number(form.sortOrder) || 0 })
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Could not save.', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? `Edit: ${category.name}` : 'New category'}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          {category && (
            <div className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
              Slug <span className="font-mono">/{category.slug}</span> is immutable — events reference it directly.
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="cat-name">Name</Label>
            <Input id="cat-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Cinema Night" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cat-icon">Icon</Label>
            <div className="flex items-center gap-2">
              <Select value={form.icon} onValueChange={(v) => setForm((f) => ({ ...f, icon: v }))}>
                <SelectTrigger id="cat-icon" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORY_ICON_CHOICES.map((c) => (
                    <SelectItem key={c.slug} value={c.slug}>
                      <span className="flex items-center gap-2"><c.Icon className="h-3.5 w-3.5" /> {c.label}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-secondary/40">
                {preview ? <preview.Icon className="h-4 w-4" style={{ color: form.color }} /> : <Sparkles className="h-4 w-4" />}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cat-color">Color</Label>
              <div className="flex items-center gap-2">
                <input
                  id="cat-color"
                  type="color"
                  className="h-9 w-12 cursor-pointer rounded-lg border border-border/70 bg-card p-1"
                  value={form.color}
                  onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                />
                <span className="font-mono text-xs text-muted-foreground">{form.color}</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cat-sort">Sort order</Label>
              <Input id="cat-sort" inputMode="numeric" value={form.sortOrder} onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value.replace(/\D/g, '') }))} placeholder="0" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="rounded-full" onClick={onClose}>Cancel</Button>
            <Button className="rounded-full" disabled={busy || form.name.trim().length < 3} onClick={() => void submit()}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
              {category ? 'Save changes' : 'Create'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Sweeps() {
  const { toast } = useToast()
  const [busy, setBusy] = useState('')

  const run = async (kind: string) => {
    setBusy(kind)
    try {
      const result = await api.post<{ sweep: string; result: unknown }>(`/admin/sweeps/${kind}`)
      toast({ title: `${humanize(kind)} sweep complete`, description: JSON.stringify(result.result).slice(0, 160) })
    } catch (err) {
      toast({ description: err instanceof ApiClientError ? err.message : 'Sweep failed.', variant: 'destructive' })
    } finally {
      setBusy('')
    }
  }

  const sweeps = [
    { key: 'reconcile', label: 'Payment reconciliation', desc: '≥5-min status checks with bounded retries; unresolved → UNKNOWN in the ops queue.' },
    { key: 'reservations', label: 'Release expired holds', desc: 'Frees inventory from abandoned checkouts; never touches paid orders.' },
    { key: 'lifecycle', label: 'Event lifecycle', desc: 'Scheduled publishes, auto-end, promotion schedule transitions.' },
    { key: 'reminders', label: 'Send 24h reminders', desc: 'Idempotent per event/day via markers.' },
    { key: 'sms', label: 'SMS delivery poll', desc: 'ACCEPTED → DELIVERED/FAILED only from provider states (simulator: labelled).' },
  ]

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">The worker (:3001) runs these continuously. Run them manually to verify behaviour instantly.</p>
      {sweeps.map((s) => (
        <Card key={s.key} className="rounded-2xl">
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{s.label}</p>
              <p className="text-xs text-muted-foreground">{s.desc}</p>
            </div>
            <Button variant="outline" className="rounded-full" disabled={busy === s.key} onClick={() => void run(s.key)}>
              {busy === s.key && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />} Run now
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
