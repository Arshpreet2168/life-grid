import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Bot, Laptop, Plus, Trash2 } from 'lucide-react'
import { localDate, stableId, type LocalRecord } from './types'
import type { Writer } from './modules'

const BRIDGE = 'http://127.0.0.1:11435'
const OPT_IN = 'gym-bro-local-assistant'
type AssistantStatus = 'Off' | 'Connecting' | 'Ready' | 'Working' | 'Unavailable'
type Assistant = { enabled: boolean; status: AssistantStatus; toggle: () => void }
type FoodResult = { name: string; grams: number; fdcId: number; kcal: number; protein: number }
type DayResult = { weekday: number; type: string; exercises: string }
type Result = { items?: FoodResult[]; unmatched?: string[]; source?: string; days?: DayResult[]; adjusted?: boolean }

export function useLocalAssistant(rows: LocalRecord[], write: Writer, signedIn: boolean): Assistant {
  const [enabled, setEnabled] = useState(() => localStorage.getItem(OPT_IN) === 'yes')
  const [status, setStatus] = useState<AssistantStatus>('Off')
  const pendingKey = rows.filter(r => r.kind === 'assistant_job' && !r.deleted && !r.dirty && r.data.status === 'pending')
    .map(r => r.id + ':' + r.revision).sort().join('|')
  const latest = useRef({ rows, write, signedIn, enabled })
  latest.current = { rows, write, signedIn, enabled }
  useEffect(() => {
    if (!enabled || !signedIn) { setStatus('Off'); return }
    let stopped = false, running = false
    const tick = async () => {
      if (running || stopped || !navigator.onLine) return
      running = true
      try {
        const run = async () => {
          const health = await fetch(BRIDGE + '/health', { signal:AbortSignal.timeout(5000), cache:'no-store' })
          if (!health.ok || !(await health.json()).ready) throw new Error('Local model unavailable')
          if (stopped) return
          setStatus('Ready')
          const job = latest.current.rows.find(r => r.kind === 'assistant_job' && !r.deleted && !r.dirty
            && r.conflict === undefined && r.data.status === 'pending')
          if (!job || !latest.current.enabled || !latest.current.signedIn) return
          const mode = job.data.mode, text = job.data.text
          if ((mode !== 'food' && mode !== 'workout') || typeof text !== 'string') return
          setStatus('Working')
          const response = await fetch(BRIDGE + '/assist', { method:'POST', headers:{ 'Content-Type':'application/json' },
            body:JSON.stringify({ mode, text }), signal:AbortSignal.timeout(190000) })
          const result = await response.json()
          const current = latest.current.rows.find(r => r.id === job.id && !r.deleted && r.data.status === 'pending')
          if (stopped || !current || !latest.current.enabled || !latest.current.signedIn) return
          if (response.status === 429) return
          await latest.current.write('assistant_job', { ...current.data,
            status:response.ok ? 'done' : 'failed', result:response.ok ? result : undefined,
            error:response.ok ? undefined : String(result.error || 'Local model failed.').slice(0,160) }, job.id)
          setStatus('Ready')
        }
        if (navigator.locks) await navigator.locks.request('gym-bro-local-worker', { ifAvailable:true }, async lock => { if (lock) await run() })
        else await run()
      } catch { if (!stopped) setStatus('Unavailable') }
      finally { running = false }
    }
    setStatus('Connecting')
    void tick()
    const timer = window.setInterval(() => void tick(), 15000)
    return () => { stopped = true; clearInterval(timer) }
  }, [enabled, signedIn, pendingKey])
  const toggle = () => {
    const next = !enabled
    if (next) localStorage.setItem(OPT_IN, 'yes')
    else localStorage.removeItem(OPT_IN)
    setEnabled(next)
  }
  return { enabled, status, toggle }
}

