import { MotionConfig } from 'motion/react'
import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router'

import { Container } from './components/Bits'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { ToastProvider } from './components/Toast'
import { StoreProvider } from './lib/session'
import { Home } from './pages/Home'

// The results screen carries the editor, the checklist and the PDF writer, so it
// loads on demand instead of on the landing page.
const BriefPage = lazy(() => import('./pages/Brief').then((module) => ({ default: module.BriefPage })))

const TITLES: Record<string, string> = {
  '/': 'BriefReady | Turn a client message into a working brief',
  '/brief': 'Draft brief | BriefReady',
}

function ScrollManager() {
  const { pathname, hash } = useLocation()

  useEffect(() => {
    document.title = TITLES[pathname] ?? 'BriefReady'
    if (hash) {
      const element = document.getElementById(hash.slice(1))
      if (element) {
        window.setTimeout(() => element.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
        return
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname, hash])

  return null
}

function NotFound() {
  return (
    <Container className="py-24 text-center">
      <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">404</p>
      <h1 className="mt-3 font-display text-3xl font-medium tracking-[-0.03em] text-ink">That page is not part of the brief.</h1>
      <p className="mt-2 text-sm text-muted">Head back and paste a client request instead.</p>
      <Link
        to="/"
        className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-ink px-5 text-sm font-semibold text-paper hover:bg-indigo"
      >
        Back to BriefReady
      </Link>
    </Container>
  )
}

function Pages() {
  const location = useLocation()
  return (
    <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
      <Routes location={location}>
        <Route index element={<Home />} />
        <Route
          path="brief"
          element={
            <Suspense
              fallback={
                <Container className="py-20 text-center">
                  <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Loading</p>
                  <p className="mt-2 font-display text-xl text-ink">Opening the brief editor…</p>
                </Container>
              }
            >
              <BriefPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </main>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <StoreProvider>
          <ToastProvider>
            <ScrollManager />
            <div className="flex min-h-svh flex-col">
              <Header />
              <Pages />
              <Footer />
            </div>
          </ToastProvider>
        </StoreProvider>
      </MotionConfig>
    </BrowserRouter>
  )
}
