// This worker supplies the same Python API locally, with a database scoped to this browser.
const runtime = new URL('../runtime/', self.location.href)
const storageName = 'finpilot-browser-v1:' + new URL('../', self.location.href).pathname
const databaseFile = '/finpilot-browser.sqlite3'
let engine
let storage
let revision
let ephemeralState
let queue = Promise.resolve()

function loadStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(storageName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('state')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function readState(db) {
  if (!db) return Promise.resolve(ephemeralState)
  return new Promise((resolve, reject) => {
    const request = db.transaction('state').objectStore('state').get('guest')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function saveState(db, state) {
  if (!db) {
    ephemeralState = state
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('state', 'readwrite')
    transaction.objectStore('state').put(state, 'guest')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

async function initialize() {
  importScripts(new URL('pyodide.js', runtime).href)
  const archive = fetch(new URL(`finpilot-runtime-${import.meta.env.VITE_FINPILOT_DATA_REVISION}.zip`, runtime))
  const python = await self.loadPyodide({ indexURL: runtime.href })
  await python.loadPackage(['numpy', 'pandas', 'scipy', 'fastapi', 'sqlite3', 'tzdata', 'httpcore', 'idna'])
  const response = await archive
  if (!response.ok) throw new Error('The demo data could not be downloaded.')
  python.unpackArchive(await response.arrayBuffer(), 'zip', { extractDir: '/app' })
  python.runPython(`
import sys
sys.path.insert(0, '/app')
from backend.app.browser_runtime import browser_request, initialize_browser_database
`)
  return python
}

async function handle(message) {
  if (!engine) engine = initialize().catch(error => { engine = undefined; throw error })
  if (!storage) storage = loadStorage().catch(() => null)
  const [python, db] = await Promise.all([engine, storage])
  const previous = await readState(db)
  if (previous && previous.revision !== revision) {
    python.FS.writeFile(databaseFile, previous.file)
    revision = previous.revision
  } else if (!previous && revision === undefined) {
    const initializeDatabase = python.globals.get('initialize_browser_database')
    try { initializeDatabase() } finally { initializeDatabase.destroy() }
  }

  const request = python.globals.get('browser_request')
  let result
  try {
    result = JSON.parse(await request(JSON.stringify({
      path: message.path, method: message.method, body: message.body, session: previous?.session ?? null,
    })))
  } finally {
    request.destroy()
  }

  if (result.status < 400 && message.method !== 'GET') {
    const next = { file: python.FS.readFile(databaseFile), session: result.session, revision: crypto.randomUUID() }
    await saveState(db, next)
    revision = next.revision
  }
  return { status: result.status, payload: result.payload }
}

self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      const handleRequest = () => handle(data)
      const result = self.navigator.locks
        ? await self.navigator.locks.request(storageName, handleRequest)
        : await handleRequest()
      self.postMessage({ id: data.id, ...result })
    } catch (error) {
      console.error('FinPilot browser engine:', error)
      self.postMessage({ id: data.id, status: 503, payload: {
        detail: 'The browser simulator could not finish loading. Refresh the page and try again.',
      } })
    }
  })
}
