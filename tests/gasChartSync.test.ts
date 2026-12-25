import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const source = readFileSync('scripts/gas/importSongs.gs', 'utf8')
const scoreEntries = [{ id: 'legacy', timestamp: 0.04321, lyrics: ['あ', 'い', '', ''] }]
const video = 'https://youtu.be/abcdefghijk'
const oldSong = { id: 1, title: 'old', artist: null, youtubeUrl: video, level: '1' }
const oldChart = { ...oldSong, scoreEntries }
const normal = { id: 2, title: 'normal', artist: null, youtubeUrl: video, level: '2' }

function runSync({ protect = [1], level = '1', missingProtected = false, missingProtection = false, ranking = false, rankingTitle = 'ranked', sheetTitle = 'normal', changedVideo = false, unchanged = false }: { protect?: number[]; level?: string; missingProtected?: boolean; missingProtection?: boolean; ranking?: boolean; rankingTitle?: string; sheetTitle?: string; changedVideo?: boolean; unchanged?: boolean } = {}) {
  const rows = [
    ['曲番','曲名','アーティスト名','曲URL','難易度'],
    ...(missingProtected ? [] : [['001','old','',changedVideo ? 'https://youtu.be/xxxxxxxxxxx' : video,level]]),
    ['002',sheetTitle,'',video,'2'],
  ]
  const driveRead = vi.fn(() => ({ getDataAsString: () => '10.0\nあ/い/!/!/0.10\n' }))
  let fileIndex = 0
  const file = { getName: () => '002.txt', getId: () => 'file2', getLastUpdated: () => new Date(1000), getBlob: driveRead }
  const blobs: Record<string, unknown> = { protection: protect, catalog: [oldSong, normal], oldChart, state: { 2: { fileId: 'file2', modifiedAt: 1000 } } }
  const calls: { path: string; body?: unknown }[] = []
  const githubRequest = vi.fn((_method: string, path: string, body?: unknown) => {
    calls.push({ path, body })
    if (path === '/git/refs/heads/main') return _method === 'patch' ? {} : { object: { sha: 'head' } }
    if (path === '/git/commits/head') return { tree: { sha: 'base' } }
    if (path === '/git/trees/base') return { tree: [
      ...(missingProtection ? [] : [{ path: 'protected-song-ids.json', type: 'blob', sha: 'protection' }]),
      { path: 'charts', type: 'tree', sha: 'old' },
      ...(unchanged ? [{ path: 'drive-sync-state.json', type: 'blob', sha: 'state' }] : []),
    ] }
    if (path === '/git/trees/old?recursive=1') return { tree: [
      { path: 'songs.json', type: 'blob', sha: 'catalog' },
      { path: 'songs/1.json', type: 'blob', sha: 'oldChart' },
      { path: 'songs/2.json', type: 'blob', sha: 'normal' },
    ] }
    if (path.startsWith('/git/blobs/')) return { encoding: 'base64', content: Buffer.from(JSON.stringify(blobs[path.split('/').pop()!])).toString('base64') }
    if (path === '/git/trees') return { sha: unchanged ? 'old' : 'new' }
    if (path === '/git/commits') return { sha: 'commit' }
    throw new Error('Unexpected API ' + path)
  })
  const context = vm.createContext({
    CONFIG: { branch: 'main', rankingSongsUrl: ranking ? 'https://ranking.example/songs' : '' },
    githubRequest_: githubRequest,
    Utilities: { base64Decode: (s: string) => Buffer.from(s, 'base64'), newBlob: (b: Buffer) => ({ getDataAsString: () => b.toString('utf8') }) },
    SpreadsheetApp: { openById: () => ({ getSheets: () => [{ getDataRange: () => ({ getDisplayValues: () => rows }) }] }) },
    DriveApp: { getFolderById: () => ({ getFiles: () => ({ hasNext: () => fileIndex < 1, next: () => { fileIndex++; return file } }) }) },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ songs: [{ gameSongId: '001', title: rankingTitle, artist: 'new', level: '3' }], total: 1 }) }) },
    Logger: { log: vi.fn() },
  })
  const run = () => vm.runInContext(source + '\npublishCharts_()', context)
  const tree = () => (calls.find(call => call.path === '/git/trees')?.body as { tree: { path: string; sha?: string; content?: string }[] })?.tree
  return { run, calls, tree, driveRead }
}
describe('daily chart sync', () => {
  it('never reads the protected Drive file and reuses the old chart blob', () => {
    const sync = runSync()
    sync.run()
    expect(sync.tree().find(entry => entry.path === 'songs/1.json')?.sha).toBe('oldChart')
    expect(sync.driveRead).toHaveBeenCalledOnce()
  })
  it('updates protected metadata from ranking without modifying scoreEntries', () => {
    const sync = runSync({ ranking: true })
    sync.run()
    const chart = JSON.parse(sync.tree().find(entry => entry.path === 'songs/1.json')!.content!)
    expect(chart).toMatchObject({ title: 'ranked', artist: 'new', level: '3', scoreEntries })
  })
  it('accepts blank titles from ranking and spreadsheet', () => {
    const sync = runSync({ ranking: true, rankingTitle: '', sheetTitle: '' })
    sync.run()
    const protectedChart = JSON.parse(sync.tree().find(entry => entry.path === 'songs/1.json')!.content!)
    const normalChart = JSON.parse(sync.tree().find(entry => entry.path === 'songs/2.json')!.content!)
    expect(protectedChart).toMatchObject({ title: '', scoreEntries })
    expect(normalChart).toMatchObject({ title: '' })
    expect(sync.calls.some(call => call.path === '/git/commits')).toBe(true)
  })
  it('fails closed for missing protection config, missing protected song, or changed video', () => {
    for (const options of [{ missingProtection: true }, { missingProtected: true }, { changedVideo: true }]) {
      const sync = runSync(options)
      expect(sync.run).toThrow()
      expect(sync.calls.some(call => call.path === '/git/commits')).toBe(false)
    }
  })
  it('does not create a commit if chart tree is unchanged', () => {
    const sync = runSync({ unchanged: true })
    sync.run()
    expect(sync.calls.some(call => call.path === '/git/commits')).toBe(false)
    expect(sync.driveRead).not.toHaveBeenCalled()
  })
})
