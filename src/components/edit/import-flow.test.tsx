import { afterEach, describe, expect, test } from 'bun:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { analyzeRequest } from '../../lib/analyze'
import { encodeReply } from '../../lib/answerCodec'
import { buildEditPayload } from '../../lib/editBuild'
import { encodeReturn, snapshotOf } from '../../lib/editCodec'
import { StoreProvider, useStore } from '../../lib/session'
import type { Draft } from '../../lib/types'
import { ToastProvider } from '../Toast'
import { ImportClientEdits } from './ReviewChangesDialog'

const REQUEST =
  'Hi, we need a website for our bakery. Budget is £3,000. Launch by 1 March. We have a logo and some photos.'

const SESSION_KEY = 'briefready:v1'

/** The store reads the saved session once, so the brief is seeded first. */
function seed(draft: Draft, request: string) {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ id: 'brief_test', request, analyzedAt: new Date().toISOString(), draft }),
  )
}

/** Reads the live draft from the same store the dialog writes to. */
function Answered() {
  const { session } = useStore()
  const answered = session?.draft?.questions.filter((question) => question.answered).length ?? 0
  return <p data-testid="answered">{answered}</p>
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('import client changes', () => {
  test('a pasted change code is reviewed and then changes the brief', async () => {
    const base = analyzeRequest(REQUEST)
    const payload = buildEditPayload({
      draft: base,
      request: REQUEST,
      options: {
        kinds: ['decision', 'gap', 'section', 'date', 'note'],
        includeRequest: true,
        greeting: 'Please review this brief.',
        now: 1_800_000_000_000,
      },
    })

    // The client answers one open decision.
    expect(payload.d.length).toBeGreaterThan(0)
    const decision = payload.d[0]
    const code = encodeReturn({
      v: 1,
      k: 'return',
      b: payload.b,
      ch: [{ id: decision.id, kind: 'decision', from: '', to: 'My husband owns the domain.' }],
      c: 1_800_000_100,
    })

    const draft: Draft = {
      ...base,
      editLinks: [{ b: payload.b, createdAt: Math.floor(payload.c), snapshot: snapshotOf(payload) }],
    }
    seed(draft, REQUEST)

    render(
      <ToastProvider>
        <StoreProvider>
          <Answered />
          <ImportClientEdits hideTrigger open />
        </StoreProvider>
      </ToastProvider>,
    )

    expect(screen.getByTestId('answered').textContent).toBe('0')

    fireEvent.change(screen.getByLabelText(/Paste the client.s change code/i), { target: { value: code } })
    fireEvent.click(screen.getByRole('button', { name: /^Review changes$/i }))

    await waitFor(() => expect(screen.getByText(/1 change from your client/i)).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: /^Accept all clean changes$/i }))
    fireEvent.click(screen.getByRole('button', { name: /^Apply accepted changes$/i }))

    await waitFor(() => expect(screen.getByTestId('answered').textContent).toBe('1'))
    // The dialog line and the toast both confirm the import.
    expect(screen.getAllByText(/change applied/i).length).toBeGreaterThan(0)
  })

  test('an answers code names the right dialog instead of a decode error', async () => {
    const base = analyzeRequest(REQUEST)
    const payload = buildEditPayload({
      draft: base,
      request: REQUEST,
      options: { kinds: ['decision'], includeRequest: false, now: 1_800_000_000_000 },
    })
    seed({ ...base, editLinks: [] }, REQUEST)

    // A real answers code, pasted into the changes dialog.
    const wrongCode = encodeReply({
      v: 1,
      k: 'reply',
      h: payload.b,
      a: { i1: 'Launch with the home and order pages.' },
      c: 1_800_000_100,
    })

    render(
      <ToastProvider>
        <StoreProvider>
          <ImportClientEdits hideTrigger open />
        </StoreProvider>
      </ToastProvider>,
    )

    fireEvent.change(screen.getByLabelText(/Paste the client.s change code/i), { target: { value: wrongCode } })
    fireEvent.click(screen.getByRole('button', { name: /^Review changes$/i }))

    await waitFor(() => expect(screen.getByText(/client answers code, not a changes code/i)).toBeTruthy())
    expect(screen.getByRole('button', { name: /^Open Import client answers$/i })).toBeTruthy()
    expect(payload.b).toBeTruthy()
  })
})