function JobCard({ job, rows, write }: { job: LocalRecord; rows: LocalRecord[]; write: Writer }) {
  const data = job.data
  const result = data.result as Result | undefined
  const [items, setItems] = useState(() => (result?.items ?? []).map(i => ({ ...i })))
  const [message, setMessage] = useState('')
  const mode = String(data.mode), status = String(data.status)
  const remove = async () => {
    if (confirm('Remove this assistant request?')) await write('assistant_job', data, job.id, true)
  }
  const saveFood = async () => {
    if (!items.length || items.some(i => !Number.isFinite(i.kcal) || !Number.isFinite(i.protein) || i.kcal < 0 || i.protein < 0)) {
      setMessage('Check the estimates before saving.'); return
    }
    await write('food', { name:String(data.text).slice(0,80), date:localDate(), items, estimated:true })
    setMessage('Food log saved for today. You can edit it in Food.')
  }
  const applyWeek = async () => {
    if (!Array.isArray(result?.days) || result.days.length !== 7) return
    const plans = rows.filter(r => r.kind === 'workout_plan' && !r.deleted)
    if (plans.length && !confirm('Replace existing weekly plans with this suggestion?')) return
    for (const day of result.days) {
      if (!Number.isInteger(day.weekday) || day.weekday < 1 || day.weekday > 7 || !['strength','cardio','rest'].includes(day.type)) return
    }
    for (const day of result.days) {
      const existing = plans.find(p => p.data.weekday === day.weekday)
      await write('workout_plan', { ...day, name:'Suggested ' + day.type }, existing?.id ?? await stableId('plan:' + day.weekday))
    }
    setMessage('Week saved. Edit any day in Workout.')
  }
  return <section className="panel module-panel">
    <div className="module-heading"><h3>{mode === 'food' ? 'Food request' : 'Workout request'}</h3>
      <button className="icon-button" aria-label="Remove request" onClick={() => void remove()}><Trash2 size={17}/></button></div>
    <p>{String(data.text ?? '')}</p><p className="muted">Status · {status === 'pending' ? 'Waiting for laptop' : status}</p>
    {status === 'failed' && <><p className="muted">{String(data.error ?? 'Local model failed.')}</p>
      <button className="secondary" onClick={() => void write('assistant_job', { mode, text:data.text, status:'pending' }, job.id)}>Retry</button></>}
    {status === 'done' && mode === 'food' && result && <>
      <p className="muted">Approximate values from USDA references. Check portions and edit before saving.</p>
      {items.map((item,i) => <div className="food-item" key={i}><strong>{item.name} · {item.grams} g estimated</strong>
        <div className="two-fields">{(['kcal','protein'] as const).map(key => <label key={key}>{key === 'kcal' ? 'kcal estimate' : 'Protein (g) estimate'}
          <input type="number" min="0" step="any" value={item[key]} onChange={e => setItems(items.map((x,j) => i === j ? { ...x, [key]:Number(e.target.value) } : x))}/></label>)}</div>
      </div>)}
      {!!result.unmatched?.length && <p className="muted">Needs manual entry · {result.unmatched.join(', ')}</p>}
      {items.length > 0 && <button className="primary" onClick={() => void saveFood()}>Save matched items to today</button>}
    </>}
    {status === 'done' && mode === 'workout' && Array.isArray(result?.days) && <>
      {result.adjusted && <p className="muted">Some movements were adjusted to match the reference list. Review the week before applying.</p>}
      {result.days.map(d => <p className="muted" key={d.weekday}>Day {d.weekday} · {d.type} · {d.exercises.replaceAll('\n', ', ')}</p>)}
      <button className="primary" onClick={() => void applyWeek()}>Apply editable week</button></>}
    {message && <p className="muted" role="status">{message}</p>}
  </section>
}

export function AssistantPage({ rows, write, assistant }: { rows: LocalRecord[]; write: Writer; assistant: Assistant }) {
  const [mode, setMode] = useState<'food'|'workout'>('food')
  const [text, setText] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    await write('assistant_job', { mode, text:text.trim(), status:'pending', createdAt:new Date().toISOString() })
    setText('')
  }
  const jobs = rows.filter(r => r.kind === 'assistant_job' && !r.deleted)
    .sort((a,b) => String(b.data.createdAt ?? '').localeCompare(String(a.data.createdAt ?? '')))
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyeline"/> PERSONAL BETA</div>
      <h1>Local Assistant</h1><p>Request a food estimate or an editable workout week.</p></div></div>
    <section className="panel module-panel"><div className="module-heading"><h3><Laptop size={18}/> Laptop processor</h3><strong>{assistant.status}</strong></div>
      <p className="muted">Enable on the laptop running the Life Grid bridge and Ollama. Keep this signed-in tab open to process requests from your phone. Requests and results sync through your private account.</p>
      <button className="secondary" onClick={assistant.toggle}>{assistant.enabled ? 'Disable on this device' : 'Enable on this device'}</button>
    </section>
    <section className="panel module-panel"><div className="module-heading"><h3><Bot size={18}/> New request</h3></div>
      <form className="editor-form" onSubmit={submit}>
        <label>Request type<select value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="food">Food estimate</option><option value="workout">Workout week</option></select></label>
        <label>{mode === 'food' ? 'Food and portions' : 'Movement preferences'}
          <textarea required maxLength={500} value={text} onChange={e => setText(e.target.value)}
            placeholder={mode === 'food' ? '2 plain roti, 1 cup cooked dal' : 'Prefer walking and simple movements'}/></label>
        <p className="muted">Only include information you want saved to your private account and processed on your laptop.</p>
        <button className="primary" disabled={!text.trim()}><Plus size={16}/> Queue request</button>
      </form>
    </section>
    {jobs.map(job => <JobCard key={job.id + ':' + String(job.data.status)} job={job} rows={rows} write={write}/>)}
  </>
}
