// Health check for the Vercel deployment. It answers the same body as the
// Worker route, so a monitor can watch either host.
export default function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store')
  if (request.method !== 'GET') {
    response.status(405).json({ error: 'Method not allowed' })
    return
  }
  response.status(200).json({ ok: true, engine: 'rules' })
}
