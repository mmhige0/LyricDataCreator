import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const source = readFileSync('scripts/gas/importSongs.gs', 'utf8')
const scoreEntries = [{ id: 'legacy', timestamp: 0.04321, lyrics: ['あ', 'い', '', ''] }]
const video = 'https://youtu.be/abcdefghijk'
const oldSong = { id: 1, title: 'old', artist: null, youtubeUrl: video, level: '1' }
const oldChart = { ...oldSong, scoreEntries }
const normal = { id: 2, title: 'normal', artist: null, youtubeUrl: video, level: '2' }

function runSync({ protect = [1], level = '1', missingProtected = false, missingProtection = false, ranking = false, rankingTitle = 'ranked', sheetTitle = 'normal', changedVideo = false, unchanged = false, missingNormal = false, missingNew = false, missingOnDownload = false, failedDownload = false, newVideo = false, secondPage = false, missingProtectedUrl = false, missingNormalUrl = false, missingNewUrl = false, validNew = false, hasState = false }: { protect?: number[]; level?: string; missingProtected?: boolean; missingProtection?: boolean; ranking?: boolean; rankingTitle?: string; sheetTitle?: string; changedVideo?: boolean; unchanged?: boolean; missingNormal?: boolean; missingNew?: boolean; missingOnDownload?: boolean; failedDownload?: boolean; newVideo?: boolean; secondPage?: boolean; missingProtectedUrl?: boolean; missingNormalUrl?: boolean; missingNewUrl?: boolean; validNew?: boolean; hasState?: boolean } = {}) {
  const rows = [
    ['曲番','曲名','アーティスト名','曲URL','難易度'],
    ...(missingProtected ? [] : [['001','old','',missingProtectedUrl ? '' : changedVideo ? 'https://youtu.be/xxxxxxxxxxx' : video,level]]),
    ['002',sheetTitle,'',missingNormalUrl ? '  ' : newVideo ? 'https://youtu.be/xxxxxxxxxxx' : video,'2'],
    ...(missingNew || missingNewUrl || validNew ? [['003','new','',missingNewUrl ? '' : video,'3']] : []),
  ]
  const driveRead = vi.fn((requests: { url: string }[]) => requests.map(() => ({
    getResponseCode: () => failedDownload ? 503 : missingOnDownload ? 404 : 200,
    getContentText: () => '10.0\nあ/い/!/!/0.10\n',
  })))
  const file = { name: '002.txt', id: 'file2', modifiedTime: '1970-01-01T00:00:01.000Z', mimeType: 'text/plain' }
  const driveList = vi.fn((params: { pageToken?: string }) => secondPage && !params.pageToken
    ? { files: [], nextPageToken: 'next' }
    : { files: [...(missingNormal ? [] : [file]), ...(missingNewUrl || validNew ? [{ ...file, name: '003.txt', id: 'file3' }] : [])] })
  const logs = vi.fn()
  const blobs: Record<string, unknown> = { protection: protect, catalog: [oldSong, normal], oldChart, normal: { ...normal, scoreEntries }, state: { 2: { fileId: 'file2', modifiedAt: 1000 } } }
  const calls: { path: string; body?: unknown }[] = []
  const githubRequest = vi.fn((_method: string, path: string, body?: unknown) => {
    calls.push({ path, body })
    if (path === '/git/refs/heads/main') return _method === 'patch' ? {} : { object: { sha: 'head' } }
    if (path === '/git/commits/head') return { tree: { sha: 'base' } }
    if (path === '/git/trees/base') return { tree: [
      ...(missingProtection ? [] : [{ path: 'protected-song-ids.json', type: 'blob', sha: 'protection' }]),
      { path: 'charts', type: 'tree', sha: 'old' },
      ...(unchanged || hasState ? [{ path: 'drive-sync-state.json', type: 'blob', sha: 'state' }] : []),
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
    Drive: { Files: { get: () => ({ id: 'folder', mimeType: 'application/vnd.google-apps.folder' }), list: driveList } },
    ScriptApp: { getOAuthToken: () => 'test-token' },
    UrlFetchApp: { fetchAll: driveRead, fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ songs: [{ gameSongId: '001', title: rankingTitle, artist: 'new', level: '3' }], total: 1 }) }) },
    Logger: { log: logs },
  })
  const run = () => vm.runInContext(source + '\npublishCharts_()', context)
  const tree = () => (calls.find(call => call.path === '/git/trees')?.body as { tree: { path: string; sha?: string; content?: string }[] })?.tree
  return { run, calls, tree, driveRead, driveList, logs }
}
describe('daily chart sync', () => {
  it('never reads the protected Drive file and reuses the old chart blob', () => {
    const sync = runSync()
    sync.run()
    expect(sync.tree().find(entry => entry.path === 'songs/1.json')?.sha).toBe('oldChart')
    expect(sync.driveRead).toHaveBeenCalledOnce()
    expect(sync.driveRead.mock.calls[0][0]).toEqual([expect.objectContaining({ url: expect.stringContaining('/file2?') })])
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
  it('skips new songs without TXT and retains existing chart and old video', () => {
    const sync = runSync({ missingNormal: true, missingNew: true, newVideo: true, sheetTitle: 'updated' })
    sync.run()
    const chart = JSON.parse(sync.tree().find(entry => entry.path === 'songs/2.json')!.content!)
    expect(chart).toMatchObject({ title: 'updated', youtubeUrl: video, scoreEntries })
    expect(sync.tree().some(entry => entry.path === 'songs/3.json')).toBe(false)
    expect(sync.driveRead).not.toHaveBeenCalled()
    expect(sync.logs).toHaveBeenCalledWith('譜面なし（新規スキップ）: 003')
    expect(sync.logs).toHaveBeenCalledWith('譜面なし（既存維持）: 002')
  })
  it('skips a new chart without a video URL but continues syncing other songs', () => {
    const sync = runSync({ missingNewUrl: true })
    sync.run()
    expect(sync.tree().some(entry => entry.path === 'songs/3.json')).toBe(false)
    expect(sync.tree().find(entry => entry.path === 'songs.json')?.sha).toBe('catalog')
    expect(sync.driveRead.mock.calls[0][0]).toEqual([expect.objectContaining({ url: expect.stringContaining('/file2?') })])
    expect(sync.logs).toHaveBeenCalledWith('曲URLなし（新規スキップ）: 003')
    expect(sync.calls.some(call => call.path === '/git/commits')).toBe(true)
  })
  it('preserves an existing chart and video when its URL is blank, then forgets its Drive sync state', () => {
    const sync = runSync({ missingNormalUrl: true, validNew: true, hasState: true, sheetTitle: 'updated' })
    sync.run()
    const chart = JSON.parse(sync.tree().find(entry => entry.path === 'songs/2.json')!.content!)
    expect(chart).toMatchObject({ title: 'updated', youtubeUrl: video, scoreEntries })
    expect(sync.driveRead.mock.calls[0][0]).toEqual([expect.objectContaining({ url: expect.stringContaining('/file3?') })])
    const root = sync.calls.find(call => call.path === '/git/trees' && (call.body as { base_tree?: string }).base_tree)
    const state = JSON.parse((root!.body as { tree: { path: string; content?: string }[] }).tree.find(entry => entry.path === 'drive-sync-state.json')!.content!)
    expect(state).toEqual({ 3: { fileId: 'file3', modifiedAt: 1000 } })
    expect(sync.logs).toHaveBeenCalledWith('曲URLなし（既存維持）: 002')
    expect(sync.calls.some(call => call.path === '/git/commits')).toBe(true)
  })
  it('retains a protected Supabase chart and its old video when the sheet URL is blank', () => {
    const sync = runSync({ missingProtectedUrl: true, ranking: true })
    sync.run()
    const chart = JSON.parse(sync.tree().find(entry => entry.path === 'songs/1.json')!.content!)
    expect(chart).toMatchObject({ title: 'ranked', youtubeUrl: video, scoreEntries })
    expect(sync.driveRead.mock.calls[0][0]).toEqual([expect.objectContaining({ url: expect.stringContaining('/file2?') })])
    expect(sync.logs).toHaveBeenCalledWith('曲URLなし（既存維持）: 001')
    expect(sync.calls.some(call => call.path === '/git/commits')).toBe(true)
  })
  it('handles a file disappearing between list and download', () => {
    const sync = runSync({ missingOnDownload: true, sheetTitle: 'updated' })
    sync.run()
    const chart = JSON.parse(sync.tree().find(entry => entry.path === 'songs/2.json')!.content!)
    expect(chart).toMatchObject({ title: 'updated', scoreEntries })
    expect(sync.logs).toHaveBeenCalledWith('譜面なし（既存維持）: 002')
  })
  it('paginates Drive metadata and aborts for a non-404 download error', () => {
    const sync = runSync({ secondPage: true })
    sync.run()
    expect(sync.driveList).toHaveBeenCalledTimes(2)
    expect(sync.driveRead).toHaveBeenCalledOnce()
    const failed = runSync({ failedDownload: true })
    expect(failed.run).toThrow(/Drive譜面取得失敗/)
    expect(failed.calls.some(call => call.path === '/git/commits')).toBe(false)
  })
  it('downloads changed files in batches of at most 25', () => {
    const fetchAll = vi.fn((requests: { url: string }[]) => requests.map(() => ({
      getResponseCode: () => 200,
      getContentText: () => 'chart',
    })))
    const results = vi.fn()
    const context = vm.createContext({
      ScriptApp: { getOAuthToken: () => 'test-token' },
      UrlFetchApp: { fetchAll },
      results,
    })
    vm.runInContext(source + '\n' + "downloadChartFiles_(Array.from({ length: 51 }, (_, id) => ({ number: id, file: { fileId: 'id' + id } })), results)", context)
    expect(fetchAll.mock.calls.map(([requests]) => requests.length)).toEqual([25, 25, 1])
    expect(results).toHaveBeenCalledTimes(51)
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
    expect(sync.calls.some(call => call.path === '/git/trees')).toBe(false)
  })
})
