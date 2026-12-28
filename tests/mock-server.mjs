// Test-only Supabase protocol stub. Never deployed or used by the application.
import http from 'node:http'
const records = new Map(), receipts = new Map()
const users = {
  'test@example.com': '11111111-1111-4111-8111-111111111111',
  'other@example.com': '22222222-2222-4222-8222-222222222222'
}
const token = id => [
  Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
  Buffer.from(JSON.stringify({ sub: id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now()/1000)+3600 })).toString('base64url'),
  'signature'
].join('.')
http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Content-Type', 'application/json')
  const send = (body, status = 200) => { res.writeHead(status); res.end(JSON.stringify(body)) }
  if (req.method === 'OPTIONS') return send({})
  const url = new URL(req.url, 'http://127.0.0.1:54322')
  let raw = ''; for await (const part of req) raw += part
  const body = raw ? JSON.parse(raw) : {}
  if (url.pathname === '/health') return send({ ok: true })
  if (url.pathname === '/__reset') { records.clear(); receipts.clear(); return send({ ok: true }) }
  if (url.pathname === '/auth/v1/token') {
    const id = users[body.email]
    if (!id || body.password !== 'test-password') return send({ message: 'Invalid credentials' }, 400)
    return send({ access_token: token(id), refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600,
      user: { id, email: body.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } })
  }
  if (url.pathname === '/auth/v1/logout') return send({})
  let uid
  try { uid = JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1], 'base64url').toString()).sub } catch {}
  if (!Object.values(users).includes(uid)) return send({ message: 'Unauthorized' }, 401)
  if (url.pathname === '/rest/v1/rpc/apply_tracker_operation') {
    const op = uid + ':' + body.p_operation_id
    if (receipts.has(op)) return send(receipts.get(op))
    const key = uid + ':' + body.p_id, old = records.get(key)
    if ((old?.revision ?? 0) !== body.p_base_revision) return send({ status: 'conflict', record: old ?? null })
    const record = { user_id: uid, id: body.p_id, kind: body.p_kind, data: body.p_data, deleted: body.p_deleted,
      revision: body.p_base_revision + 1, updated_at: new Date().toISOString() }
    records.set(key, record)
    const result = { status: 'ok', record }; receipts.set(op, result); return send(result)
  }
  if (url.pathname === '/rest/v1/tracker_records') {
    const list = [...records.values()].filter(r => r.user_id === uid).sort((a,b) => a.id.localeCompare(b.id))
    const range = (req.headers.range ?? '').match(/(\d+)-(\d+)/)
    return send(range ? list.slice(Number(range[1]), Number(range[2])+1) : list)
  }
  return send({ message: 'Not found' }, 404)
}).listen(54322, '127.0.0.1')
