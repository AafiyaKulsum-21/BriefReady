// Bun preload for the component tests: a DOM for the pages and dialogs.
// The engine tests in src/lib do not use it, but they see the same globals.
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register({ url: 'http://127.0.0.1:5345/' })

// React 19 reads this flag to decide whether `act` is in play.
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// happy-dom's Web Animations implementation rejects when an animation is
// cancelled on unmount, which sample tests see as an unhandled AbortError.
// Motion falls back to its own JS animation when `animate` is absent.
Element.prototype.animate = undefined as unknown as typeof Element.prototype.animate
