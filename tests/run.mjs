import { spawn } from 'node:child_process'
import net from 'node:net'
const children = []
function start(args, env = process.env) {
  const child = spawn(process.execPath, args, { env, stdio: 'inherit' })
  children.push(child)
  return child
}
async function available(port) {
  return new Promise(resolve => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}
async function waitFor(url) {
  for (let i=0; i<120; i++) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise(r => setTimeout(r,500))
  }
  throw new Error('Server did not start: ' + url)
}
function stop() { for (const child of children) if (child.exitCode === null) child.kill() }
process.on('SIGINT', () => { stop(); process.exit(130) })
process.on('SIGTERM', () => { stop(); process.exit(143) })
let code = 1
try {
  const apiTest = start(['--test','tests/api.test.mjs'])
  const apiCode = await new Promise(resolve => apiTest.once('exit', n => resolve(n ?? 1)))
  if (apiCode !== 0) throw new Error('API tests failed.')
  if (!await available(54322) || !await available(4174)) throw new Error('Test ports 54322 and 4174 must be free.')
  start(['tests/mock-server.mjs'])
  await waitFor('http://127.0.0.1:54322/health')
  start(['tests/serve-preview.mjs'], { ...process.env, VITE_SUPABASE_URL: 'http://127.0.0.1:54322', VITE_SUPABASE_ANON_KEY: 'test-public-key' })
  await waitFor('http://127.0.0.1:4174')
  const test = start(['node_modules/@playwright/test/cli.js','test'])
  code = await new Promise(resolve => test.once('exit', n => resolve(n ?? 1)))
} catch (e) { console.error(e.message) }
finally { stop() }
process.exit(code)
