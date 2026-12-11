export const BROWSER_DEMO = import.meta.env.MODE === "browser-demo"

type Options = { method?: string; body?: unknown; signal?: AbortSignal }
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST')
  const body = options.body === undefined ? undefined : JSON.stringify(options.body)
  let status: number
  let payload
  if (BROWSER_DEMO) {
    const { browserApi } = await import('./browser-api')
    const local = await browserApi(path, method, body, options.signal)
    status = local.status
    payload = local.payload
  } else {
    const timeout = AbortSignal.timeout(18000)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    const response = await fetch('/api' + path, {
      method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body, credentials: 'same-origin', signal,
    })
    status = response.status
    payload = await response.json().catch(() => null)
  }
  if (status >= 400) {
    const error = payload as { detail?: string; fields?: { field: string; message: string }[] } | null
    const fields = error?.fields?.filter(field => field.field)
      .map(field => field.field.replace(/^investment\./, '') + ' ' + field.message)
    throw new ApiError(status, (fields?.join(' · ') || error?.detail) ?? 'FinPilot could not complete the request.')
  }
  if (payload === null) throw new ApiError(status, 'FinPilot could not reach the local service.')
  return payload as T
}
