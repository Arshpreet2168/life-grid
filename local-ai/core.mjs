import { readFile } from 'node:fs/promises'
const food = JSON.parse(await readFile(new URL('../src/food-reference.json', import.meta.url), 'utf8'))
const workout = JSON.parse(await readFile(new URL('./workout-reference.json', import.meta.url), 'utf8'))
export const reference = { food, workout }
export const weekTypes = ['strength','strength','cardio','strength','strength','cardio','rest']

export function makePrompt(mode, text) {
  if (!['food','workout'].includes(mode) || typeof text !== 'string' || !text.trim() || text.length > 500)
    throw new Error('Enter a short food description or workout preference.')
  if (mode === 'food') {
    const refs = food.foods.map(f => ({ id:f.fdcId, label:f.label, aliases:f.aliases, units:f.portions.map(p => p.unit) }))
    return 'Match the Hindi/English food description to the supplied reference foods only. Return JSON with items [{fdcId:number,quantity:number,unit:string}] and unmatched [string]. Unit must be "g" or an exact listed unit for that food. If no portion is given or a food cannot be matched, put it in unmatched. Never invent IDs, units or quantities. No dietary advice.\nReferences: ' + JSON.stringify(refs) + '\nDescription: ' + JSON.stringify(text)
  }
  return 'Choose a flexible beginner movement selection from the supplied IDs only. Return JSON with days [{weekday:number,exerciseIds:[string]}]. Monday=1, Sunday=7. Day types are fixed: ' + JSON.stringify(weekTypes) + '. Match each ID to its type, keep Sunday rest, and respect the user preferences where possible. No weights, targets, intensity prescriptions or medical advice.\nMovements: ' + JSON.stringify(workout.movements) + '\nPreferences: ' + JSON.stringify(text)
}

export function validateResult(mode, raw) {
  if (mode === 'food') {
    if (!Array.isArray(raw?.items) || !Array.isArray(raw?.unmatched) || raw.items.length > 20 || raw.unmatched.length > 20)
      throw new Error('The model returned an invalid food response.')
    const items = raw.items.map(item => {
      const f = food.foods.find(x => x.fdcId === item.fdcId)
      const q = Number(item.quantity)
      const portion = item.unit === 'g' ? 1 : f?.portions.find(p => p.unit === item.unit)?.gramsPerUnit
      const grams = q * Number(portion)
      if (!f || !Number.isFinite(q) || q <= 0 || !Number.isFinite(grams) || grams > 5000)
        throw new Error('The model used an unknown food or portion. Try grams or edit manually.')
      return { name:f.label, grams:Math.round(grams*10)/10, fdcId:f.fdcId,
        kcal:Math.round(f.kcalPer100g*grams)/100, protein:Math.round(f.proteinPer100g*grams)/100 }
    })
    return { items, unmatched:raw.unmatched.filter(x => typeof x === 'string').map(x => x.slice(0,100)).slice(0,20), source:food.source }
  }
  if (mode !== 'workout' || !Array.isArray(raw?.days) || raw.days.length !== 7)
    throw new Error('The model returned an invalid workout response.')
  const days = raw.days.map(d => {
    if (!Number.isInteger(d.weekday) || d.weekday < 1 || d.weekday > 7 || !Array.isArray(d.exerciseIds) || !d.exerciseIds.length || d.exerciseIds.length > 5)
      throw new Error('Invalid workout day.')
    const type = weekTypes[d.weekday-1]
    const moves = [...new Set(d.exerciseIds)].map(id => workout.movements.find(m => m.id === id && m.type === type))
    if (moves.some(m => !m)) throw new Error('The model selected an unknown movement.')
    return { weekday:d.weekday, type, exercises:moves.map(m => m.name).join('\n') }
  }).sort((a,b) => a.weekday-b.weekday)
  if (new Set(days.map(d => d.weekday)).size !== 7) throw new Error('Duplicate workout days.')
  return { days }
}

// Small models sometimes choose a movement from the wrong day type. Only
// reference-listed movements may reach the app; replace invalid selections
// with a simple example of the correct type and disclose the adjustment.
export function repairWorkout(raw) {
  if (!Array.isArray(raw?.days)) return { raw, adjusted:false }
  let adjusted = false
  const days = raw.days.map(day => {
    if (!Number.isInteger(day.weekday) || !weekTypes[day.weekday-1] || !Array.isArray(day.exerciseIds)) return day
    const type = weekTypes[day.weekday-1]
    const available = workout.movements.filter(m => m.type === type)
    const ids = day.exerciseIds.map(id => available.find(m => m.id === id || m.name.toLowerCase() === String(id).toLowerCase())?.id).filter(Boolean)
    if (ids.length !== day.exerciseIds.length) adjusted = true
    if (!ids.length) { ids.push(available[(day.weekday-1) % available.length].id); adjusted = true }
    return { ...day, exerciseIds:ids }
  })
  return { raw:{ days }, adjusted }
}

export async function assist(mode, text, fetcher = fetch) {
  const prompt = makePrompt(mode, text)
  const schema = mode === 'food' ? {
    type:'object', required:['items','unmatched'], additionalProperties:false,
    properties:{
      items:{ type:'array', items:{ type:'object', required:['fdcId','quantity','unit'], additionalProperties:false,
        properties:{ fdcId:{ type:'integer', enum:food.foods.map(f => f.fdcId) }, quantity:{ type:'number' }, unit:{ type:'string' } } } },
      unmatched:{ type:'array', items:{ type:'string' } }
    }
  } : {
    type:'object', required:['days'], additionalProperties:false,
    properties:{ days:{ type:'array', items:{ type:'object', required:['weekday','exerciseIds'], additionalProperties:false,
      properties:{ weekday:{ type:'integer', enum:[1,2,3,4,5,6,7] },
        exerciseIds:{ type:'array', items:{ type:'string', enum:workout.movements.map(m => m.id) } } } } } }
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetcher('http://127.0.0.1:11434/api/generate', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify({ model:'qwen3.5:4b', prompt:prompt + (attempt ? '\nYour previous response was invalid. Use only the listed IDs and matching day types.' : ''),
        stream:false, format:schema, think:false, options:{ temperature:0 } }),
      signal:AbortSignal.timeout(85000)
    })
    if (!response.ok) throw new Error('Ollama is unavailable. Check the local model.')
    const payload = await response.json()
    try {
      const raw = JSON.parse(payload.response)
      if (mode === 'workout') {
        const repaired = repairWorkout(raw)
        return { ...validateResult(mode, repaired.raw), adjusted:repaired.adjusted }
      }
      return validateResult(mode, raw)
    }
    catch (error) { if (attempt) throw error }
  }
  throw new Error('The model returned an invalid response.')
}
