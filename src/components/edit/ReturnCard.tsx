import { SelectBox } from '../answer/SelectBox'

/** The return link and return code, both copied by hand. */
export function ReturnCard({
  link,
  code,
  empty,
  onKeepEditing,
}: {
  link: string
  code: string
  empty: boolean
  onKeepEditing: () => void
}) {
  return (
    <div id="client-return" className="mt-6 scroll-mt-6 rounded-lg border border-line bg-white p-5 shadow-sm sm:p-6">
      <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-clay uppercase">Your edits are ready</p>
      <h2 className="mt-1 font-display text-xl font-medium text-ink">Send this back to your freelancer</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        {empty
          ? 'No changes this time. You can still send it to confirm everything looks right.'
          : 'Send this link or code back to your freelancer in the same chat or email you got this from.'}
      </p>

      <div className="mt-4 space-y-4">
        <SelectBox label="Return link" value={link} rows={4} code />
        <SelectBox label="Return code" value={code} rows={4} code />
      </div>

      <button
        type="button"
        onClick={onKeepEditing}
        className="mt-4 inline-flex min-h-11 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
      >
        Keep editing
      </button>
    </div>
  )
}
