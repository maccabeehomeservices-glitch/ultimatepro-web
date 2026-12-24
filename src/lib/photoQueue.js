// David 2026-12-22: once a job photo is taken, the tech is done. Same idea as Android
// (data/photos/PhotoUploadQueue.kt): the photo is shrunk in the browser, kept in this browser's
// storage (IndexedDB) with its job and Before/After spot, and uploaded in the background with its
// own client_id, so a retry never adds it twice. Leaving the page or losing signal does not lose it.
// What a browser cannot do: upload while the site is closed. A kept photo goes up the next time the
// app (or that job link) is open in this browser.

import { getStoredCompany, getStoredUser } from './auth'
import { getCompanies, passFor } from './session'

const DB = 'ultimatepro-photos'
const STORE = 'queue'
const MAX_SIDE = 2048
const QUALITY = 0.85

const senders = new Map()      // scope -> async (item) => axios response
const listeners = new Set()
let items = []
let running = false
let retryTimer = null
let retryDelay = 15000

function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
async function tx(mode, fn) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const out = fn(t.objectStore(STORE))
    t.oncomplete = () => resolve(out?.result ?? out)
    t.onerror = () => reject(t.error)
  })
}
const all = () => tx('readonly', s => s.getAll())
const put = (item) => tx('readwrite', s => s.put(item))
const del = (id) => tx('readwrite', s => s.delete(id))

async function refresh() {
  try { items = ((await all()) || []).sort((a, b) => a.createdAt - b.createdAt) } catch { items = [] }
  listeners.forEach(l => l(items))
}

/** Down-size to MAX_SIDE (upright), JPEG. Falls back to the original file if the browser cannot decode it. */
export async function shrinkImage(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close?.()
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', QUALITY))
    return blob && blob.size < file.size ? blob : file
  } catch { return file }
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 32)

/** Keep a photo and start its upload. Returns at once after it is stored. */
export async function addPhoto({ scope = 'app', jobId, purpose, file }) {
  const blob = await shrinkImage(file)
  // A photo stays with the company it was taken in, also when the person switches before it is up.
  const co = getStoredCompany()
  const from = scope === 'app' ? { userId: getStoredUser()?.id, email: getStoredUser()?.email, companyId: co?.id, companyName: co?.name } : {}
  await put({ id: newId(), scope, jobId: String(jobId), purpose, blob, createdAt: Date.now(), failed: null, ...from })
  await refresh()
  run()
}

export async function retryPhoto(id) {
  const it = items.find(i => i.id === id); if (!it) return
  await put({ ...it, failed: null }); await refresh(); retryDelay = 15000; run()
}
export async function removePhoto(id) { await del(id); await refresh() }

export function subscribe(fn) { listeners.add(fn); fn(items); return () => listeners.delete(fn) }

/** A page that can upload for a scope says so ('app' = signed-in app; 'link:<token>' = a job link). */
export function registerSender(scope, send) {
  senders.set(scope, send)
  refresh().then(run)
  return () => { if (senders.get(scope) === send) senders.delete(scope) }
}

function retryLater() {
  clearTimeout(retryTimer)
  retryTimer = setTimeout(run, retryDelay)
  retryDelay = Math.min(retryDelay * 2, 5 * 60 * 1000)
}

let again = false
async function run() {
  if (running) { again = true; return }   // a photo added mid-upload is picked up by the next pass
  running = true
  try {
    do { again = false; if (!(await pass())) break } while (again)
  } finally { running = false }
}

// One pass over the queue. Returns false when it stopped to wait (no signal / retry later).
async function pass() {
  {
    await refresh()
    for (const it of items) {
      if (it.failed) continue
      const send = senders.get(it.scope); if (!send) continue
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { retryLater(); return false }
      let pass = null
      if (it.companyId && it.companyId !== getStoredCompany()?.id) {
        if (!getCompanies().some(c => c.id === it.companyId)) {
          // Someone else's photo (another person signed in here) waits for that person.
          if (it.email && it.email === getStoredUser()?.email) { await put({ ...it, failed: `You are no longer in ${it.companyName || 'that company'}` }); await refresh() }
          continue
        }
        try { pass = await passFor(it.companyId) } catch { retryLater(); return false }
      }
      const fd = new FormData(); fd.append('file', it.blob, 'photo.jpg')
      try {
        await send({ jobId: it.jobId, purpose: it.purpose, clientId: it.id, form: fd, pass })
        await del(it.id); retryDelay = 15000
        await refresh()
      } catch (e) {
        const code = e?.response?.status || 0
        // No signal, timeout, server busy or signed out: keep it, try again later.
        if (!code || code === 401 || code === 408 || code === 429 || code >= 500) { retryLater(); return false }
        // Refused for good (no permission, bad file): keep the photo, show it with Retry / Remove.
        await put({ ...it, failed: e?.response?.data?.error || `Error ${code}` }); await refresh()
      }
    }
  }
  return true
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { retryDelay = 15000; run() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run() })
}
