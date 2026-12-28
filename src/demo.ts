import { seedDemoRecords } from './store'
import { localDate, stableId, type Data, type Kind } from './types'

export const DEMO_SESSION = 'life-grid-demo-session'
const shift = (date: string, days: number) => {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// Entirely fictional records, written only to the separate demo database.
export async function createDemo() {
  const user = 'demo:' + crypto.randomUUID()
  const entries: { kind: Kind; data: Data; id?: string }[] = []
  const add = (kind: Kind, data: Data, id?: string) => entries.push({ kind, data, id })
  const today = localDate()
  add('profile', { waterTarget:4, kcalTarget:2300, proteinTarget:130, sleepTime:'23:00', wakeTime:'06:30', nap:'Optional', gymStart:'06:00', gymEnd:'07:15' })
  const goals = ['Study a topic', 'Work on a project']
  const goalIds = await Promise.all(goals.map((_,i) => stableId('demo-goal:' + i)))
  goals.forEach((title,i) => add('goal', { title, frequency:'daily', weight:50, active:true }, goalIds[i]))
  const habitId = await stableId('demo-habit')
  add('habit', { name:'Read for a while' }, habitId)
  const subjectId = await stableId('demo-subject')
  add('subject', { name:'Intro to Computing', target:75, semester:'Example semester', status:'active' }, subjectId)
  add('schedule', { subjectId, weekday:'Monday', start:'16:00', end:'17:00' })
  const projectId = await stableId('demo-project')
  add('project', { name:'Weather dashboard', status:'active', notes:'Fictional portfolio project' }, projectId)
  add('task', { projectId, name:'Build chart component', status:'open' })
  add('assignment', { name:'Practice worksheet', subject:'Intro to Computing', date:shift(today,3), status:'open' })
  add('exam', { name:'Practice assessment', subject:'Intro to Computing', date:shift(today,10) })
  add('budget', { month:today.slice(0,7), amountPaise:150000 })
  const plans = [
    ['strength','Chair squat\nWall push-up'], ['strength','Glute bridge\nLight band row'],
    ['cardio','Comfortable walk'], ['strength','Chair squat\nBird dog'],
    ['strength','Glute bridge\nDead bug'], ['cardio','Easy cycling'], ['rest','Rest and recovery']
  ]
  for (let i=0; i<plans.length; i++) add('workout_plan', { weekday:i+1, name:'Example ' + plans[i][0], type:plans[i][0], exercises:plans[i][1] })
  for (let offset=-13; offset<=0; offset++) {
    const date = shift(today,offset), weekday = new Date(date+'T12:00:00Z').getUTCDay()
    const rest = weekday === 0
    if (rest) add('day', { date, type:'rest' }, await stableId('day:' + date))
    add('metric', { date, water:2 + (offset+13)%4 * .25, sleepHours:7 + (offset+13)%3 * .25 }, await stableId('metric:' + date))
    if (!rest) for (let i=0; i<goals.length; i++) {
      const done = (offset+13+i)%4 !== 0
      add('check', { goalId:goalIds[i], period:date, done, completedOn:done ? date : null }, await stableId('check:' + goalIds[i] + ':' + date))
    }
    add('habit_log', { habitId, date, done:!rest && (offset+13)%4 !== 0 }, await stableId('habit:' + habitId + ':' + date))
    add('food', { date, name:'Example lunch', estimated:true, items:[{ name:'Rice and lentils', kcal:420, protein:16 }] })
    if (!rest) {
      add('attendance', { date, subjectId, status:(offset+13)%5 === 0 ? 'absent' : 'present' })
      add('coding', { date, learned:'Practised working with chart data' })
    }
    if (weekday === 3 || weekday === 6) add('workout', { date, exercise:'Comfortable walk', type:'run', distance:1, minutes:20 })
    add('expense', { date, at:date+'T12:00:00Z', wallet:'Cash', type:'expense', amountPaise:4000, category:'Example stationery' })
    if (offset < 0) add('review', { date, wentWell:'Made progress on the example project', improve:'Plan the next task' })
  }
  add('body', { date:shift(today,-7), waist:80 })
  add('body', { date:today, waist:80 })
  add('expense', { date:shift(today,-13), at:shift(today,-13)+'T09:00:00Z', wallet:'Cash', type:'income', amountPaise:100000, category:'Example income' })
  await seedDemoRecords(user, entries)
  return user
}
