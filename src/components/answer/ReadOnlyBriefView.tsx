import type { ReadOnlyBrief } from '../../lib/answerTypes'

/** The client-facing brief. Text only: no inputs, no readiness numbers, no notes. */
export function ReadOnlyBriefView({ data }: { data: ReadOnlyBrief }) {
  return (
    <div className="rounded-lg border border-line bg-white p-5 shadow-sm sm:p-7">
      <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-clay uppercase">Read only</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        This is the working brief your freelancer built from your message. It is shown for reference and cannot be edited here.
      </p>

      <div className="mt-5 space-y-6">
        {data.sections.map((section) => (
          <section key={section.title} className="border-t border-line pt-4">
            <h3 className="font-display text-lg leading-snug font-medium text-ink">{section.title}</h3>
            {section.body && <p className="mt-1.5 text-sm leading-relaxed text-muted">{section.body}</p>}
            {section.bullets.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {section.bullets.map((bullet, index) => (
                  <li key={`${section.title}-${index}`} className="flex gap-2 text-sm leading-relaxed text-ink">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-clay" />
                    <span className="min-w-0">{bullet}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {data.deliverables.length > 0 && (
        <section className="mt-6 border-t border-line pt-4">
          <h3 className="font-display text-lg font-medium text-ink">Deliverables</h3>
          <ul className="mt-2 space-y-1.5">
            {data.deliverables.map((item, index) => (
              <li key={`${item}-${index}`} className="flex gap-2 text-sm leading-relaxed text-ink">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-ink/40" />
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
