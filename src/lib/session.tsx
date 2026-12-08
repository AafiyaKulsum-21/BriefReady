import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import type { Draft, SavedBrief, Session } from './types'

const KEY = 'briefready:v1'
const HISTORY_KEY = 'briefready:history:v1'
const MAX_HISTORY = 30

type Store = {
  session: Session | null
  history: SavedBrief[]
  savedAt: string
  start: (request: string) => void
  setDraft: (draft: Draft) => void
  updateDraft: (fn: (draft: Draft) => Draft) => void
  openSaved: (id: string) => void
  reset: () => void
}

const StoreContext = createContext<Store | null>(null)

function newId() {
  try {
    return crypto.randomUUID()
  } catch {
    return `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  }
}

function load(): Session | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Session>
    if (!parsed || typeof parsed.request !== 'string') return null
    const session: Session = {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : parsed.analyzedAt || newId(),
      request: parsed.request,
      analyzedAt: typeof parsed.analyzedAt === 'string' ? parsed.analyzedAt : '',
      draft: parsed.draft ?? null,
    }
    localStorage.setItem(KEY, JSON.stringify(session))
    return session
  } catch {
    return null
  }
}

function loadHistory(): SavedBrief[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (entry): entry is SavedBrief =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as SavedBrief).id === 'string' &&
          typeof (entry as SavedBrief).request === 'string' &&
          Boolean((entry as SavedBrief).draft),
      )
      .map(
        (entry): SavedBrief => ({
          ...entry,
          savedAt: typeof entry.savedAt === 'string' ? entry.savedAt : entry.analyzedAt,
          analyzedAt: typeof entry.analyzedAt === 'string' ? entry.analyzedAt : '',
        }),
      )
      .slice(0, MAX_HISTORY)
  } catch {
    return []
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(load)
  const [history, setHistory] = useState<SavedBrief[]>(loadHistory)
  const [savedAt, setSavedAt] = useState('')

  useEffect(() => {
    try {
      if (session) localStorage.setItem(KEY, JSON.stringify(session))
      else localStorage.removeItem(KEY)
    } catch {
      /* storage blocked or full: keep working in memory */
    }

    if (!session?.draft) return
    const draft = session.draft
    const entry: SavedBrief = {
      id: session.id,
      request: session.request,
      analyzedAt: session.analyzedAt || new Date().toISOString(),
      savedAt: new Date().toISOString(),
      draft,
    }
    setHistory((previous) => {
      const next = [entry, ...previous.filter((item) => item.id !== entry.id)].slice(0, MAX_HISTORY)
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
      } catch {
        /* keep the in-memory list even if storage is full */
      }
      return next
    })
  }, [session])

  const start = useCallback((request: string) => {
    setSavedAt('')
    setSession({ id: newId(), request, analyzedAt: '', draft: null })
  }, [])

  const setDraft = useCallback((draft: Draft) => {
    setSavedAt(new Date().toISOString())
    setSession((s) => (s ? { ...s, analyzedAt: new Date().toISOString(), draft } : s))
  }, [])

  const updateDraft = useCallback((fn: (draft: Draft) => Draft) => {
    setSavedAt(new Date().toISOString())
    setSession((s) => (s && s.draft ? { ...s, analyzedAt: s.analyzedAt || new Date().toISOString(), draft: fn(s.draft) } : s))
  }, [])

  const openSaved = useCallback(
    (id: string) => {
      const entry = history.find((item) => item.id === id)
      if (!entry) return
      setSavedAt(entry.savedAt)
      setSession({
        id: entry.id,
        request: entry.request,
        analyzedAt: entry.analyzedAt,
        draft: entry.draft,
      })
    },
    [history],
  )

  const reset = useCallback(() => {
    setSavedAt('')
    setSession(null)
  }, [])

  const value = useMemo(
    () => ({ session, history, savedAt, start, setDraft, updateDraft, openSaved, reset }),
    [session, history, savedAt, start, setDraft, updateDraft, openSaved, reset],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside StoreProvider')
  return store
}
