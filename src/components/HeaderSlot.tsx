import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type Slot = { actions: ReactNode; setActions: (node: ReactNode) => void }

const HeaderActionsContext = createContext<Slot>({ actions: null, setActions: () => {} })

/**
 * The top header is shared by every page, so the brief page pushes its own
 * buttons into it instead of rendering a second toolbar. Only one page is on
 * screen at a time, which is why a single slot is enough.
 */
export function HeaderActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<ReactNode>(null)
  return <HeaderActionsContext.Provider value={{ actions, setActions }}>{children}</HeaderActionsContext.Provider>
}

export function useHeaderActions(): ReactNode {
  return useContext(HeaderActionsContext).actions
}

export function HeaderSlot({ children }: { children: ReactNode }) {
  const { setActions } = useContext(HeaderActionsContext)

  useEffect(() => {
    setActions(children)
  }, [children, setActions])

  useEffect(() => () => setActions(null), [setActions])

  return null
}
