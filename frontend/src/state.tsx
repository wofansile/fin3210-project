import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, BROWSER_DEMO } from './api'
import { translator, type Tr } from './i18n'
import type { Lang, Market, Preferences, Profile, Theme } from './types'

const PREF_KEY = 'finpilot.preferences'
const RESET_KEY = 'finpilot.reset'
function clearAppStorage(storage: Storage) {
  if (!BROWSER_DEMO) {
    storage.clear()
    return
  }
  for (let index = storage.length - 1; index >= 0; index--) {
    const key = storage.key(index)
    if (key?.startsWith('finpilot.')) storage.removeItem(key)
  }
}

function returnToWelcome() {
  window.location.replace(BROWSER_DEMO ? new URL('.', window.location.href).href : '/')
}

const defaults: Preferences = { language: 'en', theme: 'light' }
function readPreferences(): Preferences {
  try {
    const data = JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}')
    return { language: data.language === 'zh' ? 'zh' : 'en', theme: data.theme === 'dark' ? 'dark' : 'light' }
  } catch { return defaults }
}

type SessionState = {
  profile: Profile | null
  loading: boolean
  connectionError: string | null
  market: Market | null
  lang: Lang
  theme: Theme
  t: Tr
  refresh: () => Promise<Profile | null>
  authenticate: (mode: string, body?: unknown) => Promise<void>
  signOut: () => Promise<void>
  reset: () => Promise<void>
  setLang: (lang: Lang) => void
  toggleTheme: () => void
}
const Context = createContext<SessionState | null>(null)
export const useFin = () => {
  const ctx = useContext(Context)
  if (!ctx) throw new Error('Session provider missing')
  return ctx
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(readPreferences)
  const prefState = useRef(prefs)
  const pendingPreference = useRef(Promise.resolve())
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [market, setMarket] = useState<Market | null>(null)
  const [connectionError, setConnectionError] = useState<string | null>(null)

  const applyPreferences = useCallback((next: Preferences, persist = true) => {
    prefState.current = next
    setPrefs(next)
    if (persist) localStorage.setItem(PREF_KEY, JSON.stringify(next))
  }, [])
  useEffect(() => {
    document.documentElement.lang = prefs.language === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.dataset.theme = prefs.theme
  }, [prefs])

  const refresh = useCallback(async () => {
    const updated = await api<Profile | { user: null }>('/profile')
    const next = updated.user ? updated as Profile : null
    setProfile(next)
    setConnectionError(null)
    return next
  }, [])

  useEffect(() => {
    refresh().then(data => { if (data) applyPreferences(data.preferences) })
      .catch(() => setConnectionError('connection')).finally(() => setLoading(false))
    api<Market>('/market/status').then(setMarket).catch(() => {})
    const crossTab = (event: StorageEvent) => {
      if (event.key === RESET_KEY && event.newValue) {
        clearAppStorage(sessionStorage)
        applyPreferences(defaults, false)
        setProfile(null)
        returnToWelcome()
      }
    }
    window.addEventListener('storage', crossTab)
    return () => window.removeEventListener('storage', crossTab)
  }, [refresh, applyPreferences])

  async function authenticate(mode: string, body?: unknown) {
    await api('/auth/' + mode, { method: 'POST', body })
    if (mode !== 'login') {
      await api('/profile/preferences', { method: 'PUT', body: prefState.current })
    }
    const updated = await refresh()
    if (updated) applyPreferences(updated.preferences)
  }

  function changePrefs(next: Preferences) {
    applyPreferences(next)
    if (profile) {
      pendingPreference.current = pendingPreference.current.catch(() => {}).then(async () => {
        await api('/profile/preferences', { method: 'PUT', body: next })
      }).catch(() => {})
    }
  }
  async function signOut() {
    await pendingPreference.current
    await api('/auth/logout', { method: 'POST' })
    setProfile(null)
  }
  async function reset() {
    await pendingPreference.current
    await api('/settings/reset-all', { method: 'POST' })
    clearAppStorage(localStorage)
    clearAppStorage(sessionStorage)
    localStorage.setItem(RESET_KEY, Date.now().toString())
    localStorage.removeItem(RESET_KEY)
    setProfile(null)
    applyPreferences(defaults, false)
    returnToWelcome()
  }

  const context = { profile, loading, connectionError, market, lang: prefs.language, theme: prefs.theme,
    t: translator(prefs.language), refresh, authenticate, signOut, reset,
    setLang: (language: Lang) => changePrefs({ ...prefState.current, language }),
    toggleTheme: () => changePrefs({ ...prefState.current, theme: prefState.current.theme === 'light' ? 'dark' : 'light' }),
  }
  return <Context.Provider value={context}>{children}</Context.Provider>
}
