// Vercel function for the usage counts, so the live static site can record them
// without a separate server. It stores nothing: each event becomes one line in
// the Vercel runtime logs. The rules match src/lib/telemetrySchema.ts.
const EVENTS = ['page_view', 'brief_created', 'share_link_created', 'client_answer_saved', 'error']
const ROUTES = ['/', '/brief', '/brief/answer', '/brief/edit', '/brief/view', '/privacy', 'other']
const MAX_BODY_BYTES = 8192
const MAX_EVENTS = 20
const DETAIL_LIMIT = 140

function scrub(value) {
  if (typeof value !== 'string') return ''
  return value
    .slice(0, DETAIL_LIMIT)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[number]')
    .replace(/[/\\][^\s]*/g, '[path]')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (!EVENTS.includes(value.name)) return null
  const route = ROUTES.includes(value.route) ? value.route : 'other'
  const props = {}
  if (value.name === 'brief_created' && ['short', 'medium', 'long'].includes(value.props?.bucket)) {
    props.bucket = value.props.bucket
  }
  if (value.name === 'error') {
    props.kind = value.props?.kind === 'rejection' ? 'rejection' : 'error'
    props.detail = scrub(value.props?.detail)
  }
  return { name: value.name, route, ...(Object.keys(props).length ? { props } : {}) }
}

// The project is ESM ("type": "module"), so the handler must be an ESM export.
export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.status(405).json({ error: 'Method not allowed' })
    return
  }
  const body = typeof request.body === 'string' ? request.body : request.body ? JSON.stringify(request.body) : ''
  if (body.length > MAX_BODY_BYTES) {
    response.status(413).json({ error: 'Payload too large' })
    return
  }
  let parsed
  try {
    parsed = JSON.parse(body || '{}')
  } catch {
    response.status(400).json({ error: 'Send JSON: { "events": [] }' })
    return
  }
  if (!parsed || !Array.isArray(parsed.events)) {
    response.status(400).json({ error: 'Send JSON: { "events": [] }' })
    return
  }
  const events = parsed.events.slice(0, MAX_EVENTS).map(cleanEvent).filter(Boolean)
  for (const event of events) console.log('briefready.event ' + JSON.stringify(event))
  response.status(204).end()
}
