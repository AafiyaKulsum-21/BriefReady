import { Plus, Trash2 } from 'lucide-react'

import { AutoTextarea, CopyButton } from '../Bits'
import { useToast } from '../Toast'
import { cx } from '../../lib/cx'
import { BULLET_LABEL } from '../../lib/format'
import type { Brief, BriefSection, Bullet, Status } from '../../lib/types'

const CHIP: Record<Status, string> = {
  confirmed: 'border-ok text-ok',
  unclear: 'border-warn text-warn-ink',
  missing: 'border-line-strong text-muted',
}

export function sectionText(section: BriefSection) {
  return [
    `## ${section.title}`,
    section.body,
    ...section.bullets.map((bullet) => `- ${bullet.text} [${BULLET_LABEL[bullet.status]}]`),
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function BriefEditor({ brief, onChange }: { brief: Brief; onChange: (brief: Brief) => void }) {
  const toast = useToast()

  const updateSection = (id: string, patch: Partial<BriefSection>) => {
    onChange({ ...brief, sections: brief.sections.map((section) => (section.id === id ? { ...section, ...patch } : section)) })
  }

  const updateBullet = (sectionId: string, bulletId: string, patch: Partial<Bullet>) => {
    const section = brief.sections.find((s) => s.id === sectionId)
    const current = section?.bullets.find((b) => b.id === bulletId)
    if (patch.status === 'confirmed' && current && current.status !== 'confirmed') {
      toast('Marked as confirmed. Make sure the client’s answer is recorded as the source before you send it.')
    }
    updateSection(sectionId, {
      bullets: (section?.bullets ?? []).map((bullet) => (bullet.id === bulletId ? { ...bullet, ...patch } : bullet)),
    })
  }

  const addBullet = (sectionId: string) => {
    const section = brief.sections.find((s) => s.id === sectionId)
    const bullet: Bullet = { id: `b_edit_${Date.now()}`, text: 'New item', status: 'missing' }
    updateSection(sectionId, { bullets: [...(section?.bullets ?? []), bullet] })
  }

  const removeBullet = (sectionId: string, bulletId: string) => {
    const section = brief.sections.find((s) => s.id === sectionId)
    updateSection(sectionId, { bullets: (section?.bullets ?? []).filter((bullet) => bullet.id !== bulletId) })
  }

  return (
    <div>
      <div className="border-y border-line py-5">
        <label className="block">
          <span className="text-[0.6875rem] font-semibold tracking-[0.14em] text-muted uppercase">Document title</span>
          <input
            value={brief.title}
            onChange={(event) => onChange({ ...brief, title: event.target.value })}
            className="mt-1.5 w-full rounded-sm border border-transparent bg-transparent px-0 py-0.5 font-display text-2xl font-medium tracking-[-0.03em] text-ink outline-none transition-colors hover:border-line focus-visible:border-line-strong sm:text-3xl"
            aria-label="Brief title"
          />
        </label>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Every field is editable. Status labels are for you; the client copy reads as normal prose with “To be confirmed” where
          a decision is missing.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] font-medium text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-ok" aria-hidden /> Confirmed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-warn" aria-hidden /> Unclear
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-line-strong" aria-hidden /> To be confirmed
          </span>
        </div>
      </div>

      <nav aria-label="Brief sections" className="no-scrollbar mt-4 flex gap-5 overflow-x-auto border-b border-line">
        {brief.sections.map((section) => (
          <a
            key={section.id}
            href={`#brief-${section.id}`}
            className="shrink-0 border-b-2 border-transparent py-2 text-xs font-medium whitespace-nowrap text-muted transition-colors hover:border-clay hover:text-ink"
          >
            {section.title}
          </a>
        ))}
      </nav>

      <div className="mt-2">
        {brief.sections.map((section, index) => (
          <section
            key={section.id}
            id={`brief-${section.id}`}
            className="scroll-mt-28 border-t border-line py-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-6 shrink-0 pt-1 font-display text-xs text-clay tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h2 className="font-display text-xl leading-tight font-medium tracking-[-0.02em] text-ink">{section.title}</h2>
              </div>
              <CopyButton text={sectionText(section)} label="Copy section" tone="quiet" icon={false} />
            </div>

            {section.body && (
              <AutoTextarea
                value={section.body}
                onChange={(value) => updateSection(section.id, { body: value })}
                aria-label={`${section.title} description`}
                className="mt-2 text-[0.875rem] leading-relaxed text-muted"
              />
            )}

            <ul className="mt-3 space-y-1">
              {section.bullets.map((bullet) => (
                <li
                  key={bullet.id}
                  className="group flex items-start gap-2 border-l-2 border-transparent py-1.5 pl-2 transition-colors hover:border-line-strong"
                >
                  <select
                    value={bullet.status}
                    onChange={(event) => updateBullet(section.id, bullet.id, { status: event.target.value as Status })}
                    aria-label="Item status"
                    className={cx(
                      'mt-0.5 h-6 shrink-0 cursor-pointer appearance-none border-l-2 bg-transparent pr-1 pl-2 text-[0.625rem] font-semibold tracking-[0.08em] uppercase outline-none',
                      CHIP[bullet.status],
                    )}
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="unclear">Unclear</option>
                    <option value="missing">To be confirmed</option>
                  </select>
                  <AutoTextarea
                    value={bullet.text}
                    onChange={(value) => updateBullet(section.id, bullet.id, { text: value })}
                    aria-label="Brief item"
                    className="min-w-0 flex-1 text-[0.875rem] leading-relaxed text-ink"
                  />
                  <button
                    type="button"
                    onClick={() => removeBullet(section.id, bullet.id)}
                    className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-sm text-muted/60 opacity-100 transition-opacity hover:bg-bad-soft hover:text-bad focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    <span className="sr-only">Remove item</span>
                  </button>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => addBullet(section.id)}
              className="mt-2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-clay transition-colors hover:bg-mist hover:text-clay-ink"
            >
              <Plus className="size-3.5" aria-hidden /> Add bullet
            </button>
          </section>
        ))}
      </div>
    </div>
  )
}
