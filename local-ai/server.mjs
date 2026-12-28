import http from 'node:http'
import { assist } from './core.mjs'
const port = 11435
const configuredOrigin = process.env.GYM_BRO_ORIGIN
if (configuredOrigin && (new URL(configuredOrigin).origin !== configuredOrigin || !configuredOrigin.startsWith('https://')))
  throw new Error('GYM_BRO_ORIGIN must be an exact HTTPS origin.')
const allowed = new Set([
  'http://localhost:5173', 'http://127.0.0.1:5173',
  ...(configuredOrigin ? [configuredOrigin] : [])
])
let busy = false
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin
  if (req.headers.host !== '127.0.0.1:' + port || !origin || !allowed.has(origin)) {
    res.writeHead(403).end(); return
  }
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Private-Network', 'true')
  res.setHeader('Cache-Control', 'no-store')
  const send = (status, data) => { res.writeHead(status, { 'Content-Type':'application/json' }); res.end(JSON.stringify(data)) }
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return }
  if (req.method === 'GET' && req.url === '/health') {
    try {
      const r = await fetch('http://127.0.0.1:11434/api/tags', { signal:AbortSignal.timeout(4000) })
      const data = await r.json()
      send(200, { ready:r.ok && data.models?.some(m => m.name === 'qwen3.5:4b'), model:'qwen3.5:4b' })
    } catch { send(200, { ready:false, model:'qwen3.5:4b' }) }
    return
  }
  if (req.method !== 'POST' || req.url !== '/assist' || !req.headers['content-type']?.startsWith('application/json')) {
    send(404, { error:'Not found' }); return
  }
  if (busy) { send(429, { error:'Local model is busy. Try again shortly.' }); return }
  let body = ''
  try {
    for await (const chunk of req) {
      body += chunk
      if (Buffer.byteLength(body) > 2048) { send(413, { error:'Request too large.' }); return }
    }
    const { mode, text } = JSON.parse(body)
    if (busy) { send(429, { error:'Local model is busy. Try again shortly.' }); return }
    busy = true
    try { send(200, await assist(mode, text)) } finally { busy = false }
  } catch (error) {
    send(400, { error:error instanceof Error ? error.message.slice(0,160) : 'Local request failed.' })
  }
})
server.requestTimeout = 190000
server.listen(port, '127.0.0.1', () => console.log('Life Grid local bridge listening on 127.0.0.1:' + port))
