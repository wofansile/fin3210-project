const SESSION_MARKER = 'finpilot.browser-guest'
type Result = { status: number; payload: unknown }
type MarketResponse = { end?: string | null; stale?: boolean }

let worker: Worker | undefined
let number = 0
const waiting = new Map<number, (result: Result) => void>()

function browserWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./browser-worker.js', import.meta.url))
  worker.onmessage = ({ data }: MessageEvent<{ id: number } & Result>) => {
    const finish = waiting.get(data.id)
    if (finish) finish(data)
  }
  worker.onerror = () => {
    for (const finish of waiting.values()) {
      finish({ status: 503, payload: { detail: 'The browser simulator could not start. Refresh and try again.' } })
    }
    worker?.terminate()
    worker = undefined
  }
  return worker
}

export async function browserApi(path: string, method: string, body: string | undefined, signal?: AbortSignal): Promise<Result> {
  if (path === '/profile' && method === 'GET' && !localStorage.getItem(SESSION_MARKER)) {
    return { status: 200, payload: { user: null } }
  }
  if (path === '/market/status' && method === 'GET') {
    const response = await fetch(new URL(`runtime/market-${import.meta.env.VITE_FINPILOT_DATA_REVISION}.json`, document.baseURI), { signal })
    if (!response.ok) return { status: response.status, payload: null }
    const payload = await response.json() as MarketResponse
    payload.stale = !payload.end || Date.now() - Date.parse(payload.end) > 7 * 86400 * 1000
    return { status: 200, payload }
  }

  return new Promise((resolve, reject) => {
    const id = ++number
    const timeout = window.setTimeout(() => abort(new Error('The simulator is taking too long. Please retry.')), 90000)
    const forget = () => {
      window.clearTimeout(timeout)
      signal?.removeEventListener('abort', cancel)
      waiting.delete(id)
    }
    const abort = (reason: unknown) => { forget(); reject(reason) }
    const cancel = () => abort(signal?.reason)
    if (signal?.aborted) { cancel(); return }
    signal?.addEventListener('abort', cancel, { once: true })
    waiting.set(id, result => {
      forget()
      if (result.status < 400 && path === '/auth/guest') localStorage.setItem(SESSION_MARKER, '1')
      if (result.status < 400 && (path === '/auth/logout' || path === '/settings/reset-all')) {
        localStorage.removeItem(SESSION_MARKER)
      }
      resolve(result)
    })
    try {
      browserWorker().postMessage({ id, path, method, body: body ?? null })
    } catch (error) { abort(error) }
  })
}
