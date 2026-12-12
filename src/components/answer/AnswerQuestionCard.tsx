import { Pill } from '../Bits'
import { MAX_ANSWER_LENGTH, type AnswerPriority, type AnswerQuestion } from '../../lib/answerTypes'

const PRIORITY_LABEL: Record<AnswerPriority, string> = {
  critical: 'Needed for the quote',
  important: 'Helpful',
  nice: 'Optional',
}

const PRIORITY_TONE: Record<AnswerPriority, 'high' | 'medium' | 'low'> = {
  critical: 'high',
  important: 'medium',
  nice: 'low',
}

/** One question on the client page: a plain question, a reason, and a field. */
export function AnswerQuestionCard({
  question,
  index,
  answer,
  unsure,
  onChange,
  onUnsure,
}: {
  question: AnswerQuestion
  index: number
  answer: string
  unsure: boolean
  onChange: (value: string) => void
  onUnsure: (value: boolean) => void
}) {
  const labelId = `answer-label-${question.id}`
  const whyId = `answer-why-${question.id}`

  return (
    <article className="rounded-lg border border-line bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-display text-xs text-clay tabular-nums">{String(index + 1).padStart(2, '0')}</span>
        <Pill tone={PRIORITY_TONE[question.p]}>{PRIORITY_LABEL[question.p]}</Pill>
        {unsure && <Pill tone="tbc">Not sure yet</Pill>}
      </div>

      <h2 id={labelId} className="mt-3 font-display text-lg leading-snug font-medium tracking-[-0.015em] text-ink sm:text-xl">
        {question.q}
      </h2>
      <p id={whyId} className="mt-1.5 text-sm leading-relaxed text-muted">
        <span className="font-semibold text-ink">Why we ask: </span>
        {question.why}
      </p>

      {unsure ? (
        <div className="mt-4 rounded-md border border-line bg-paper px-3 py-3">
          <p className="text-sm leading-relaxed text-muted">
            You marked this as not sure yet. Your freelancer will see that you were asked and can help you decide.
          </p>
          <button
            type="button"
            onClick={() => onUnsure(false)}
            className="mt-2 inline-flex min-h-11 items-center rounded-md px-1 text-sm font-semibold text-clay-ink underline decoration-clay/40 underline-offset-4 hover:text-ink"
          >
            Answer this instead
          </button>
        </div>
      ) : (
        <>
          <label htmlFor={`answer-field-${question.id}`} className="sr-only">
            {question.q}
          </label>
          <textarea
            id={`answer-field-${question.id}`}
            aria-labelledby={labelId}
            aria-describedby={whyId}
            value={answer}
            maxLength={MAX_ANSWER_LENGTH}
            onChange={(event) => onChange(event.target.value)}
            rows={3}
            placeholder="Type your answer here"
            className="mt-4 w-full resize-y rounded-md border border-line bg-paper px-3 py-2.5 text-sm leading-relaxed text-ink outline-none focus-visible:border-clay"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[0.6875rem] text-muted tabular-nums">
              {answer.length} / {MAX_ANSWER_LENGTH} characters
            </p>
            <button
              type="button"
              onClick={() => onUnsure(true)}
              className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-muted transition-colors hover:text-ink"
            >
              Not sure yet
            </button>
          </div>
        </>
      )}
    </article>
  )
}
