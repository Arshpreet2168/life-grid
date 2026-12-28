import React, { useEffect, useState, useCallback, useRef, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowDownToLine, ArrowLeft, BookOpen, CalendarDays, Check, CheckCircle2, ChevronRight, CircleDollarSign, ClipboardList, Cloud, Code2, Droplets, Dumbbell, Flame, HeartPulse, LayoutDashboard, LogOut, Menu, Moon, PanelsTopLeft, Plus, RefreshCw, Settings, ShieldCheck, Sparkles, Target, Trash2, Trophy, Utensils, X, Zap, type LucideIcon } from 'lucide-react'
import { supabase } from './supabase'
import { adjustWater, clearLocal, listRecords, resolveConflict, saveRecord, subscribe, syncRecords } from './store'
import { localDate, scoreGoals, stableId, weekStart, type Goal, type LocalRecord, type Kind } from './types'
import { TrackingModule, daySummary } from './modules'
import { AssistantPage, useLocalAssistant } from './local-assistant'
import { createDemo, DEMO_SESSION } from './demo'
import './style.css'

type Page = 'today' | 'goals' | 'settings' | 'Workout' | 'Food' | 'Body' | 'Habits' | 'Academics' | 'Projects' | 'Money' | 'Reports' | 'Assistant'
const modules: [string, LucideIcon][] = [
  ['Workout', Dumbbell], ['Food', Utensils], ['Body', HeartPulse], ['Habits', Flame],
  ['Academics', BookOpen], ['Projects', Code2], ['Money', CircleDollarSign], ['Reports', Activity], ['Assistant', Sparkles]
]
const defaults = { waterTarget: 4, kcalTarget: 2300, proteinTarget: 130, bodyGoal: '', sleepTime: '23:00', wakeTime: '05:30', nap: '60–90 min', gymStart: '06:00', gymEnd: '07:15', timezone: 'Asia/Kolkata' }
const goalOf = (r: LocalRecord) => r.data as unknown as Goal
const dateLabel = (d: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'))
const periodFor = (g: Goal, date: string) => g.frequency === 'weekly' ? weekStart(date) : g.frequency === 'long-term' ? 'all' : date
const checkId = (goal: string, period: string) => stableId('check:' + goal + ':' + period)
const findData = (rows: LocalRecord[], kind: string, date?: string) => rows.find(r => !r.deleted && r.kind === kind && (date === undefined || r.data.date === date))

function Brand() {
  return <div className="brand"><div className="brand-mark"><PanelsTopLeft size={27} strokeWidth={2.4} aria-hidden="true"/></div><div><strong>Life Grid</strong><small>PERSONAL WORKSPACE</small></div></div>
}
function App() {
  const [session, setSession] = useState<{ user: { id: string; email?: string } } | null>(null)
  const [demoId, setDemoId] = useState<string | null>(() => {
    const id = sessionStorage.getItem(DEMO_SESSION)
    return id && /^demo:[0-9a-f-]{36}$/i.test(id) ? id : null
  })
  const [ready, setReady] = useState(false)
  const [loadedRows, setRows] = useState<LocalRecord[]>([])
  const [page, setPage] = useState<Page>('today')
  const [date, setDate] = useState(localDate())
  const [status, setStatus] = useState('Connecting')
  const [error, setError] = useState('')
  const [menu, setMenu] = useState(false)
  const [quick, setQuick] = useState(false)
  const [modal, setModal] = useState<'goal' | 'sleep' | 'review' | 'conflicts' | 'reauth' | null>(null)
  const [editing, setEditing] = useState<LocalRecord | null>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const user = demoId ?? session?.user.id
  const rows = loadedRows.filter(r => r.user_id === user)
  const account = demoId ? { id:demoId, email:'Local demo' } : session?.user
  useEffect(() => {
    if (!supabase) { setReady(true); return }
    let mounted = true
    if (!navigator.onLine) {
      try {
        const cached = localStorage.getItem('jade-offline-identity')
        if (cached) { setSession({ user: JSON.parse(cached) }); setReady(true) }
      } catch { /* A missing or invalid cache requires sign-in. */ }
    }
    const accept = (s: { user: { id: string; email?: string } } | null) => {
      if (!mounted) return
      if (s) {
        const identity = { id: s.user.id, email: s.user.email }
        localStorage.setItem('jade-offline-identity', JSON.stringify(identity))
        setSession({ user: identity })
      } else if (navigator.onLine) setSession(null)
      setReady(true)
    }
    supabase.auth.getSession().then(({ data, error }) => {
      accept(data.session)
      if (mounted && error && navigator.onLine) setError(error.message)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => accept(s))
    return () => { mounted = false; data.subscription.unsubscribe() }
  }, [])
  const refresh = useCallback(async () => { if (user) setRows(await listRecords(user)) }, [user])
  const sync = useCallback(async () => {
    if (!user) return
    if (demoId) { setStatus('Demo local'); return }
    if (!navigator.onLine) { setStatus('Offline'); return }
    setStatus('Syncing')
    try {
      let current: LocalRecord[] = []
      for (let attempt = 0; attempt < 4; attempt++) {
        await syncRecords(user)
        current = await listRecords(user)
        if (!current.some(r => r.dirty && r.conflict === undefined)) break
      }
      // Seed once after the first successful cloud read, never with sample logs.
      if (!current.some(r => r.kind === 'profile')) {
        await saveRecord(user, 'profile', defaults, await stableId('profile:' + user))
        for (const [title, weight] of [['Academics', 50], ['Projects', 50]] as const) {
          await saveRecord(user, 'goal', { title, frequency: 'daily', weight, active: true }, await stableId('initial:' + user + ':' + title))
        }
        await syncRecords(user)
        current = await listRecords(user)
      }
      setRows(current)
      setStatus(current.some(r => r.conflict !== undefined) ? 'Conflict' : current.some(r => r.dirty) ? 'Pending' : 'Synced')
    } catch (e) {
      setStatus(navigator.onLine ? 'Sync paused' : 'Offline')
      setError(e instanceof Error ? e.message : 'Sync failed. Your changes remain on this device.')
      await refresh()
    }
  }, [user, demoId, refresh])
  useEffect(() => {
    setRows([])
    if (!user) return
    void refresh()
    const unsub = subscribe(() => { void refresh() })
    void sync()
    const online = () => { void sync() }
    const offline = () => setStatus(demoId ? 'Demo local' : 'Offline')
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    const timer = window.setInterval(() => { void sync() }, 30000)
    const visible = () => { if (document.visibilityState === 'visible') void sync() }
    document.addEventListener('visibilitychange', visible)
    return () => { unsub(); clearInterval(timer); window.removeEventListener('online', online); window.removeEventListener('offline', offline); document.removeEventListener('visibilitychange', visible) }
  }, [user, demoId, refresh, sync])
  const write = async (kind: Parameters<typeof saveRecord>[1], data: Record<string, unknown>, id?: string, deleted = false) => {
    if (!user) return
    try {
      await saveRecord(user, kind, data, id, deleted)
      await refresh()
      setStatus(demoId ? 'Demo local' : navigator.onLine ? 'Pending' : 'Offline')
      void sync()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save on this device.') }
  }
  const logout = async () => {
    if (demoId) {
      await clearLocal(demoId)
      sessionStorage.removeItem(DEMO_SESSION)
      setDemoId(null); setRows([]); setPage('today'); setMenu(false); setError('')
      return
    }
    if (!user || !supabase) return
    const current = await listRecords(user)
    if (current.some(r => r.dirty)) { setError('Sync or resolve pending changes before signing out.'); return }
    const { error } = await supabase.auth.signOut()
    if (error) { setError(error.message); return }
    await clearLocal(user)
    localStorage.removeItem('jade-offline-identity')
    setPage('today'); setMenu(false)
  }
  const importBackup = async (file: File) => {
    if (!user) return
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Backup exceeds the 20 MB limit.')
      const backup = JSON.parse(await file.text()) as { version?: number; records?: unknown }
      if (backup.version !== 1 || !Array.isArray(backup.records)) throw new Error('Choose a Life Grid, Life Grid or Jade Track JSON backup.')
      const kinds: Kind[] = ['profile','goal','check','day','review','workout_plan','workout','food','saved_meal','body','metric','habit','habit_log','subject','schedule','attendance','assignment','exam','project','task','coding','expense','budget','assistant_job']
      const ids = new Set<string>()
      const records = backup.records as { id: string; kind: Kind; data: Record<string, unknown>; deleted: boolean }[]
      for (const r of records) {
        if (!r || typeof r.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.id)
          || ids.has(r.id) || !kinds.includes(r.kind) || !r.data || typeof r.data !== 'object' || Array.isArray(r.data)
          || typeof r.deleted !== 'boolean') throw new Error('The backup contains an invalid record.')
        if (r.kind === 'goal' && (typeof r.data.title !== 'string' || !['daily','weekly','long-term'].includes(String(r.data.frequency))
          || typeof r.data.weight !== 'number' || typeof r.data.active !== 'boolean')) throw new Error('The backup contains an invalid goal.')
        const old = rows.find(x => x.id === r.id)
        if (old && old.kind !== r.kind) throw new Error('A backup record has a different type from the current record.')
        ids.add(r.id)
      }
      if (!confirm(`Restore ${records.length} records? Matching records will be replaced. Other records will stay.`)) return
      setStatus(navigator.onLine ? 'Saving' : 'Offline')
      for (const r of records) {
        const existingProfile = r.kind === 'profile' ? rows.find(x => x.kind === 'profile' && !x.deleted) : undefined
        await saveRecord(user, r.kind, r.data, existingProfile?.id ?? r.id, r.deleted)
      }
      await refresh()
      void sync()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not restore backup.'); await refresh() }
  }
  const assistant = useLocalAssistant(rows, write, !!user && !demoId)
  if (!ready) return <div className="loading">Opening workspace…</div>
  if (!account) return <Login configured={!!supabase} onDemo={async () => {
    const id = await createDemo()
    sessionStorage.setItem(DEMO_SESSION, id)
    setDemoId(id); setPage('today'); setError('')
  }} />
  const profile = findData(rows, 'profile')
  const prefs = { ...defaults, ...profile?.data } as typeof defaults
  const day = findData(rows, 'day', date)
  const metric = findData(rows, 'metric', date)
  const review = findData(rows, 'review', date)
  const dayType = String(day?.data.type ?? (new Date(date + 'T12:00:00Z').getUTCDay() === 0 ? 'rest' : 'normal'))
  const goals = rows.filter(r => r.kind === 'goal' && !r.deleted && goalOf(r).active)
  const checks = rows.filter(r => r.kind === 'check' && !r.deleted)
  const checkFor = (r: LocalRecord) => {
    const g = goalOf(r)
    return checks.find(c => c.data.goalId === r.id && c.data.period === periodFor(g, date))?.data.done === true
  }
  const applicable = goals.filter(r => dayType === 'normal' || goalOf(r).frequency !== 'daily' || r.data.includeSpecial === true)
  const score = scoreGoals(applicable.map(r => ({ weight: goalOf(r).weight, done: checkFor(r) })))
  const done = applicable.filter(checkFor).length
  const water = Number(metric?.data.water ?? 0)
  const summary = daySummary(rows, date)
  const target = Math.max(0.25, Number(prefs.waterTarget) || 4)
  const toggle = async (r: LocalRecord) => {
    setStatus(navigator.onLine ? 'Saving' : 'Offline')
    const period = periodFor(goalOf(r), date)
    const id = await checkId(r.id, period)
    await write('check', { goalId: r.id, period, done: !checkFor(r), completedOn: !checkFor(r) ? date : null }, id)
  }
  const setWater = async (delta: number) => {
    if (!user) return
    setStatus(navigator.onLine ? 'Saving' : 'Offline')
    try { await adjustWater(user, date, delta); await refresh(); void sync() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save water.') }
  }
  const navigate = (p: Page) => { setPage(p); setMenu(false); setQuick(false) }
  const quickLog = (p: Page) => { setPage(p); setMenu(false); setQuick(true) }
  const habits = rows.filter(r => r.kind === 'habit' && !r.deleted)
  const habitLogs = rows.filter(r => r.kind === 'habit_log' && !r.deleted)
  const plan = rows.find(r => r.kind === 'workout_plan' && !r.deleted && r.data.weekday === (new Date(date + 'T12:00:00Z').getUTCDay() || 7))
  const toggleHabit = async (r: LocalRecord) => {
    const done = habitLogs.some(l => l.data.habitId === r.id && l.data.date === date && l.data.done === true)
    setStatus(navigator.onLine ? 'Saving' : 'Offline')
    await write('habit_log', { habitId: r.id, date, done: !done }, await stableId('habit:' + r.id + ':' + date))
  }
  const openGoal = (r: LocalRecord | null = null) => { setEditing(r); setModal('goal') }
  const conflicts = rows.filter(r => r.conflict !== undefined)
  const pending = rows.filter(r => r.dirty).length
  return <div className="app-shell">
    {menu && <button className="scrim" aria-label="Close navigation" onClick={() => setMenu(false)}/>}
    <aside className={menu ? 'sidebar open' : 'sidebar'}>
      <Brand />
      <div className="nav-label">WORKSPACE</div>
      <nav className="nav">
        {([['today', 'Today', LayoutDashboard], ['goals', 'Goals', Target], ['settings', 'Settings', Settings]] as const).map(([id, label, Icon]) =>
          <button key={id} className={page === id ? 'nav-item active' : 'nav-item'} onClick={() => navigate(id)}><Icon size={19}/><span>{label}</span>{page === id && <span className="active-dot"/>}</button>)}
      </nav>
      <div className="nav-label module-label">MODULES</div>
      <div className="module-nav">{modules.map(([name, Icon]) => <button key={name} className={page === name ? 'nav-item active' : 'nav-item'} onClick={() => navigate(name as Page)}><Icon size={17}/><span>{name}</span></button>)}</div>
      <div className="sidebar-bottom"><div className="avatar">{account.email?.[0]?.toUpperCase() ?? 'L'}</div><div className="account"><strong>{demoId ? 'Demo workspace' : 'Personal account'}</strong><small>{account.email}</small></div><button className="icon-button" title={demoId ? 'Exit demo' : 'Sign out'} onClick={() => void logout()}><LogOut size={18}/></button></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="crumb"><button className="menu-button" onClick={() => setMenu(true)} aria-label="Open navigation"><Menu size={21}/></button><span>Workspace</span><ChevronRight size={15}/><strong>{page === 'today' ? 'Today' : page === 'goals' ? 'Goals' : page === 'settings' ? 'Settings' : page}</strong></div>
        <button className={'sync-pill ' + (status === 'Synced' || demoId ? 'good' : '')} onClick={() => conflicts.length ? setModal('conflicts') : void sync()}><Cloud size={16}/><span>{demoId ? 'Demo local' : status}</span>{status === 'Syncing' && <RefreshCw size={13}/>}</button>
      </header>
      <div className="content">
      {demoId && <div className="demo-banner"><span><strong>Demo workspace</strong> · Fictional data, saved only in this browser.</span><button className="secondary" onClick={() => void logout()}>Exit demo</button></div>}
      {error && <div className="error-banner"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><X size={17}/></button></div>}
      {conflicts.length > 0 && <button className="conflict-banner" onClick={() => setModal('conflicts')}>Resolve {conflicts.length} sync conflict(s) <ChevronRight size={16}/></button>}
      {page === 'today' && <>
        <div className="page-heading"><div><div className="eyebrow"><span className="eyeline"/> DAILY WORKSPACE</div><h1>Today overview</h1><p>Check in, keep track, and wrap up your day.</p></div>
          <label className="date-control"><CalendarDays size={18}/><input aria-label="Selected date" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)}/></label>
        </div>
        {date !== localDate() && <button className="text-button back-today" onClick={() => setDate(localDate())}><ArrowLeft size={15}/> Back to today</button>}
        <section className="hero">
          <div className="hero-copy"><div className="hero-tag"><Zap size={14}/> DAILY CHECK-IN</div><h2>{dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
            <p>{dayType === 'normal' ? 'Your daily progress at a glance.' : dayType === 'rest' ? 'Rest day · take the space you need.' : 'Exam day · keep the essentials in view.'}</p>
            <div className="hero-meta"><span><CheckCircle2 size={16}/> {done} of {applicable.length} goals done</span><span className="meta-divider"/><span>{dayType === 'normal' ? 'Normal day' : dayType === 'rest' ? 'Rest day' : 'Exam day'}</span></div>
          </div>
          <div className="score-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#2dd4bf"/><stop offset="1" stopColor="#79e8a4"/></linearGradient></defs><circle cx="60" cy="60" r="50" className="ring-track"/><circle cx="60" cy="60" r="50" className="ring-value" strokeDasharray={`${score * 3.14159} 314.159`} transform="rotate(-90 60 60)"/></svg><div><strong>{applicable.length ? score : '—'}</strong><small>DAY SCORE</small></div></div>
        </section>
        <div className="dashboard-grid">
          <section className="panel checklist"><div className="panel-heading"><div className="heading-icon teal"><ClipboardList size={20}/></div><div><h3>Daily checklist</h3><p>Your goals and quick check-offs</p></div><button className="icon-button outlined" title="Add goal" onClick={() => openGoal()}><Plus size={18}/></button></div>
            <div className="check-list">{goals.length ? goals.map((r, i) => {
              const g = goalOf(r), checked = checkFor(r), excluded = dayType !== 'normal' && g.frequency === 'daily' && r.data.includeSpecial !== true
              const Icon = g.title.toLowerCase().includes('academic') ? BookOpen : g.title.toLowerCase().includes('project') ? Code2 : Target
              return <button key={r.id} className={'check-row ' + (checked ? 'checked' : '')} onClick={() => void toggle(r)}>
                <span className={'row-icon ' + (i % 2 ? 'violet' : 'blue')}><Icon size={20}/></span><span className="row-copy"><strong>{g.title}</strong><small>{excluded ? 'Optional on this day' : g.frequency === 'daily' ? 'Daily goal' : g.frequency === 'weekly' ? 'Weekly goal' : 'Long-term goal'}</small></span><span className="check-box">{checked && <Check size={17}/>}</span>
              </button>
            }) : <div className="empty">No active goals yet. Add one to start.</div>}</div>
            <button className="panel-link" onClick={() => navigate('goals')}>Manage goals <ChevronRight size={15}/></button>
          </section>
          <section className="panel water-panel"><div className="panel-heading"><div className="heading-icon aqua"><Droplets size={20}/></div><div><h3>Water</h3><p>Daily log</p></div></div>
            <div className="water-number">{water.toFixed(2).replace(/0$/, '').replace(/\.0$/, '')}<span> / {target} L</span></div>
            <div className="water-track"><div style={{ width: Math.min(100, water / target * 100) + '%' }}/></div>
            <div className="water-actions"><button className="secondary" aria-label="Remove 250 ml" onClick={() => void setWater(-.25)}>−</button><button className="primary" onClick={() => void setWater(.25)}><Plus size={16}/> 250 ml</button></div>
          </section>
          <section className="panel sleep-panel"><div className="panel-heading"><div className="heading-icon violet"><Moon size={20}/></div><div><h3>Sleep</h3><p>Routine & daily log</p></div></div>
            <div className="sleep-line"><span>Last night</span><strong>{metric?.data.sleepHours !== undefined ? String(metric.data.sleepHours) + ' h' : 'Not logged'}</strong></div>
            <p className="routine-note">Routine · {prefs.sleepTime} – {prefs.wakeTime}</p>
            <button className="secondary full" onClick={() => setModal('sleep')}>Log sleep <ChevronRight size={15}/></button>
          </section>
          <section className="panel review-panel"><div className="panel-heading"><div className="heading-icon amber"><Trophy size={20}/></div><div><h3>Day review</h3><p>Reflect and set up tomorrow</p></div></div>
            <div className="review-summary"><span>{done} done</span><span>{applicable.length - done} remaining</span></div>
            <div className="review-metrics"><span>Food est. <strong>{Math.round(summary.kcal)} / {prefs.kcalTarget} kcal</strong></span><span>Protein est. <strong>{Math.round(summary.protein)} / {prefs.proteinTarget} g</strong></span><span>Spent <strong>₹{(summary.spend / 100).toLocaleString('en-IN')}</strong></span></div>
            <button className="secondary full" onClick={() => setModal('review')}>{review ? 'Edit reflection' : 'Add reflection'} <ChevronRight size={15}/></button>
          </section>
        </div>
        <section className="panel module-panel quick-panel"><div className="module-heading"><h3>Quick log</h3><span className="muted">{plan ? strPlan(plan) : 'Gym ' + prefs.gymStart + '–' + prefs.gymEnd}</span></div>
          <div className="quick-actions">{([['Food','Food',Utensils],['Workout','Workout',Dumbbell],['Body','Body',HeartPulse],['Money','Money',CircleDollarSign]] as const).map(([p,label,Icon]) =>
            <button className="secondary" key={p} onClick={() => quickLog(p)}><Plus size={15}/><Icon size={16}/>{label}</button>)}</div>
        </section>
        {habits.length > 0 && <section className="panel module-panel"><div className="module-heading"><h3>Habits</h3><button className="text-button" onClick={() => navigate('Habits')}>Manage <ChevronRight size={15}/></button></div>
          {habits.map(r => {
            const done = habitLogs.some(l => l.data.habitId === r.id && l.data.date === date && l.data.done === true)
            return <button key={r.id} className={'check-row ' + (done ? 'checked' : '')} onClick={() => void toggleHabit(r)}><span className="row-copy"><strong>{String(r.data.name)}</strong></span><span className="check-box">{done && <Check size={17}/>}</span></button>
          })}
        </section>}
        <div className="day-type"><span><CalendarDays size={16}/> Day type</span><select value={dayType} onChange={e => { const type = e.target.value; setStatus(navigator.onLine ? 'Saving' : 'Offline'); void stableId('day:' + date).then(id => write('day', { date, type }, day?.id ?? id)) }}><option value="normal">Normal day</option><option value="rest">Rest day</option><option value="exam">Exam day</option></select></div>
      </>}
      {page === 'goals' && <><div className="page-heading"><div><div className="eyebrow"><span className="eyeline"/> WORKSPACE</div><h1>Goals</h1><p>Set your own priorities and score weights.</p></div><button className="primary" onClick={() => openGoal()}><Plus size={17}/> Add goal</button></div>
        <section className="panel goal-list">{rows.filter(r => r.kind === 'goal' && !r.deleted).map(r => <button className="goal-row" key={r.id} onClick={() => openGoal(r)}><span className="row-icon blue"><Target size={19}/></span><span className="row-copy"><strong>{goalOf(r).title}</strong><small>{goalOf(r).frequency} · weight {goalOf(r).weight} · {goalOf(r).active ? 'Active' : 'Archived'}</small></span><ChevronRight size={17}/></button>)}{!rows.some(r => r.kind === 'goal' && !r.deleted) && <div className="empty">Add your first goal.</div>}</section></>}
      {page === 'settings' && <><div className="page-heading"><div><div className="eyebrow"><span className="eyeline"/> WORKSPACE</div><h1>Settings</h1><p>Personal preferences and account tools.</p></div></div>
        <section className="panel settings-panel"><div className="panel-heading"><div className="heading-icon teal"><Settings size={20}/></div><div><h3>Daily preferences</h3><p>Editable personal defaults</p></div></div>
          <Preferences prefs={prefs} onSave={v => void write('profile', { ...profile?.data, ...v }, profile?.id)}/>
        </section>
        <section className="panel settings-panel"><div className="panel-heading"><div className="heading-icon aqua"><ShieldCheck size={20}/></div><div><h3>Account & data</h3><p>{account.email}</p></div></div>
          <div className="settings-actions"><button className="secondary" onClick={() => exportRows(rows)}><ArrowDownToLine size={16}/> Export JSON</button><button className="secondary" onClick={() => exportCsv(rows)}><ArrowDownToLine size={16}/> Export CSV</button><button className="secondary" onClick={() => importInput.current?.click()}>Restore JSON</button>{!demoId && <button className="secondary" onClick={() => setModal('reauth')}>Reconnect account</button>}<button className="secondary" onClick={() => void logout()}><LogOut size={16}/> {demoId ? 'Exit demo' : 'Sign out'}</button></div>
          <input ref={importInput} hidden type="file" accept=".json,application/json" onChange={e => { const file = e.target.files?.[0]; if (file) void importBackup(file); e.target.value = '' }}/>
          <p className="muted">Exports include all your synced and pending records on this device.</p>
        </section></>}
      {page === 'Assistant' && (demoId ? <section className="panel module-panel"><h1>Local Assistant</h1><p className="muted">AI processing is available in a signed-in workspace with the laptop processor enabled. Explore Food and Workout with the example records in this demo.</p></section> : <AssistantPage rows={rows} write={write} assistant={assistant}/>)}
        {!['today','goals','settings','Assistant'].includes(page) && <TrackingModule key={page} page={page} rows={rows} write={write} quick={quick} openDate={d => { setDate(d); navigate('today') }}/>}
      </div>
    </main>
    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null) }}><div className="modal" role="dialog" aria-modal="true">
      <button className="modal-close icon-button" onClick={() => setModal(null)} aria-label="Close"><X size={20}/></button>
      {modal === 'goal' && <GoalForm record={editing} onSave={async (data, deleted) => { await write('goal', data, editing?.id, deleted); setModal(null) }}/>}
      {modal === 'sleep' && <SleepForm hours={metric?.data.sleepHours} onSave={async hours => { setStatus(navigator.onLine ? 'Saving' : 'Offline'); await write('metric', { ...metric?.data, date, sleepHours: hours }, metric?.id ?? await stableId('metric:' + date)); setModal(null) }}/>}
      {modal === 'review' && <ReviewForm initial={review?.data} goals={applicable.map(r => ({ title: goalOf(r).title, done: checkFor(r) }))} onSave={async (wentWell, improve) => { setStatus(navigator.onLine ? 'Saving' : 'Offline'); await write('review', { date, wentWell, improve, score }, review?.id ?? await stableId('review:' + date)); setModal(null) }}/>}
      {modal === 'reauth' && <Reconnect email={account.email ?? ''} onDone={() => { setModal(null); setError(''); void sync() }}/>}
      {modal === 'conflicts' && <><h2>Sync conflicts</h2><p className="muted">Choose which version to keep for each record.</p>{conflicts.map(r => <div className="conflict-item" key={r.id}><strong>{r.kind}</strong><pre>{JSON.stringify({ device: r.data, cloud: r.conflict?.data ?? null }, null, 2)}</pre><div className="settings-actions">{(['local', 'cloud'] as const).map(choice => <button className="secondary" key={choice} onClick={async () => { await resolveConflict(user!, r.id, choice); await refresh(); void sync() }}>Keep {choice === 'local' ? 'device' : 'cloud'}</button>)}</div></div>)}</>}
    </div></div>}
    {pending > 0 && <div className="pending-indicator" aria-live="polite">{pending} pending</div>}
  </div>
}
function strPlan(plan: LocalRecord) { return 'Plan · ' + String(plan.data.name ?? plan.data.type ?? '') }
function Reconnect({ email, onDone }: { email: string; onDone: () => void }) {
  const [password, setPassword] = useState(''), [message, setMessage] = useState('')
  return <><h2>Reconnect account</h2><p className="muted">Sign in again to sync pending changes.</p>
    <form onSubmit={async e => {
      e.preventDefault()
      const result = await supabase?.auth.signInWithPassword({ email, password })
      if (!result || result.error) setMessage(result?.error?.message ?? 'Unable to reconnect.')
      else onDone()
    }}><label>Email<input value={email} readOnly/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label>
      {message && <p className="error-banner">{message}</p>}<button className="primary">Reconnect</button></form></>
}

