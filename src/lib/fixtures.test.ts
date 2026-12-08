import { describe, expect, test } from 'bun:test'

import { analyzeRequest } from './analyze'
import { checkDraft } from './guard'

/**
 * Regression fixtures: requests the way clients actually send them — typos,
 * WhatsApp shorthand, half-decisions, contradictory budgets and deadlines.
 *
 * Every fixture must analyse without throwing, keep the fifteen-section shape,
 * keep every quote traceable to the request, and pass the assumption guard.
 */
const MESSY_REQUESTS = [
  'hey can u build me a site? like a simple one for my bakery. maybe 4-5 pages? want it to look nice. budget is tight lol',
  'Hi! We are a startup and we need a landing page. Copy is ready. Need it by end of month.',
  'Need a logo + brand kit. Premium feel, not too expensive. Colors: blue and gold. Also business cards.',
  'Instagram content for our cafe. 12 posts, 4 reels. We will provide photos. ASAP.',
  'Website redesign for a law firm. Current site is old. 8 pages. Contact forms and a team page. No online payments.',
  'I want an online store for my clothing brand. About 40 products. Payment via stripe. Need help with photography?',
  'Can you make a 60 second video for our saas product? We have a script. Deadline next Friday.',
  'Portfolio site for my photography. Minimal. I will send images. Maybe a blog later? Not sure.',
  'We need a pitch deck for investors. 12 slides. The data is in the attached doc.',
  'Build a web app for booking appointments. Users need accounts. Admin panel too.',
  'Our site is slow. Can you fix it? Budget flexible.',
  'Need copywriting for our homepage and about page. Tone: friendly, not corporate.',
  'Redesign my restaurant website. Mobile first. Add menu and reservations. Keep it cheap.',
  'I need 10 social posts and a landing page for a campaign launching in 3 weeks. Budget 500.',
  'make me a website like airbnb but for dogs',
  'Hi, we are looking for a partner for ongoing design work. Monthly retainer, 20 hours.',
  'Need a one-page site for my wedding photography. 3 package options. No payments.',
  'Website for a dentist. 6 pages. Book appointments online. We have photos and logo.',
  'Can you build a shopify store? Dropshipping. I want to start ASAP, budget 1000.',
  'Need a brand identity: logo, colors, fonts, social templates. Launch in 2 months.',
  'Rewrite our product descriptions for 25 SKUs. English. We will give the current ones.',
  'We need a landing page in Spanish and English. Deadline 15 March.',
  'New website for our gym. Class schedule, pricing, contact form. No ecommerce.',
  'I need a portfolio site with a blog. 5 pages. Want it to feel premium.',
  'Our agency needs a case study page template. 3 examples. Editable in Webflow?',
  'Need a quick fix: our contact form does not send emails. Urgent!!',
]

describe('messy real-world requests', () => {
  for (const [index, request] of MESSY_REQUESTS.entries()) {
    const label = `${String(index + 1).padStart(2, '0')} — ${request.slice(0, 44)}${request.length > 44 ? '…' : ''}`

    test(label, () => {
      const draft = analyzeRequest(request)

      expect(draft.analysis.items.length).toBeGreaterThan(0)
      expect(draft.brief.sections).toHaveLength(15)
      expect(draft.checklist.length).toBeGreaterThan(0)
      expect(draft.questions.length).toBeGreaterThan(0)

      for (const item of draft.analysis.items) {
        if (!item.quote) continue
        expect(item.quoteStart).toBeDefined()
        expect(item.quoteEnd).toBeDefined()
        expect(request.slice(item.quoteStart, item.quoteEnd)).toBe(item.quote)
      }

      const guard = checkDraft(draft, request)
      expect(guard.violations).toEqual([])
    })
  }
})
