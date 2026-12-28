import test from 'node:test'
import assert from 'node:assert/strict'
import { assist, makePrompt, validateResult, weekTypes, reference } from '../local-ai/core.mjs'

test('food calculations use attributed reference values and reject unknown portions', () => {
  const result = validateResult('food', { items:[{ fdcId:173424, quantity:2, unit:'large' }], unmatched:[] })
  assert.equal(result.items[0].grams, 100)
  assert.equal(result.items[0].kcal, 155)
  assert.equal(result.items[0].protein, 12.58)
  assert.throws(() => validateResult('food', { items:[{ fdcId:1, quantity:2, unit:'g' }], unmatched:[] }))
  assert.throws(() => validateResult('food', { items:[{ fdcId:173424, quantity:2, unit:'bowl' }], unmatched:[] }))
  assert.throws(() => makePrompt('food', 'x'.repeat(501)))
})
test('workout validation restricts movements and preserves rest day', () => {
  const days = weekTypes.map((type,i) => ({ weekday:i+1, exerciseIds:[reference.workout.movements.find(m => m.type === type).id] }))
  assert.equal(validateResult('workout', { days }).days[6].type, 'rest')
  assert.throws(() => validateResult('workout', { days:days.map((d,i) => i === 6 ? { ...d, exerciseIds:['chair-squat'] } : d) }))
})
test('local model calls stay on loopback and invalid responses can be retried', async () => {
  let calls = 0
  const result = await assist('food', '1 large egg', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/generate')
    assert.equal(JSON.parse(options.body).model, 'qwen3.5:4b')
    calls++
    return { ok:true, json:async () => ({ response:calls === 1 ? '{}' : JSON.stringify({
      items:[{ fdcId:173424, quantity:1, unit:'large' }], unmatched:[]
    }) }) }
  })
  assert.equal(calls, 2)
  assert.equal(result.items[0].grams, 50)
})