function Login({ configured, onDemo }: { configured: boolean; onDemo: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setMessage(error.message)
    setBusy(false)
  }
  return <div className="login-page"><div className="login-card"><Brand/><div className="eyebrow"><span className="eyeline"/> PRIVATE WORKSPACE</div><h1>Welcome back</h1><p>Sign in to your personal tracker.</p>
    {!configured && <div className="error-banner">Connect Supabase using the environment variables in the setup guide to enable login.</div>}
    <form onSubmit={submit}><label>Email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)}/></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)}/></label>
      {message && <div className="error-banner">{message}</div>}
      <button className="primary full" disabled={!configured || busy}>{busy ? 'Signing in…' : 'Sign in'} <ChevronRight size={17}/></button>
    </form>
    <div className="demo-entry"><button className="secondary full" disabled={busy} onClick={async () => {
      setBusy(true); setMessage('')
      try { await onDemo() } catch { setMessage('Could not open demo storage. Check browser storage settings and try again.') }
      finally { setBusy(false) }
    }}>Try Demo</button><p className="muted">Explore 14 days of fictional data without an account. Changes stay in this browser.</p></div>
    <p className="login-foot"><ShieldCheck size={16}/> Private account access</p>
  </div></div>
}
function GoalForm({ record, onSave }: { record: LocalRecord | null; onSave: (data: Record<string, unknown>, deleted?: boolean) => Promise<void> }) {
  const initial = record ? goalOf(record) : null
  const [title, setTitle] = useState(initial?.title ?? '')
  const [frequency, setFrequency] = useState<Goal['frequency']>(initial?.frequency ?? 'daily')
  const [weight, setWeight] = useState(initial?.weight ?? 50)
  const [active, setActive] = useState(initial?.active ?? true)
  const [special, setSpecial] = useState(record?.data.includeSpecial === true)
  const [due, setDue] = useState(initial?.date ?? '')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    void onSave({ title: title.trim(), frequency, weight, active, includeSpecial: special, date: due })
  }
  return <><h2>{record ? 'Edit goal' : 'Add a goal'}</h2><p className="muted">Choose a goal and how much it contributes to your score.</p>
    <form onSubmit={submit}><label>Goal name<input required maxLength={100} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Read notes"/></label>
      <label>Frequency<select value={frequency} onChange={e => setFrequency(e.target.value as Goal['frequency'])}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="long-term">Long-term</option></select></label>
      {frequency === 'long-term' && <label>Target date<input type="date" value={due} onChange={e => setDue(e.target.value)}/></label>}
      <label>Score weight<input type="number" min="1" max="100" required value={weight} onChange={e => setWeight(Number(e.target.value))}/></label>
      <label className="inline-label"><input type="checkbox" checked={special} onChange={e => setSpecial(e.target.checked)}/> Include on rest and exam days</label>
      {record && <label className="inline-label"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)}/> Active goal</label>}
      <div className="form-actions"><button className="primary">Save goal</button>{record && <button type="button" className="danger" onClick={() => { if (confirm('Delete this goal? Its past check-ins will remain in exports.')) void onSave(record.data, true) }}><Trash2 size={16}/> Delete</button>}</div>
    </form></>
}
function SleepForm({ hours, onSave }: { hours: unknown; onSave: (hours: number) => Promise<void> }) {
  const [value, setValue] = useState(hours === undefined ? '' : String(hours))
  return <><h2>Log sleep</h2><p className="muted">Enter the hours you slept last night.</p><form onSubmit={e => { e.preventDefault(); void onSave(Number(value)) }}>
    <label>Hours slept<input required type="number" min="0" max="24" step="0.25" value={value} onChange={e => setValue(e.target.value)}/></label><button className="primary full">Save sleep</button>
  </form></>
}
function ReviewForm({ initial, goals, onSave }: { initial?: Record<string, unknown>; goals: { title: string; done: boolean }[]; onSave: (well: string, improve: string) => Promise<void> }) {
  const [well, setWell] = useState(String(initial?.wentWell ?? ''))
  const [improve, setImprove] = useState(String(initial?.improve ?? ''))
  return <><h2>Day reflection</h2><div className="review-metrics">{goals.map((g,i) => <span key={i}><strong>{g.title}</strong>{g.done ? 'Done' : 'Missed'}</span>)}</div><form onSubmit={e => { e.preventDefault(); void onSave(well, improve) }}>
    <label>What went well?<textarea maxLength={1000} value={well} onChange={e => setWell(e.target.value)}/></label>
    <label>What to fix tomorrow?<textarea maxLength={1000} value={improve} onChange={e => setImprove(e.target.value)}/></label>
    <button className="primary full">Save reflection</button></form></>
}
function Preferences({ prefs, onSave }: { prefs: typeof defaults; onSave: (v: typeof defaults) => void }) {
  const [value, setValue] = useState(prefs)
  return <form onSubmit={e => { e.preventDefault(); onSave(value) }}>
    <label>Water target (L)<input type="number" min="0.25" max="20" step="0.25" required value={value.waterTarget} onChange={e => setValue({ ...value, waterTarget: Number(e.target.value) })}/></label>
    <div className="two-fields"><label>Calories target (kcal)<input type="number" min="1" required value={value.kcalTarget} onChange={e => setValue({ ...value, kcalTarget: Number(e.target.value) })}/></label>
      <label>Protein target (g)<input type="number" min="1" required value={value.proteinTarget} onChange={e => setValue({ ...value, proteinTarget: Number(e.target.value) })}/></label></div>
    <div className="two-fields"><label>Sleep time<input type="time" required value={value.sleepTime} onChange={e => setValue({ ...value, sleepTime: e.target.value })}/></label>
      <label>Wake time<input type="time" required value={value.wakeTime} onChange={e => setValue({ ...value, wakeTime: e.target.value })}/></label></div>
    <label>Nap preference<input value={value.nap} onChange={e => setValue({ ...value, nap: e.target.value })}/></label>
    <label>Personal body goal note<input value={value.bodyGoal} onChange={e => setValue({ ...value, bodyGoal: e.target.value })}/></label>
    <div className="two-fields"><label>Gym start<input type="time" required value={value.gymStart} onChange={e => setValue({ ...value, gymStart: e.target.value })}/></label>
      <label>Gym end<input type="time" required value={value.gymEnd} onChange={e => setValue({ ...value, gymEnd: e.target.value })}/></label></div>
    <button className="primary">Save preferences</button>
  </form>
}
function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function exportRows(rows: LocalRecord[]) {
  const records = rows.map(({ id, kind, data, deleted, revision, updated_at }) => ({ id, kind, data, deleted, revision, updated_at }))
  download('life-grid-' + localDate() + '.json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), records }, null, 2), 'application/json')
}
function exportCsv(rows: LocalRecord[]) {
  const quote = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const csv = [['id', 'kind', 'data_json', 'deleted', 'revision', 'updated_at'].join(','),
    ...rows.map(r => [r.id, r.kind, JSON.stringify(r.data), r.deleted, r.revision, r.updated_at].map(quote).join(','))].join('\r\n')
  download('life-grid-' + localDate() + '.csv', csv, 'text/csv;charset=utf-8')
}
createRoot(document.getElementById('root')!).render(<App/>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(console.error) })
}
