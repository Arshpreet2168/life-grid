import React, { useState, type FormEvent, type ReactNode } from 'react'
import { Activity, Check, ChevronRight, Pencil, Plus, Trash2, Utensils } from 'lucide-react'
import { localDate, scoreGoals, stableId, weekStart, type Goal, type Kind, type LocalRecord } from './types'

export type Writer = (kind: Kind, data: Record<string, unknown>, id?: string, deleted?: boolean) => Promise<void>
type Props = { rows: LocalRecord[]; write: Writer }
type Field = { key: string; label: string; type?: 'text'|'number'|'date'|'textarea'|'select'|'time'|'month'; options?: string[]; labels?: Record<string,string>; optional?: boolean }
const dateField: Field = { key: 'date', label: 'Date', type: 'date' }
const number = (key: string, label: string, optional = false): Field => ({ key, label, type: 'number', optional })
const text = (key: string, label: string): Field => ({ key, label })
const select = (key: string, label: string, options: string[]): Field => ({ key, label, type: 'select', options })
const area = (key: string, label: string): Field => ({ key, label, type: 'textarea', optional: true })
const live = (rows: LocalRecord[], kind: Kind) => rows.filter(r => r.kind === kind && !r.deleted)
const str = (v: unknown) => String(v ?? '')
const fieldValue = (f: Field, v: unknown) => v ?? (f.type === 'date' ? localDate() : f.type === 'select' ? f.options?.[0] : '')
function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close() }}><div className="modal" role="dialog" aria-modal="true" aria-label={title}>
    <button className="modal-close icon-button" onClick={close} aria-label="Close">×</button><h2>{title}</h2>{children}
  </div></div>
}
function Editor({ title, fields, record, initial, kind, write, close }: {
  title: string; fields: Field[]; record?: LocalRecord; initial?: Record<string, unknown>; kind: Kind; write: Writer; close: () => void
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const data = { ...initial, ...record?.data }
    for (const f of fields) data[f.key] = fieldValue(f, data[f.key])
    return data
  })
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const data = { ...values }
    for (const f of fields) if (f.type === 'number') data[f.key] = data[f.key] === '' && f.optional ? undefined : Number(data[f.key])
    await write(kind, data, record?.id); close()
  }
  return <Dialog title={(record ? 'Edit ' : 'Add ') + title} close={close}><form onSubmit={submit} className="editor-form">
    {fields.map(f => <label key={f.key}>{f.label}{f.type === 'textarea'
      ? <textarea required={!f.optional} value={str(values[f.key])} onChange={e => setValues({ ...values, [f.key]: e.target.value })}/>
      : f.type === 'select' ? <select value={str(values[f.key])} onChange={e => setValues({ ...values, [f.key]: e.target.value })}>{f.options?.map(o => <option key={o} value={o}>{f.labels?.[o] ?? o}</option>)}</select>
      : <input type={f.type ?? 'text'} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? 'any' : undefined} required={!f.optional} maxLength={200} value={str(values[f.key])} onChange={e => setValues({ ...values, [f.key]: e.target.value })}/>}</label>)}
    <div className="form-actions"><button className="primary">Save</button>{record && <button type="button" className="danger" onClick={async () => {
      if (confirm('Delete this record?')) { await write(kind, record.data, record.id, true); close() }
    }}><Trash2 size={16}/> Delete</button>}</div>
  </form></Dialog>
}
function Header({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="page-heading"><div><div className="eyebrow"><span className="eyeline"/> WORKSPACE</div><h1>{title}</h1><p>{subtitle}</p></div></div>
}
function Records({ rows, write, kind, title, fields, label, initial, render, initialAdd }: Props & {
  kind: Kind; title: string; fields: Field[]; label: (r: LocalRecord) => [string, string];
  initial?: Record<string, unknown>; render?: (r: LocalRecord) => ReactNode; initialAdd?: boolean
}) {
  const [edit, setEdit] = useState<LocalRecord | 'new' | null>(initialAdd ? 'new' : null)
  const list = live(rows, kind).sort((a,b) => str(b.data.date ?? b.updated_at).localeCompare(str(a.data.date ?? a.updated_at)))
  return <section className="panel module-panel"><div className="module-heading"><h3>{title}</h3><button className="secondary" onClick={() => setEdit('new')}><Plus size={16}/> Add</button></div>
    {list.length ? <div className="record-list">{list.map(r => {
      const [name, detail] = label(r)
      return <div className="record-row" key={r.id}><button className="record-main" onClick={() => setEdit(r)}><strong>{name}</strong><small>{detail}</small></button>{render?.(r)}<button className="icon-button" aria-label={'Edit ' + name} onClick={() => setEdit(r)}><Pencil size={16}/></button></div>
    })}</div> : <p className="empty">No records yet.</p>}
    {edit && <Editor title={title.toLowerCase()} fields={fields} kind={kind} record={edit === 'new' ? undefined : edit} initial={initial} write={write} close={() => setEdit(null)}/>}
  </section>
}
function Graph({ points, unit }: { points: { date: string; value: number }[]; unit: string }) {
  if (!points.length) return <p className="empty">Log a value to see your trend.</p>
  const values = points.map(p => p.value), min = Math.min(...values), max = Math.max(...values), span = max-min || 1
  const xy = points.map((p,i) => [24 + i * 252 / Math.max(1, points.length-1), 100 - (p.value-min)*70/span])
  return <div className="graph"><svg viewBox="0 0 300 125" role="img" aria-label={'Trend in ' + unit}>
    {[30,65,100].map(y => <line key={y} x1="20" x2="280" y1={y} y2={y} stroke="#304357" strokeDasharray="3 4"/>)}
    <polyline points={xy.map(p => p.join(',')).join(' ')} fill="none" stroke="#51dbc0" strokeWidth="3" strokeLinejoin="round"/>
    {xy.map(([x,y],i) => <circle key={i} cx={x} cy={y} r="4" fill="#79e7d0"><title>{points[i].date}: {points[i].value} {unit}</title></circle>)}
  </svg><div className="graph-label"><span>{points[0].date}</span><strong>{values.at(-1)} {unit}</strong><span>{points.at(-1)?.date}</span></div></div>
}
const weekdays = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
const starterWeek = [
  { type: 'strength', exercises: 'Chair squat\nWall push-up\nBird dog' },
  { type: 'strength', exercises: 'Glute bridge\nLight band row\nDead bug' },
  { type: 'cardio', exercises: 'Comfortable walk or easy cycling' },
  { type: 'strength', exercises: 'Chair squat\nIncline push-up\nBird dog' },
  { type: 'strength', exercises: 'Glute bridge\nLight band row\nDead bug' },
  { type: 'cardio', exercises: 'Comfortable walk or easy cycling' },
  { type: 'rest', exercises: 'Rest and recovery' }
]
function Workout({ rows, write, quick }: Props & { quick?: boolean }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const [editDay, setEditDay] = useState<number | null>(null)
  const plans = live(rows, 'workout_plan'), logs = live(rows, 'workout')
  const addStarterWeek = async () => {
    setBusy(true); setMessage('')
    try {
      let added = 0
      for (const [i, day] of starterWeek.entries()) {
        if (plans.some(p => p.data.weekday === i + 1)) continue
        await write('workout_plan', { weekday: i + 1, name: weekdays[i] + ' ' + day.type, ...day }, await stableId('plan:' + (i + 1)))
        added++
      }
      setMessage(added ? 'Starter days added. Edit any day to suit you, and take extra rest when needed.' : 'Every day already has a plan. Select a day to edit it.')
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not add starter days.') } finally { setBusy(false) }
  }
  const [exercise, setExercise] = useState('')
  const [measure, setMeasure] = useState<'weight'|'distance'|'minutes'>('weight')
  const choices = [...new Set(logs.map(r => str(r.data.exercise)).filter(Boolean))]
  const selected = exercise || choices[0] || ''
  const points = logs.filter(r => r.data.exercise === selected && r.data[measure] !== undefined && r.data.type !== 'skip day')
    .sort((a,b) => str(a.data.date).localeCompare(str(b.data.date))).map(r => ({ date: str(r.data.date), value: Number(r.data[measure]) }))
  return <><Header title="Workout" subtitle="Your editable week and training history."/>
    <section className="panel module-panel"><div className="module-heading"><h3>Weekly plan</h3><button className="secondary" disabled={busy} onClick={() => void addStarterWeek()}><Plus size={16}/> {busy ? 'Adding…' : 'Add starter week'}</button></div>
      {message && <p className="muted">{message}</p>}
      <div className="record-list">{weekdays.map((day,i) => {
        const plan = plans.find(r => r.data.weekday === i+1)
        return <button className="record-row plan-row" key={day} onClick={() => setEditDay(i+1)}><span className="record-main"><strong>{day}</strong><small>{plan ? str(plan.data.type) + ' · ' + str(plan.data.name) : 'Set plan'}</small></span><ChevronRight size={17}/></button>
      })}</div>
      {editDay && <Editor title={weekdays[editDay-1] + ' plan'} kind="workout_plan" write={async (k,d,_id,del) => {
        await write(k, { ...d, weekday: editDay }, await stableId('plan:' + editDay), del)
      }} fields={[text('name','Plan name'), select('type','Day type',['strength','cardio','rest']), area('exercises','Exercises, one per line')]}
      record={plans.find(r => r.data.weekday === editDay)} close={() => setEditDay(null)}/>}
    </section>
    <Records rows={rows} write={write} initialAdd={quick} kind="workout" title="Workout history" fields={[dateField, text('exercise','Exercise or run'), select('type','Activity',['strength','run','jump rope','skip day']), number('sets','Sets',true), number('reps','Reps',true), number('weight','Weight (kg)',true), number('distance','Distance (km)',true), number('minutes','Time (minutes)',true)]}
      label={r => [str(r.data.exercise), [r.data.date, r.data.type, r.data.weight !== undefined ? r.data.weight + ' kg' : '', r.data.distance !== undefined ? r.data.distance + ' km' : ''].filter(Boolean).join(' · ')]}/>
    <section className="panel module-panel"><div className="module-heading"><h3>Exercise progression</h3><Activity size={18}/></div>
      {choices.length > 0 && <select value={selected} onChange={e => setExercise(e.target.value)}>{choices.map(c => <option key={c}>{c}</option>)}</select>}
      <select className="compact" aria-label="Progression metric" value={measure} onChange={e => setMeasure(e.target.value as typeof measure)}><option value="weight">Weight</option><option value="distance">Distance</option><option value="minutes">Time</option></select>
      <Graph points={points} unit={measure === 'weight' ? 'kg' : measure === 'distance' ? 'km' : 'min'}/>
      {points.length > 0 && measure !== 'minutes' && <p className="muted">Personal record · {Math.max(...points.map(p => p.value))} {measure === 'weight' ? 'kg' : 'km'}</p>}
    </section>
  </>
}
type FoodItem = { name: string; kcal: number; protein: number }
type FoodDraft = { name: string; kcal: number | ''; protein: number | '' }
function FoodEditor({ rows, write, record, close }: Props & { record?: LocalRecord; close: () => void }) {
  const [items, setItems] = useState<FoodDraft[]>((record?.data.items as FoodItem[] | undefined) ?? [{ name: '', kcal: '', protein: '' }])
  const [description, setDescription] = useState(''), [message, setMessage] = useState('')
  const [date, setDate] = useState(str(record?.data.date) || localDate()), [name, setName] = useState(str(record?.data.name))
  const [saveMeal, setSaveMeal] = useState(false)
  const splitItems = () => {
    const names = description.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 30)
    if (!names.length) return
    if (items.some(i => i.name || i.kcal !== '' || i.protein !== '') && !confirm('Replace the current item fields?')) return
    setItems(names.map(name => ({ name, kcal: '', protein: '' })))
    if (!name) setName(description.slice(0, 80))
    setMessage('Items split. Enter your own estimates before saving.')
  }
  const update = (i: number, patch: Partial<FoodDraft>) => setItems(items.map((item,j) => i === j ? { ...item, ...patch } : item))
  return <Dialog title={record ? 'Edit food log' : 'Log food'} close={close}>
    <div className="editor-form"><label>Describe food in Hindi or English<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="2 roti, dal, 3 boiled eggs"/></label>
      <button className="secondary" disabled={!description.trim()} onClick={splitItems}><Plus size={16}/> Split into items</button>
      {message && <p className="muted">{message}</p>}
      <form onSubmit={async e => { e.preventDefault(); const savedItems = items.map(i => ({ ...i, kcal: Number(i.kcal), protein: Number(i.protein) })); const data = { date, name, items: savedItems, estimated: true }; await write('food', data, record?.id); if (saveMeal) await write('saved_meal', { name, items: savedItems }); close() }}>
        <label>Meal name<input required value={name} onChange={e => setName(e.target.value)}/></label>
        <label>Date<input type="date" required value={date} onChange={e => setDate(e.target.value)}/></label>
        <p className="muted">Calories and protein are estimates. You can enter them manually.</p>
        {items.map((item,i) => <div className="food-item" key={i}><label>Item<input required value={item.name} onChange={e => update(i,{ name: e.target.value })}/></label>
          <div className="two-fields"><label>kcal estimate<input type="number" min="0" step="any" required value={item.kcal} onChange={e => update(i,{ kcal: e.target.value === '' ? '' : Number(e.target.value) })}/></label>
            <label>Protein (g) estimate<input type="number" min="0" step="any" required value={item.protein} onChange={e => update(i,{ protein: e.target.value === '' ? '' : Number(e.target.value) })}/></label></div>
          {items.length > 1 && <button type="button" className="text-button" onClick={() => setItems(items.filter((_,j) => j !== i))}>Remove item</button>}</div>)}
        <button type="button" className="secondary" onClick={() => setItems([...items,{ name: '', kcal: '', protein: '' }])}><Plus size={16}/> Add item</button>
        <label className="inline-label"><input type="checkbox" checked={saveMeal} onChange={e => setSaveMeal(e.target.checked)}/> Save for one-tap re-log</label>
        <button className="primary">Save log</button>
        {record && <button type="button" className="danger" onClick={async () => { if (confirm('Delete this food log?')) { await write('food', record.data, record.id, true); close() } }}><Trash2 size={16}/> Delete</button>}
      </form>
    </div>
  </Dialog>
}
function Food({ rows, write, quick }: Props & { quick?: boolean }) {
  const [edit, setEdit] = useState<LocalRecord | 'new' | null>(quick ? 'new' : null)
  const logs = live(rows, 'food').sort((a,b) => str(b.data.date).localeCompare(str(a.data.date)))
  const total = (r: LocalRecord) => ((r.data.items as FoodItem[]) ?? []).reduce((a,i) => ({ kcal: a.kcal+Number(i.kcal), protein: a.protein+Number(i.protein) }), { kcal: 0, protein: 0 })
  return <><Header title="Food" subtitle="Meal logs with editable estimates."/>
    <section className="panel module-panel"><div className="module-heading"><h3>Food history</h3><button className="secondary" onClick={() => setEdit('new')}><Plus size={16}/> Log food</button></div>
      {logs.length ? <div className="record-list">{logs.map(r => <button className="record-row plan-row" key={r.id} onClick={() => setEdit(r)}><span className="record-main"><strong>{str(r.data.name)}</strong><small>{str(r.data.date)} · {Math.round(total(r).kcal)} kcal est. · {Math.round(total(r).protein)} g protein est.</small></span><Pencil size={16}/></button>)}</div> : <p className="empty">No meals logged yet.</p>}
    </section>
    <section className="panel module-panel"><div className="module-heading"><h3>Saved meals</h3><Utensils size={18}/></div>
      {live(rows,'saved_meal').map(r => <div className="record-row" key={r.id}><span className="record-main"><strong>{str(r.data.name)}</strong><small>Estimates</small></span>
        <button className="secondary" onClick={async () => { await write('food', { ...r.data, date: localDate(), estimated: true }) }}><Plus size={15}/> Log</button>
        <button className="icon-button" aria-label="Remove saved meal" onClick={() => { if (confirm('Remove saved meal?')) void write('saved_meal', r.data, r.id, true) }}><Trash2 size={16}/></button></div>)}
      {!live(rows,'saved_meal').length && <p className="empty">Save a meal from the food form to re-log it.</p>}
    </section>
    {edit && <FoodEditor rows={rows} write={write} record={edit === 'new' ? undefined : edit} close={() => setEdit(null)}/>}
  </>
}
function Body({ rows, write, quick }: Props & { quick?: boolean }) {
  const [metric, setMetric] = useState<'weight'|'waist'>('weight')
  const profile = live(rows,'profile')[0]
  const points = live(rows,'body').filter(r => r.data[metric] !== undefined).sort((a,b) => str(a.data.date).localeCompare(str(b.data.date))).map(r => ({ date: str(r.data.date), value: Number(r.data[metric]) }))
  return <><Header title="Body" subtitle="Weekly measurements and trends."/>
    {profile?.data.bodyGoal && <section className="panel module-panel"><h3>Personal goal note</h3><p className="muted">{str(profile.data.bodyGoal)}</p></section>}
    <Records rows={rows} write={write} initialAdd={quick} kind="body" title="Measurements" fields={[dateField, number('weight','Weight (kg)',true), number('waist','Waist (cm)',true)]}
      label={r => [str(r.data.date), [r.data.weight !== undefined ? r.data.weight + ' kg' : '', r.data.waist !== undefined ? r.data.waist + ' cm' : ''].filter(Boolean).join(' · ')]}/>
    <section className="panel module-panel"><div className="module-heading"><h3>Measurement trend</h3><select className="compact" value={metric} onChange={e => setMetric(e.target.value as 'weight'|'waist')}><option value="weight">Weight</option><option value="waist">Waist</option></select></div>
      <Graph points={points} unit={metric === 'weight' ? 'kg' : 'cm'}/></section>
  </>
}
function Habits({ rows, write }: Props) {
  const habits = live(rows,'habit'), logs = live(rows,'habit_log'), today = localDate()
  const done = (id: string, date: string) => logs.some(r => r.data.habitId === id && r.data.date === date && r.data.done === true)
  const streak = (id: string) => {
    const d = new Date(today + 'T12:00:00Z'); let n = 0
    for (let i=0; i<3660; i++) {
      const day = d.toISOString().slice(0,10), type = live(rows,'day').find(r => r.data.date === day)?.data.type
      const paused = type === 'rest' || type === 'exam' || (!type && d.getUTCDay() === 0)
      if (!paused) {
        if (done(id,day)) n++
        else if (day !== today) break
      }
      d.setUTCDate(d.getUTCDate()-1)
    }
    return n
  }
  return <><Header title="Habits" subtitle="Daily habits with rest and exam days paused."/>
    <section className="panel module-panel"><div className="module-heading"><h3>Today’s habits</h3></div>
      {habits.map(r => <div className="record-row" key={r.id}><span className="record-main"><strong>{str(r.data.name)}</strong><small>{streak(r.id)} day streak</small></span>
        <button className={done(r.id,today) ? 'primary' : 'secondary'} onClick={async () => {
          const id = await stableId('habit:' + r.id + ':' + today)
          await write('habit_log', { habitId: r.id, date: today, done: !done(r.id,today) }, id)
        }}>{done(r.id,today) ? <Check size={16}/> : 'Check'}</button></div>)}
      {!habits.length && <p className="empty">Add a habit below to start.</p>}
    </section>
    <Records rows={rows} write={write} kind="habit" title="Manage habits" fields={[text('name','Habit name')]} label={r => [str(r.data.name), 'Daily habit']}/>
  </>
}
export function TrackingModule({ page, rows, write, openDate, quick }: Props & { page: string; openDate: (d: string) => void; quick?: boolean }) {
  if (page === 'Workout') return <Workout rows={rows} write={write} quick={quick}/>
  if (page === 'Food') return <Food rows={rows} write={write} quick={quick}/>
  if (page === 'Body') return <Body rows={rows} write={write} quick={quick}/>
  if (page === 'Habits') return <Habits rows={rows} write={write}/>
  if (page === 'Reports') return <Reports rows={rows} openDate={openDate}/>
  return <LifeModule page={page} rows={rows} write={write} quick={quick}/>
}
const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100)
function choiceIds(key: string, label: string, entries: LocalRecord[]): Field {
  const labels = Object.fromEntries(entries.map(r => [r.id, str(r.data.name)]))
  return { key, label, type: 'select', options: entries.map(r => r.id), labels }
}
function Academics({ rows, write }: Props) {
  const subjects = live(rows,'subject'), attendance = live(rows,'attendance')
  const addCurrent = async () => {
    for (const name of ['Mathematics','Programming','Communication']) {
      if (!subjects.some(r => str(r.data.name).toUpperCase() === name)) await write('subject', { name, target: 75, semester: 'Current', status: 'active' }, await stableId('subject:' + name))
    }
  }
  return <><Header title="Academics" subtitle="Timetable, attendance and deadlines."/>
    <section className="panel module-panel"><div className="module-heading"><h3>Attendance</h3><span className="muted">Target per subject</span></div>
      <p className="muted">Add exact timetable slots when your semester is confirmed.</p>
      {!subjects.length && <><p className="muted">Add your own subjects below, or start with editable examples.</p><button className="secondary" onClick={() => void addCurrent()}>Add example subjects</button></>}
      {subjects.filter(s => s.data.status !== 'archived').map(s => {
        const logs = attendance.filter(a => a.data.subjectId === s.id && a.data.status !== 'cancelled')
        const present = logs.filter(a => a.data.status === 'present').length
        const target = Math.max(1, Math.min(100, Number(s.data.target) || 75))
        const pct = logs.length ? present / logs.length * 100 : 0
        const canMiss = Math.max(0, Math.floor(present / (target/100) - logs.length + 1e-9))
        return <div className="record-row" key={s.id}><span className="record-main"><strong>{str(s.data.name)}</strong><small>{present}/{logs.length} present · {logs.length ? pct.toFixed(1) + '%' : 'No classes logged'} · target {target}%</small><small>{logs.length && pct < target ? 'Below target' : logs.length ? canMiss + ' future classes can be missed' : 'Log attendance to calculate'}</small></span></div>
      })}
    </section>
    <Records rows={rows} write={write} kind="subject" title="Subjects" fields={[text('name','Subject'), number('target','Attendance target (%)'), text('semester','Semester'), select('status','Status',['active','archived'])]} initial={{ target: 75 }}
      label={r => [str(r.data.name), [r.data.semester,r.data.status,'Target ' + r.data.target + '%'].filter(Boolean).join(' · ')]}/>
    {subjects.length > 0 && <>
      <Records rows={rows} write={write} kind="schedule" title="Class timetable" fields={[choiceIds('subjectId','Subject',subjects), select('weekday','Day',weekdays), { key:'start',label:'Start time',type:'time' }, { key:'end',label:'End time',type:'time' }]}
        label={r => [str(subjects.find(s => s.id === r.data.subjectId)?.data.name) || 'Subject', [r.data.weekday,r.data.start,r.data.end].filter(Boolean).join(' · ')]}/>
      <Records rows={rows} write={write} kind="attendance" title="Attendance log" fields={[dateField,choiceIds('subjectId','Subject',subjects), select('status','Status',['present','absent','cancelled'])]}
        label={r => [str(subjects.find(s => s.id === r.data.subjectId)?.data.name) || 'Subject', str(r.data.date) + ' · ' + str(r.data.status)]}/>
    </>}
    <Records rows={rows} write={write} kind="assignment" title="Assignments" fields={[text('name','Assignment'),text('subject','Subject'),{ key:'date',label:'Due date',type:'date' },select('status','Status',['open','done'])]}
      label={r => [str(r.data.name), [r.data.subject,r.data.date,r.data.status].filter(Boolean).join(' · ')]}/>
    <Records rows={rows} write={write} kind="exam" title="Exams" fields={[text('name','Exam'),text('subject','Subject'),dateField]}
      label={r => [str(r.data.name), str(r.data.subject) + ' · ' + str(r.data.date)]}/>
  </>
}
function Projects({ rows, write }: Props) {
  const projects = live(rows,'project')
  return <><Header title="Projects" subtitle="AIML projects, tasks and learning notes."/>
    <Records rows={rows} write={write} kind="project" title="Projects" fields={[text('name','Project name'),select('status','Status',['active','paused','done']),area('notes','Notes')]}
      label={r => [str(r.data.name), str(r.data.status)]}/>
    {projects.length > 0 && <Records rows={rows} write={write} kind="task" title="Project tasks" fields={[choiceIds('projectId','Project',projects),text('name','Task'),select('status','Status',['open','done'])]}
      label={r => [str(r.data.name), str(projects.find(p => p.id === r.data.projectId)?.data.name) + ' · ' + str(r.data.status)]}/>}
    <Records rows={rows} write={write} kind="coding" title="Coding log" fields={[dateField,number('hours','Hours',true),area('learned','What I learned')]}
      label={r => [str(r.data.date), [r.data.hours !== undefined ? r.data.hours + ' h' : '',r.data.learned].filter(Boolean).join(' · ')]}/>
  </>
}
function Money({ rows, write, quick }: Props & { quick?: boolean }) {
  const [month, setMonth] = useState(localDate().slice(0,7))
  const [edit, setEdit] = useState<LocalRecord | 'new' | null>(quick ? 'new' : null)
  const [budgetEdit, setBudgetEdit] = useState(false)
  const [wallet, setWallet] = useState('GPay')
  const entries = live(rows,'expense').sort((a,b) => str(a.data.at).localeCompare(str(b.data.at)))
  const wallets = ['GPay','FamPay','Cash']
  const balances: Record<string,number> = Object.fromEntries(wallets.map(w => [w,0]))
  for (const r of entries) {
    const w = str(r.data.wallet), n = Number(r.data.amountPaise) || 0
    if (!(w in balances)) continue
    if (r.data.type === 'reset') balances[w] = n
    else balances[w] += r.data.type === 'income' ? n : -n
  }
  const monthly = entries.filter(r => str(r.data.date).startsWith(month))
  const spent = monthly.filter(r => r.data.type === 'expense').reduce((n,r) => n+Number(r.data.amountPaise),0)
  const budget = live(rows,'budget').find(r => r.data.month === month)
  return <><Header title="Money" subtitle="Track GPay, FamPay and cash balances in INR."/>
    <div className="wallet-grid">{wallets.map(w => <section className="panel" key={w}><p className="muted">{w}</p><h3 className="wallet-amount">{rupees(balances[w])}</h3>
      <button className="secondary full" onClick={() => { setWallet(w); setEdit('new') }}>Add entry</button></section>)}</div>
    <section className="panel module-panel"><div className="module-heading"><h3>Monthly summary</h3><input className="compact" type="month" aria-label="Money month" value={month} onChange={e => setMonth(e.target.value)}/></div>
      <p>Spent · <strong>{rupees(spent)}</strong></p><p className="muted">Budget · {budget ? rupees(Number(budget.data.amountPaise)) : 'Not set'}</p>
      <button className="secondary" onClick={() => setBudgetEdit(true)}>Set monthly budget</button></section>
    <section className="panel module-panel"><div className="module-heading"><h3>Transactions</h3><button className="secondary" onClick={() => { setWallet('GPay'); setEdit('new') }}><Plus size={16}/> Add</button></div>
      {monthly.length ? <div className="record-list">{[...monthly].reverse().map(r => <button className="record-row plan-row" key={r.id} onClick={() => setEdit(r)}><span className="record-main"><strong>{str(r.data.wallet)} · {str(r.data.type)}</strong><small>{str(r.data.date)} · {str(r.data.category)}</small></span><strong>{rupees(Number(r.data.amountPaise))}</strong></button>)}</div> : <p className="empty">No entries this month.</p>}
    </section>
    {edit && <MoneyEditor wallet={wallet} record={edit === 'new' ? undefined : edit} write={write} close={() => setEdit(null)}/>}
    {budgetEdit && <BudgetEditor month={month} record={budget} write={write} close={() => setBudgetEdit(false)}/>}
  </>
}
function MoneyEditor({ record, wallet: initialWallet, write, close }: { record?: LocalRecord; wallet: string; write: Writer; close: () => void }) {
  const [wallet,setWallet] = useState(str(record?.data.wallet) || initialWallet), [type,setType] = useState(str(record?.data.type) || 'expense')
  const [amount,setAmount] = useState(record ? String(Number(record.data.amountPaise)/100) : '')
  const [date,setDate] = useState(str(record?.data.date) || localDate()), [category,setCategory] = useState(str(record?.data.category))
  return <Dialog title={record ? 'Edit transaction' : 'Add transaction'} close={close}><form className="editor-form" onSubmit={async e => {
    e.preventDefault()
    await write('expense', { wallet,type,amountPaise: Math.round(Number(amount)*100),date,category,at: record?.data.at && record.data.date === date ? record.data.at : date + 'T' + new Date().toISOString().slice(11) }, record?.id)
    close()
  }}>
    <label>Place<select value={wallet} onChange={e => setWallet(e.target.value)}>{['GPay','FamPay','Cash'].map(w => <option key={w}>{w}</option>)}</select></label>
    <label>Type<select value={type} onChange={e => setType(e.target.value)}><option value="expense">Expense</option><option value="income">Money received</option><option value="reset">Reset balance</option></select></label>
    {type === 'reset' && <p className="muted">Sets this place’s balance from this point onward. Earlier transactions remain in history.</p>}
    <label>Amount (₹)<input type="number" min="0" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)}/></label>
    <label>Date<input type="date" required value={date} onChange={e => setDate(e.target.value)}/></label>
    <label>Category or note<input value={category} onChange={e => setCategory(e.target.value)}/></label>
    <button className="primary">Save</button>{record && <button type="button" className="danger" onClick={async () => { if (confirm('Delete this transaction?')) { await write('expense',record.data,record.id,true); close() } }}>Delete</button>}
  </form></Dialog>
}
function BudgetEditor({ month, record, write, close }: { month: string; record?: LocalRecord; write: Writer; close: () => void }) {
  const [amount,setAmount] = useState(record ? String(Number(record.data.amountPaise)/100) : '')
  return <Dialog title="Monthly budget" close={close}><form className="editor-form" onSubmit={async e => {
    e.preventDefault(); await write('budget',{ month,amountPaise: Math.round(Number(amount)*100) },record?.id ?? await stableId('budget:' + month)); close()
  }}><label>Budget for {month} (₹)<input type="number" min="0" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)}/></label><button className="primary">Save budget</button></form></Dialog>
}
function LifeModule({ page, rows, write, quick }: Props & { page: string; quick?: boolean }) {
  if (page === 'Academics') return <Academics rows={rows} write={write}/>
  if (page === 'Projects') return <Projects rows={rows} write={write}/>
  if (page === 'Money') return <Money rows={rows} write={write} quick={quick}/>
  return null
}
const plusDays = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10)
}
export function daySummary(rows: LocalRecord[], date: string) {
  const foods = live(rows,'food').filter(r => r.data.date === date)
  let kcal = 0, protein = 0
  for (const r of foods) for (const item of (r.data.items as FoodItem[] ?? [])) { kcal += Number(item.kcal) || 0; protein += Number(item.protein) || 0 }
  const spend = live(rows,'expense').filter(r => r.data.date === date && r.data.type === 'expense').reduce((n,r) => n+(Number(r.data.amountPaise)||0),0)
  return { kcal, protein, spend }
}
function historicalScore(rows: LocalRecord[], date: string): number | null {
  const review = live(rows,'review').find(r => r.data.date === date)
  if (review && typeof review.data.score === 'number') return review.data.score
  const day = live(rows,'day').find(r => r.data.date === date)?.data.type
  const special = day === 'rest' || day === 'exam' || (!day && new Date(date+'T12:00:00Z').getUTCDay() === 0)
  const checks = live(rows,'check')
  const goals = live(rows,'goal').filter(r => r.data.active === true && (!special || r.data.frequency !== 'daily' || r.data.includeSpecial === true))
  if (!goals.length) return null
  return scoreGoals(goals.map(r => {
    const g = r.data as unknown as Goal, period = g.frequency === 'weekly' ? weekStart(date) : g.frequency === 'long-term' ? 'all' : date
    return { weight: Number(g.weight) || 0, done: checks.some(c => c.data.goalId === r.id && c.data.period === period && c.data.done === true) }
  }))
}
function Reports({ rows, openDate }: { rows: LocalRecord[]; openDate: (d: string) => void }) {
  const [anchor,setAnchor] = useState(localDate()), [period,setPeriod] = useState<'week'|'month'>('week')
  const start = period === 'week' ? weekStart(anchor) : anchor.slice(0,7)+'-01'
  const next = period === 'week' ? plusDays(start,7) : (() => { const d = new Date(start+'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth()+1); return d.toISOString().slice(0,10) })()
  const days: string[] = []
  for (let d=start; d<next; d=plusDays(d,1)) days.push(d)
  const scores = days.map(d => historicalScore(rows,d))
  const datedKinds: Kind[] = ['review','metric','food','expense','workout','body','habit_log','attendance','coding']
  const hasActivity = (d: string) => rows.some(r => !r.deleted && ((datedKinds.includes(r.kind) && r.data.date === d)
    || (r.kind === 'check' && (r.data.period === d || r.data.completedOn === d))))
  const loggedDays = days.filter(hasActivity)
  const loggedScores = loggedDays.map(d => historicalScore(rows,d)).filter((n): n is number => n !== null)
  const total = days.map(d => daySummary(rows,d)).reduce((a,b) => ({ kcal:a.kcal+b.kcal, protein:a.protein+b.protein, spend:a.spend+b.spend }), { kcal:0,protein:0,spend:0 })
  const heat = Array.from({ length: 91 }, (_,i) => plusDays(weekStart(anchor),i-84))
  return <><Header title="Reports" subtitle="Review your week, month and daily check-ins."/>
    <section className="panel module-panel"><div className="module-heading"><h3>Period report</h3></div>
      <div className="two-fields"><select value={period} onChange={e => setPeriod(e.target.value as 'week'|'month')}><option value="week">Week</option><option value="month">Month</option></select>
        <input type="date" aria-label="Report date" value={anchor} onChange={e => e.target.value && setAnchor(e.target.value)}/></div>
      <p className="muted report-range">{start} – {plusDays(next,-1)}</p>
      <div className="stat-grid"><div><small>Average day score</small><strong>{loggedScores.length ? Math.round(loggedScores.reduce((a,b)=>a+b,0)/loggedScores.length) : '—'}</strong></div>
        <div><small>Food kcal est.</small><strong>{Math.round(total.kcal)}</strong></div><div><small>Protein est.</small><strong>{Math.round(total.protein)} g</strong></div><div><small>Spent</small><strong>{rupees(total.spend)}</strong></div></div>
      <p className="muted">Average uses days with logged activity. Scores use current goals unless a day review saved its score.</p>
    </section>
    <section className="panel module-panel"><div className="module-heading"><h3>Calendar heatmap</h3><span className="muted">13 weeks</span></div>
      <div className="heatmap">{['M','T','W','T','F','S','S'].map((d,i) => <span className="heat-label" key={'label'+i}>{d}</span>)}{heat.map(d => {
        const score = historicalScore(rows,d), has = hasActivity(d)
        return <button key={d} disabled={d > anchor} className="heat-cell" style={{ background: !has || score === null ? '#213142' : score >= 75 ? '#42c6a6' : score >= 40 ? '#278d81' : '#1b5a60' }} title={d + (has && score !== null ? ' · '+score : ' · No score')} aria-label={d + (has && score !== null ? ', score '+score : ', no score')} onClick={() => openDate(d)}/>
      })}</div><p className="muted">Select a day to open its check-in.</p>
    </section>
    <section className="panel module-panel"><div className="module-heading"><h3>Daily scores</h3></div>
      <div className="record-list">{days.filter(d => loggedDays.includes(d)).reverse().map(d => <button key={d} className="record-row plan-row" onClick={() => openDate(d)}><span className="record-main"><strong>{d}</strong></span><strong>{scores[days.indexOf(d)] ?? '—'}</strong><ChevronRight size={16}/></button>)}</div>
      {!loggedDays.length && <p className="empty">No activity logged in this period.</p>}
    </section>
  </>
}
