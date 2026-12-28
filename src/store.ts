import { openDB, type DBSchema } from 'idb'
import { supabase } from './supabase'
import { stableId, type Data, type Kind, type LocalRecord, type RemoteRecord } from './types'

interface TrackerDB extends DBSchema {
  records: { key: string; value: LocalRecord; indexes: { 'by-user': string } }
}
const dbPromise = openDB<TrackerDB>('jade-track-v1', 1, {
  upgrade(db) {
    const store = db.createObjectStore('records', { keyPath: 'key' })
    store.createIndex('by-user', 'user_id')
  }
})
let demoDb: ReturnType<typeof openDemoDB> | undefined
function openDemoDB() {
  return openDB<TrackerDB>('life-grid-demo-v1', 1, {
    upgrade(db) {
      const store = db.createObjectStore('records', { keyPath: 'key' })
      store.createIndex('by-user', 'user_id')
    }
  })
}
const isDemo = (user: string) => user.startsWith('demo:')
const databaseFor = (user: string) => isDemo(user) ? (demoDb ??= openDemoDB()) : dbPromise
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('jade-track-updates') : null
const listeners = new Set<() => void>()
function notify(broadcast = true) {
  listeners.forEach(fn => fn())
  if (broadcast) channel?.postMessage('changed')
}
if (channel) channel.onmessage = () => notify(false)
export function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } }
export async function listRecords(user: string) {
  return (await databaseFor(user)).getAllFromIndex('records', 'by-user', user)
}
export async function clearLocal(user: string) {
  const db = await databaseFor(user)
  const tx = db.transaction('records', 'readwrite')
  const keys = await tx.store.index('by-user').getAllKeys(user)
  for (const key of keys) await tx.store.delete(key)
  await tx.done
  notify()
}
const keyFor = (user: string, id: string) => `${user}:${id}`
export async function seedDemoRecords(user: string, entries: { kind: Kind; data: Data; id?: string }[]) {
  if (!isDemo(user)) throw new Error('Demo storage requires a demo workspace.')
  const db = await databaseFor(user), tx = db.transaction('records', 'readwrite')
  for (const entry of entries) {
    const id = entry.id ?? crypto.randomUUID()
    await tx.store.put({ key:keyFor(user,id), user_id:user, id, kind:entry.kind, data:entry.data,
      deleted:false, dirty:false, revision:0, updated_at:new Date().toISOString() })
  }
  await tx.done
  notify()
}
export async function saveRecord(user: string, kind: Kind, data: Data, id: string = crypto.randomUUID(), deleted = false) {
  const db = await databaseFor(user)
  const tx = db.transaction('records', 'readwrite')
  const key = keyFor(user, id)
  const old = await tx.store.get(key)
  const record: LocalRecord = old
    ? { ...old, data, deleted, dirty: !isDemo(user) }
    : { key, user_id: user, id, kind, data, deleted, revision: 0, updated_at: new Date().toISOString(), dirty: !isDemo(user) }
  await tx.store.put(record)
  await tx.done
  notify()
  return id
}
export async function adjustWater(user: string, date: string, delta: number) {
  const id = await stableId('metric:' + date), key = keyFor(user, id)
  const db = await databaseFor(user), tx = db.transaction('records', 'readwrite')
  const old = await tx.store.get(key)
  const water = Math.max(0, Math.round((Number(old?.data.water ?? 0) + delta) * 100) / 100)
  const data = { ...old?.data, date, water }
  const record: LocalRecord = old ? { ...old, data, dirty: !isDemo(user) }
    : { key, user_id: user, id, kind: 'metric', data, deleted: false, revision: 0, updated_at: new Date().toISOString(), dirty: !isDemo(user) }
  await tx.store.put(record); await tx.done; notify()
}
export async function resolveConflict(user: string, id: string, choice: 'local' | 'cloud') {
  const db = await databaseFor(user)
  const tx = db.transaction('records', 'readwrite')
  const row = await tx.store.get(keyFor(user, id))
  if (row && row.conflict !== undefined) {
    if (choice === 'cloud') {
      if (row.conflict) await tx.store.put({ ...row.conflict, key: row.key, dirty: false })
      else await tx.store.delete(row.key)
    } else {
      await tx.store.put({ ...row, revision: row.conflict?.revision ?? 0, conflict: undefined, pending: undefined, dirty: true })
    }
  }
  await tx.done
  notify()
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
async function performSync(user: string) {
  if (!supabase || !navigator.onLine) return
  const db = await dbPromise
  const initial = await listRecords(user)
  for (const item of initial.filter(r => r.dirty && r.conflict === undefined)) {
    // Persist the exact operation before sending it, including across a crash.
    const tx = db.transaction('records', 'readwrite')
    const row = await tx.store.get(item.key)
    if (!row || !row.dirty || row.conflict !== undefined) { await tx.done; continue }
    const pending = row.pending ?? { id: crypto.randomUUID(), data: row.data, deleted: row.deleted, base: row.revision }
    await tx.store.put({ ...row, pending })
    await tx.done
    const { data, error } = await supabase.rpc('apply_tracker_operation', {
      p_operation_id: pending.id, p_id: row.id, p_kind: row.kind,
      p_data: pending.data, p_deleted: pending.deleted, p_base_revision: pending.base
    })
    if (error) throw new Error(error.message)
    const result = data as { status: string; record: RemoteRecord | null }
    const ack = db.transaction('records', 'readwrite')
    const current = await ack.store.get(row.key)
    if (current) {
      if (result.status === 'conflict') {
        await ack.store.put({ ...current, pending: undefined, conflict: result.record })
      } else if (result.record) {
        const unchanged = same(current.data, pending.data) && current.deleted === pending.deleted
        await ack.store.put({ ...current, revision: result.record.revision, updated_at: result.record.updated_at,
          pending: undefined, dirty: !unchanged })
      }
    }
    await ack.done
  }
  // Fetch all pages; preserve unsent edits and explicitly surface concurrent changes.
  const remote: RemoteRecord[] = []
  for (let start = 0; ; start += 500) {
    const { data, error } = await supabase.from('tracker_records').select('*')
      .eq('user_id', user).order('id').range(start, start + 499)
    if (error) throw new Error(error.message)
    remote.push(...(data as RemoteRecord[]))
    if (data.length < 500) break
  }
  const tx = db.transaction('records', 'readwrite')
  for (const r of remote) {
    const key = keyFor(user, r.id)
    const local = await tx.store.get(key)
    if (!local || !local.dirty) await tx.store.put({ ...r, key, dirty: false })
    else if (!local.pending && r.revision !== local.revision) await tx.store.put({ ...local, conflict: r })
  }
  await tx.done
  notify()
}
let active: Promise<void> | null = null
export function syncRecords(user: string) {
  if (isDemo(user)) return Promise.resolve()
  if (active) return active
  const run = () => performSync(user)
  const work = (async () => {
    if (navigator.locks) await navigator.locks.request(`jade-sync-${user}`, run)
    else await run()
  })()
  active = work.finally(() => { active = null })
  return active
}
