import { chromium } from '@playwright/test'

// Isolated, unsigned-in browser check. No account data is read or changed.
const browser = await chromium.launch({ channel:'chrome', headless:true })
try {
  const context = await browser.newContext()
  // Grant only this origin in the disposable test context.
  await context.grantPermissions(['local-network-access'], { origin:'https://personal-tracker-self-ten.vercel.app' })
  const page = await context.newPage()
  const errors = []
  page.on('console', message => {
    if (message.type() === 'error' && /127\.0\.0\.1|local network|private network|CORS|permission|mixed content/i.test(message.text())) errors.push(message.text().slice(0,500))
  })
  page.on('requestfailed', request => {
    if (request.url().startsWith('http://127.0.0.1:11435/')) errors.push(request.failure()?.errorText)
  })
  await page.goto('https://personal-tracker-self-ten.vercel.app/', { waitUntil:'domcontentloaded', timeout:45000 })
  const result = await page.evaluate(async () => {
    try {
      const response = await fetch('http://127.0.0.1:11435/health', { signal:AbortSignal.timeout(8000) })
      return { status:response.status, body:await response.json() }
    } catch (error) { return { error:String(error) } }
  })
  console.log(JSON.stringify({ result, errors }))
  if (!result.body?.ready) process.exitCode = 1
  if (result.body?.ready && process.argv.includes('--model')) {
    for (const [mode, text] of [['food','2 plain roti, 1 cup cooked dal'], ['workout','Prefer simple movements']]) {
      const check = await page.evaluate(async ({ mode, text }) => {
        try {
          const response = await fetch('http://127.0.0.1:11435/assist', {
            method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ mode, text }), signal:AbortSignal.timeout(190000)
          })
          const data = await response.json()
          return { status:response.status, items:data.items?.length, days:data.days?.length, adjusted:data.adjusted }
        } catch (error) { return { error:String(error) } }
      }, { mode, text })
      console.log(JSON.stringify({ mode, ...check }))
      if (check.status !== 200 || (mode === 'food' ? !check.items : check.days !== 7)) process.exitCode = 1
    }
  }
} finally { await browser.close() }
