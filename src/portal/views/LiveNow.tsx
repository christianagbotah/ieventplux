'use client'

import { useEffect, useState } from 'react'
import { Radio, Monitor, Play, Users, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { api } from '../api'
import { navigate } from '../router'
import { EmptyState } from '../components/EventCard'
import { money, dateLong } from '../format'
import {liveDirectory,broadcastAccessLabel,broadcastDirectoryStatus,type DirectoryBroadcast} from '../../../mobile/src/lib/live-directory'

type BroadcastRow=DirectoryBroadcast

export default function LiveNow() {
  const [live, setLive] = useState<BroadcastRow[] | null>(null)
  const [replays, setReplays] = useState<BroadcastRow[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setRefreshing(true)
    void api
      .get<{ live: BroadcastRow[]; replays: BroadcastRow[] }>('/discovery/live', { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        const directory=liveDirectory(data)
        setLive(directory.live)
        setReplays(directory.replays)
        setLoadError(false)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setLoadError(true)
        // Do not describe a stale directory as current live availability.
        setLive([])
        setReplays([])
      }).finally(() => {
        if (!controller.signal.aborted) setRefreshing(false)
      })
    return () => controller.abort()
  }, [refreshKey])

  useEffect(() => {
    const refreshVisible=()=>{if(!document.hidden)setRefreshKey(current=>current+1)}
    const id = window.setInterval(refreshVisible, 60_000)
    document.addEventListener('visibilitychange',refreshVisible)
    return () => {window.clearInterval(id);document.removeEventListener('visibilitychange',refreshVisible)}
  }, [])

  const summary=broadcastDirectoryStatus(live!==null&&!refreshing,loadError,live?.length??0)
  const accessLabel=(b:BroadcastRow)=>broadcastAccessLabel(b,money)

  return (
    <div className="mx-auto max-w-6xl px-3 py-3 sm:px-5">
      <header className="mb-3 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#102b34] via-[#123b38] to-[#33232e] p-4 text-white sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#b7f5e9]"><Radio className="size-4" aria-hidden/> THE LIVE EXPERIENCE</span><span role="status" className="rounded-full border border-white/20 bg-black/20 px-2.5 py-1 text-xs font-semibold">{summary.label}</span></div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Live &amp; replays</h1>
        <p className="mt-1 text-sm text-[#dfedea]">Watch public and ticketed broadcasts.</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/20 pt-3"><div><p className="text-2xl font-bold tabular-nums">{summary.count===null?'—':summary.count.toLocaleString()}</p><p className="text-xs text-[#dfedea]">Live broadcasts</p></div><Button variant="outline" className="min-h-11 rounded-xl border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" disabled={refreshing} onClick={()=>setRefreshKey(current=>current+1)}><RefreshCw className={'size-4 '+(refreshing?'animate-spin':'')} aria-hidden/>Refresh</Button></div>
      </header>
      <button type="button" className="mb-4 flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card p-3 text-left hover:border-primary/40" onClick={()=>navigate('/personal-meetings')}>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Users className="size-5" aria-hidden/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Group meetings</span><span className="block text-xs text-muted-foreground">Host or join a voice or video room.</span></span><span className="text-xl text-primary" aria-hidden>›</span>
      </button>

      {loadError && (
        <div role="alert" className="ievx-surface mb-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span>Live broadcasts could not be refreshed. Current availability is unknown.</span>
          <Button size="sm" variant="outline" onClick={() => setRefreshKey((current) => current + 1)}>Retry</Button>
        </div>
      )}

      {summary.onAir && live !== null && live.length > 0 && (
        <div className="mb-8">
          <div className="ievx-surface flex items-center gap-3 border-destructive/20 bg-destructive/5 px-5 py-4">
            <span className="ievx-live-dot" aria-hidden />
            <h2 className="text-lg font-extrabold tracking-tight">On air now</h2>
            <span className="ml-auto text-sm font-semibold text-muted-foreground">{live.length} broadcast{live.length === 1 ? '' : 's'}</span>
          </div>
        </div>
      )}

      {live === null || refreshing ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="ievx-skeleton h-56 rounded-2xl" />)}
        </div>
      ) : live.length === 0 && loadError ? (
        <EmptyState title="Live broadcasts unavailable" description="The live feed could not be loaded. Please retry." action={<Button variant="outline" className="rounded-full" onClick={() => setRefreshKey((current) => current + 1)}>Retry</Button>} />
      ) : live.length === 0 ? (
        <EmptyState title="No live broadcasts right now" description="Explore upcoming events and check back for new broadcasts." action={<Button className="rounded-full" onClick={() => navigate('/')}>Discover events</Button>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {live.map((b, i) => (
            <Card key={b.id} className="group flex h-full flex-col gap-0 overflow-hidden rounded-2xl py-0 shadow-none hover:border-primary/40" style={{ animationDelay: `${i * 60}ms` }}>
              <button className="block w-full text-left" onClick={() => navigate(`/broadcast/${b.id}`)} aria-label={`Watch ${b.title}`}>
                <div className="relative aspect-video max-h-64 w-full shrink-0 overflow-hidden bg-muted">
                  {b.event.coverImageUrl && (
                    <img src={b.event.coverImageUrl} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" />
                  )}
                  <div className="absolute inset-0 bg-black/35" />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-1 text-[11px] font-bold uppercase text-white">
                    <span className="ievx-live-dot" style={{ background: 'white' }} /> {summary.onAir?'Live':'Checking'}
                    <span className="efx-badge-ping__ping" aria-hidden style={{ left: '10px', right: 'auto', top: 'calc(50% - 4px)', width: '8px', height: '8px' }} />
                  </span>
                  <span className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-[#06594f] shadow-lg transition-transform group-hover:scale-110">
                    <Play className="ml-0.5 h-6 w-6 fill-[#06594f]" aria-hidden />
                  </span>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-4 pt-8">
                    <p className="h-12 line-clamp-2 break-words text-base font-semibold leading-6 text-white">{b.title}</p>
                    <p className="truncate text-xs text-white/80">{b.event.org.name}{b.startedAt ? ` · started ${new Date(b.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</p>
                  </div>
                </div>
              </button>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline" className="text-[11px]">{accessLabel(b)}</Badge>
                  {typeof b.viewerCapacity==='number'&&Number.isSafeInteger(b.viewerCapacity)&&b.viewerCapacity>0&&<Badge variant="secondary" className="text-[11px] gap-1"><Users className="h-3 w-3" /> Capacity {b.viewerCapacity.toLocaleString()}</Badge>}
                </div>
                <button
                  type="button"
                  className="efx-ripple-click-button ievx-press ml-auto shrink-0"
                  style={{ fontSize: '0.9rem', padding: '0.55rem 1rem', borderRadius: '999px' }}
                  onClick={() => navigate(`/broadcast/${b.id}`)}
                >
                  Watch now
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {!refreshing && !loadError && replays && replays.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><Monitor className="h-5 w-5 text-primary" aria-hidden /> Replays & recordings</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {replays.map((b) => (
              <button key={b.id} className="ievx-card-hover flex h-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-card text-left" onClick={() => navigate(`/broadcast/${b.id}`)}>
                <div className="relative aspect-video w-full shrink-0 overflow-hidden bg-muted">
                  {b.event.coverImageUrl && (
                    <img src={b.event.coverImageUrl} alt="" className="h-full w-full object-cover opacity-80" loading="lazy" />
                  )}
                  <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">REPLAY</span>
                </div>
                <div className="flex w-full flex-1 flex-col p-3.5">
                  <p className="h-10 line-clamp-2 break-words text-sm font-semibold leading-5">{b.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{b.event.org.name}</p>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                    {b.endedAt ? dateLong(b.endedAt) : ''}{b.minutesUsed ? ` · ${Math.round(b.minutesUsed)} min` : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
                    <Badge variant="outline" className="text-[10px]">{accessLabel(b)}</Badge>

                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
