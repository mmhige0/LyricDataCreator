import { convertHiragana } from './hiragana'
import { extractSongMeta } from './extractSongMeta'

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  YAHOO_APP_ID?: string
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    if (path === '/') return Response.redirect(new URL('/editor/', url), 302)
    const legacySong = path.match(/^\/songs\/(\d+)$/)
    if (legacySong) {
      const target = new URL('/songs/play/', url)
      target.searchParams.set('id', legacySong[1])
      return Response.redirect(target, 302)
    }
    if (path.startsWith('/api/')) {
      if (path !== '/api/hiragana' && path !== '/api/extract-song-meta') {
        return Response.json({ error: 'Not found' }, { status: 404 })
      }
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: 'POST' } })
      }
      return path === '/api/hiragana'
        ? convertHiragana(request, env)
        : extractSongMeta(request, env)
    }
    return env.ASSETS.fetch(request)
  },
}

export default worker
