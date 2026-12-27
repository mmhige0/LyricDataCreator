import { expect, it, vi } from 'vitest'
import worker from '../worker'

const env = { ASSETS: { fetch: vi.fn(async () => new Response('static')) } }
const get = (path: string) => worker.fetch(new Request('https://ldc.example' + path), env)

it('redirects the root and legacy practice routes', async () => {
  expect((await get('/')).headers.get('Location')).toBe('https://ldc.example/editor/')
  expect((await get('/songs/007/')).headers.get('Location')).toBe('https://ldc.example/songs/play/?id=007')
})
it('keeps editor API routes available and rejects wrong methods', async () => {
  expect((await get('/api/hiragana')).status).toBe(405)
  const request = new Request('https://ldc.example/api/hiragana', { method: 'POST', body: JSON.stringify({ lines: ['かな'] }) })
  expect(await (await worker.fetch(request, env)).json()).toEqual({ lines: ['かな'] })
  expect((await get('/api/import-songs')).status).toBe(404)
})
it('hands other requests to the static asset binding', async () => {
  expect(await (await get('/charts/songs.json')).text()).toBe('static')
})
