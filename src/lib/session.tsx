import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import {
  emptyTemplateStore,
  mergeTemplateImport,
  readTemplateStore,
  templateId,
  type ImportMode,
} from './customTemplates'
import type { CustomDecisionTemplate, CustomTemplateStore, Draft, SavedBrief, Session } from './types'

const KEY = 'briefready:v1'
const HISTORY_KEY = 'briefready:history:v1'
const TEMPLATES_KEY = 'briefready:templates:v1'
const MAX_HISTORY = 30

/** The editable fields of a check. The id and order are assigned by the store. */
export type TemplateDraft = Omit<CustomDecisionTemplate, 'id' | 'createdOrder'> & { id?: string }

function loadTemplates(): { store: CustomTemplateStore; notice: string } {
  try {
    return readTemplateStore(localStorage.getItem(TEMPLATES_KEY))
  } catch {
    return { store: emptyTemplateStore(), notice: '' }
  }
}

type Store = {
  session: Session | null
  history: SavedBrief[]
  savedAt: string
  start: (request: string) => void
  setDraft: (draft: Draft) => void
  updateDraft: (fn: (draft: Draft) => Draft) => void
  openSaved: (id: string) => void
  reset: () => void
  /** The freelancer's own checks. Global to this browser, not tied to a brief. */
  templates: CustomDecisionTemplate[]
  templatesNotice: string
  saveTemplate: (draft: TemplateDraft) => void
  toggleTemplate: (id: string) => void
  deleteTemplate: (id: string) => void
  undoDeleteTemplate: () => void
  canUndoTemplateDelete: boolean
  importTemplates: (incoming: readonly CustomDecisionTemplate[], mode: ImportMode) => { added: number; skipped: number; replaced: number }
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
  const [initialTemplates] = useState(loadTemplates)
  const [templateStore, setTemplateStore] = useState<CustomTemplateStore>(initialTemplates.store)
  const [templatesNotice, setTemplatesNotice] = useState(initialTemplates.notice)
  const [lastDeleted, setLastDeleted] = useState<{ template: CustomDecisionTemplate; index: number } | null>(null)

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

  // Custom checks are written only when they change, and a browser that cannot
  // store them still works for the session.
  const templatesReady = useRef(false)
  useEffect(() => {
    if (!templatesReady.current) {
      templatesReady.current = true
      return
    }
    try {
      localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templateStore))
      setTemplatesNotice('')
    } catch {
      setTemplatesNotice('This browser will not save your checks. They will work in this session only.')
    }
  }, [templateStore])

  // Another tab may have saved a newer list. Adopt it when this tab is focused,
  // so a stale tab cannot quietly overwrite newer checks.
  useEffect(() => {
    const onFocus = () => {
      const next = loadTemplates()
      if (JSON.stringify(next.store) !== JSON.stringify(templateStore)) setTemplateStore(next.store)
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [templateStore])

  const saveTemplate = useCallback((draft: TemplateDraft) => {
    setTemplateStore((current) => {
      if (draft.id) {
        const existing = current.templates.find((template) => template.id === draft.id)
        if (!existing) return current
        return {
          ...current,
          templates: current.templates.map((template) =>
            template.id === draft.id
              ? {
                  ...template,
                  projectType: draft.projectType,
                  title: draft.title,
                  category: draft.category,
                  priority: draft.priority,
                  keywords: [...draft.keywords],
                  whyItMatters: draft.whyItMatters,
                  defaultQuestion: draft.defaultQuestion,
                  enabled: draft.enabled,
                }
              : template,
          ),
        }
      }
      const order = current.nextOrder
      const template: CustomDecisionTemplate = {
        ...draft,
        id: templateId(draft.projectType, order),
        keywords: [...draft.keywords],
        createdOrder: order,
      }
      return { version: 1, nextOrder: order + 1, templates: [...current.templates, template] }
    })
  }, [])

  const toggleTemplate = useCallback((id: string) => {
    setTemplateStore((current) => ({
      ...current,
      templates: current.templates.map((template) =>
        template.id === id ? { ...template, enabled: !template.enabled } : template,
      ),
    }))
  }, [])

  const deleteTemplate = useCallback(
    (id: string) => {
      const index = templateStore.templates.findIndex((template) => template.id === id)
      if (index === -1) return
      setLastDeleted({ template: templateStore.templates[index], index })
      setTemplateStore((current) => ({
        ...current,
        templates: current.templates.filter((template) => template.id !== id),
      }))
    },
    [templateStore],
  )

  const undoDeleteTemplate = useCallback(() => {
    if (!lastDeleted) return
    const { template, index } = lastDeleted
    setTemplateStore((current) => {
      if (current.templates.some((entry) => entry.id === template.id)) return current
      const templates = [...current.templates]
      templates.splice(Math.min(index, templates.length), 0, template)
      return { ...current, templates }
    })
    setLastDeleted(null)
  }, [lastDeleted])

  const importTemplates = useCallback(
    (incoming: readonly CustomDecisionTemplate[], mode: ImportMode) => {
      const result = mergeTemplateImport(templateStore.templates, incoming, mode, templateStore.nextOrder)
      setTemplateStore({ version: 1, nextOrder: result.nextOrder, templates: result.templates })
      return { added: result.added, skipped: result.skipped, replaced: result.replaced }
    },
    [templateStore],
  )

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
    () => ({
      session,
      history,
      savedAt,
      start,
      setDraft,
      updateDraft,
      openSaved,
      reset,
      templates: [...templateStore.templates],
      templatesNotice,
      saveTemplate,
      toggleTemplate,
      deleteTemplate,
      undoDeleteTemplate,
      canUndoTemplateDelete: lastDeleted !== null,
      importTemplates,
    }),
    [
      session,
      history,
      savedAt,
      start,
      setDraft,
      updateDraft,
      openSaved,
      reset,
      templateStore,
      templatesNotice,
      saveTemplate,
      toggleTemplate,
      deleteTemplate,
      undoDeleteTemplate,
      lastDeleted,
      importTemplates,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside StoreProvider')
  return store
}
