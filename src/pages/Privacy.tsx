import { Container } from '../components/Bits'
import { TelemetryToggle } from '../components/TelemetryToggle'

/**
 * A plain-language page for the one thing this app records. It is short on
 * purpose: a trust page that is hard to read is not a trust page.
 */
export function Privacy() {
  return (
    <Container className="max-w-3xl py-12 sm:py-16">
      <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Privacy</p>
      <h1 className="mt-3 font-display text-[clamp(2rem,4vw,3rem)] leading-[1.04] font-medium tracking-[-0.035em] text-ink">
        Your client’s words are not our data.
      </h1>
      <p className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-muted">
        BriefReady has no account, no cookies and no advertising. The brief is built and saved in your browser. This page
        lists everything else that is counted.
      </p>

      <div className="mt-10 grid gap-8">
        <section>
          <h2 className="font-display text-xl font-medium text-ink">What is counted</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-relaxed text-ink">
            <li>• A page view when you open a page.</li>
            <li>• That a brief was built, and whether the request was short, medium or long.</li>
            <li>• That a client link was created.</li>
            <li>• That a client sent answers back.</li>
            <li>• A short error message when the app crashes, so it can be fixed.</li>
          </ul>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Each count carries the page name and the time. Nothing links two visits to the same person. There is no
            cookie, no device fingerprint and no IP address in the record. One line per count goes to this site’s host
            log. The host keeps its logs for a short time, then deletes them.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-medium text-ink">What is never stored</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            The request you paste and the client’s answers go to this site’s own function, which runs the same rules in
            under a second. It does not write them to a database, a log or a backup. Your name, your email and the text
            of any file are never sent at all. The finished brief stays in this browser.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-medium text-ink">Error reports</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            When the app fails, it sends the error name and message, with email addresses, links, paths and long numbers
            removed. The same error is sent once per visit.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-medium text-ink">Turn it off</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            This switch stops every count in this browser. It is remembered on this device only.
          </p>
          <div className="mt-3">
            <TelemetryToggle />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            A browser set to “Do Not Track”, or one that sends Global Privacy Control, is off by default. Adding
            <code className="mx-1 rounded-xs bg-mist px-1 py-0.5 text-[0.6875rem]">?no-track</code> to a link also turns
            the counts off for that browser.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-medium text-ink">Where drafts live</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            Drafts and saved briefs stay in this browser’s storage. Clearing site data deletes them. No backup is kept
            anywhere else.
          </p>
        </section>
      </div>
    </Container>
  )
}
