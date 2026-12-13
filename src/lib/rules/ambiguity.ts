/**
 * Vague wording: the words that cannot be turned into scope without a client
 * answer ("modern", "premium", "ASAP"). Each rule carries the reason and the
 * question, so the card is ready to show.
 */
import type { ExtractedItem, Priority } from '../types'

export type AmbiguityRule = {
  title: string
  re: RegExp
  text: (term: string) => string
  why: string
  question: string
  category: string
  priority: Priority
  skip?: () => boolean
}

export function ambiguityRules(text: string, items: ExtractedItem[]): AmbiguityRule[] {
  return [
      {
        title: 'Visual direction',
        re: /\b(modern|sleek|stylish|elegant|clean|minimal|simple|creative|unique|eye-catching|attractive|cool|nice|beautiful|polished|fresh|trendy|stunning|fancy|make it pop|make it look good|looks? good)\b/i,
        text: (term) => `The client asked for a “${term}” look without defining the visual style.`,
        why: 'Words like this can mean minimal, bold, dark, playful, corporate or luxury. Without references, any direction is a guess.',
        question: 'Could you share 2–3 websites whose look and feel you like, and describe what that look means to you?',
        category: 'Design direction',
        priority: 'high',
      },
      {
        title: 'Quality expectations',
        re: /\b(premium|luxury|high[- ]end|high quality|professional|good|great|best|robust|reliable|high[- ]performance|fast[- ]loading)\b/i,
        text: (term) => `The client asked for a “${term}” result without defining the standard.`,
        why: '“Premium” affects imagery, copy, motion and budget. The request does not say which of these matters.',
        question: 'What does premium mean for this project — for example bespoke photography, custom illustration, or a higher level of polish?',
        category: 'Design direction',
        priority: 'medium',
      },
      {
        title: 'Visual references',
        re: /\b(something like|similar to|inspired by)\b/i,
        text: (term) => `The client referred to “${term}” without naming or linking the reference.`,
        why: 'A reference that cannot be seen cannot guide design or be used to agree on direction.',
        question: 'Could you send links to the sites or accounts you are referring to?',
        category: 'Design direction',
        priority: 'medium',
      },
      {
        title: 'Timeline',
        re: /\b(asap|as soon as possible|urgent|right away|immediately|quickly|fast|soon|no rush|whenever|when you can|at the earliest|short time|this week|next (?:week|month|friday|monday|tuesday|wednesday|thursday|saturday|sunday)|by (?:next )?(?:week|month|friday|monday|tuesday|wednesday|thursday)|in \d+ (?:days?|weeks?|months?)|in (?:one|two|three|four|five|six) (?:days?|weeks?|months?)|end of (?:the )?(?:week|month)|within (?:a|one|two|three) (?:days?|weeks?))\b/i,
        text: (term) => `The client asked for the work “${term}”, which is not a date.`,
        why: 'A relative or urgent timeline cannot be scheduled, quoted or checked against availability.',
        question: 'What is the exact launch date or deadline? For example, “live by Friday 19 December”.',
        category: 'Timeline',
        priority: 'high',
        skip: () => items.some((i) => i.category === 'Timeline'),
      },
      {
        title: 'Budget range',
        re: /\b(not too expensive|cheap|affordable|low[- ]budget|tight budget|small budget|flexible|reasonable|competitive|modest)\b/i,
        text: (term) => `The client said “${term}” but did not give an amount or range.`,
        why: 'Without a figure, scope cannot be matched to budget and the quote is guesswork.',
        question: 'What budget range are you working with, and does it need to include hosting, domain, content and taxes?',
        category: 'Budget',
        priority: 'high',
        skip: () => items.some((i) => i.category === 'Budget'),
      },
      {
        title: 'Responsive behaviour',
        re: /\bresponsive\b/i,
        text: () => 'The client asked for a responsive site but did not define the devices or browsers.',
        why: '“Responsive” can mean anything from phone-friendly to a fully tested matrix of devices and browsers.',
        question: 'Which devices and browsers matter most to your customers — for example phone-first, or desktop-first?',
        category: 'Technical',
        priority: 'medium',
      },
      {
        title: 'SEO scope',
        re: /\bseo[- ]friendly\b|\bseo\b/i,
        text: () => 'The client asked for “SEO-friendly” work without defining the scope.',
        why: 'It could mean basic technical setup, keyword research and copy, or an ongoing retainer.',
        question: 'Should SEO cover the technical setup only, or also keyword research, page copy and ongoing work?',
        category: 'Technical',
        priority: 'medium',
      },
      {
        title: 'Security expectations',
        re: /\bsecure\b/i,
        text: () => 'The client asked for a “secure” result without defining the requirement.',
        why: 'Security can mean HTTPS, safe forms, user data rules or a formal audit. Each changes the work.',
        question: 'What needs to be protected, and are there any compliance or data rules the site must meet?',
        category: 'Technical',
        priority: 'low',
      },
      {
        title: 'Scalability expectations',
        re: /\bscalable\b/i,
        text: () => 'The client asked for something “scalable” without saying what growth to plan for.',
        why: 'Scalability can affect hosting, data model and budget by an order of magnitude.',
        question: 'How many users, products or pages do you expect in the first year?',
        category: 'Technical',
        priority: 'low',
      },
      {
        title: 'Usability expectations',
        re: /\buser[- ]friendly\b|\beasy to use\b|\bintuitive\b|\bstraightforward\b|\blightweight\b/i,
        text: () => 'The client asked for an “easy to use” result without defining the audience or tasks.',
        why: 'Usability is measured against specific people doing specific tasks.',
        question: 'Who will use the site most often, and what are the two or three things they must be able to do easily?',
        category: 'Design direction',
        priority: 'medium',
      },
      {
        title: 'Page count',
        re: /\b(?:a few|several|some) pages\b|\bbasic (?:website|site)\b|\bfull (?:website|site)\b/i,
        text: (term) => `The client described the scope as “${term}” without naming the pages.`,
        why: 'Page count drives content, design, timeline and price.',
        question: 'Which pages should the first version include, and what should each one contain?',
        category: 'Scope',
        priority: 'high',
        skip: () => /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|single)\s*(?:-|\s)?pages?\b/i.test(text),
      },
      {
        title: 'Deferred decision',
        re: /\b(you decide|surprise me|let(?:'| u)s discuss|to be decided|we(?:'| wi)ll see|i guess|as needed|if required)\b/i,
        text: (term) => `The client left a decision open with “${term}”.`,
        why: 'An open decision cannot be planned or priced as if both sides had agreed it.',
        question: 'Which decision should I make, and which parts need your sign-off before work starts?',
        category: 'Scope',
        priority: 'medium',
      },
      {
        title: 'Scope wording',
        re: /\b(etc\.?|and so on|and more|things like|stuff|whatever|standard features|usual features|all features|complete solution|end to end)\b/i,
        text: (term) => `The request describes the scope with “${term}”, which does not name the work.`,
        why: 'Wording like this hides features that each side may assume are included.',
        question: 'Which specific pages and features should be included, and which are out of scope?',
        category: 'Scope',
        priority: 'high',
      },
      {
        title: 'Quantity not specified',
        re: /\b(?:a few|some|several|many|a lot of|multiple)\s+(?:pages|posts|products|sections|slides|videos|designs|options|versions)\b/i,
        text: (term) => `The client gave a quantity (“${term}”) without an exact number.`,
        why: 'An exact number decides the workload and the price.',
        question: 'Could you give the exact number you have in mind?',
        category: 'Scope',
        priority: 'medium',
      },
  ]
}
