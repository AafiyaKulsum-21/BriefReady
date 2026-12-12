import { SelectBox } from './SelectBox'

/** The reply link and reply code, both copied by hand. No share buttons. */
export function ReplyCodeCard({ link, code }: { link: string; code: string }) {
  const long = link.length > 2000

  return (
    <div className="rounded-lg border border-line bg-white p-5 shadow-sm sm:p-6">
      <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-clay uppercase">Your reply is ready</p>
      <h2 className="mt-1 font-display text-xl font-medium text-ink">Send this back to your freelancer</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        Use the same chat or email you got this link from. The link is easiest. If the message app breaks it, send the code
        instead.
      </p>

      <div className="mt-4 space-y-4">
        <SelectBox label="Reply link" value={link} rows={4} />
        <SelectBox label="Reply code" value={code} rows={4} />
      </div>

      {long && (
        <p className="mt-3 border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink">
          This link is long, so some chat apps may cut it. The reply code is safer to send.
        </p>
      )}
    </div>
  )
}
