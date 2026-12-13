import { ChevronDown, Inbox, Mail, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ImportReplyDialog } from '../answer/ImportReplyDialog'
import { ImportClientEdits } from '../edit/ReviewChangesDialog'
import { ShareEditPanel } from '../edit/ShareEditPanel'
import { hasEditableContent } from '../../lib/editBuild'
import { menuPositionFor, type MenuPosition } from '../../lib/menuPosition'
import type { EditLinkRecord } from '../../lib/editTypes'
import type { Draft } from '../../lib/types'

type Panel = 'share' | 'changes' | 'answers'

/**
 * One Share button holds every step of the client round trip: send the link,
 * then import what came back. Each row says what it does, so the freelancer
 * does not have to guess which of the two codes belongs where.
 */
export function ClientMenu({
  draft,
  request,
  onRecord,
}: {
  draft: Draft
  request: string
  onRecord: (record: EditLinkRecord) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  // A code pasted into the wrong dialog moves to the right one with its text.
  const [carry, setCarry] = useState<{ panel: Panel; code: string } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [menuPos, setMenuPos] = useState<MenuPosition>()
  const canShare = hasEditableContent(draft)

  // The header nav scrolls on a narrow screen, which clips an absolute child.
  // A fixed menu below the button stays visible at every width.
  const toggleMenu = () => {
    const next = !menuOpen
    setMenuOpen(next)
    if (next) setMenuPos(menuPositionFor(buttonRef.current, 288))
  }

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const items = [
    {
      panel: 'share' as Panel,
      icon: Share2,
      label: 'Share the link',
      hint: canShare ? 'Send your client a link they can change.' : 'Nothing for the client to change yet.',
      disabled: !canShare,
    },
    {
      panel: 'answers' as Panel,
      icon: Mail,
      label: 'Import client answers',
      hint: 'Paste the code with their answers to your questions.',
      disabled: false,
    },
    {
      panel: 'changes' as Panel,
      icon: Inbox,
      label: 'Import client changes',
      hint: 'Paste the code with their changes to the brief text.',
      disabled: false,
    },
  ]

  const pick = (next: Panel) => {
    setMenuOpen(false)
    setPanel(next)
  }

  const handOver = (next: 'answers' | 'changes', code: string) => {
    setCarry({ panel: next, code })
    setPanel(next)
  }

  return (
    <>
      <div className="relative" ref={wrapRef}>
        <button
          ref={buttonRef}
          type="button"
          onClick={toggleMenu}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Send a link to your client, or import what they send back."
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-semibold text-paper transition-colors hover:bg-indigo"
        >
          <Share2 className="size-3.5" aria-hidden /> Share
          <ChevronDown className="size-3.5" aria-hidden />
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="Share and import"
            style={{ top: menuPos?.top, left: menuPos?.left }}
            className="fixed z-[60] w-72 overflow-hidden rounded-md border border-line bg-white py-1 shadow-md"
          >
            {items.map((item) => (
              <button
                key={item.panel}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => pick(item.panel)}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors hover:bg-mist disabled:cursor-not-allowed disabled:opacity-40"
              >
                <item.icon className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-ink">{item.label}</span>
                  <span className="mt-0.5 block text-[0.6875rem] leading-relaxed text-muted">{item.hint}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <ShareEditPanel
        draft={draft}
        request={request}
        onRecord={onRecord}
        hideTrigger
        open={panel === 'share'}
        onOpenChange={(next) => setPanel(next ? 'share' : null)}
      />
      <ImportReplyDialog
        hideTrigger
        open={panel === 'answers'}
        onOpenChange={(next) => setPanel(next ? 'answers' : null)}
        initialCode={carry?.panel === 'answers' ? carry.code : ''}
        onCodeTaken={() => setCarry(null)}
        onSwitch={(target, code) => handOver(target, code)}
      />
      <ImportClientEdits
        hideTrigger
        open={panel === 'changes'}
        onOpenChange={(next) => setPanel(next ? 'changes' : null)}
        initialCode={carry?.panel === 'changes' ? carry.code : ''}
        onCodeTaken={() => setCarry(null)}
        onSwitch={(target, code) => handOver(target, code)}
      />
    </>
  )
}
