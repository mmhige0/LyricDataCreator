import { displayRangeToValueRange, parseLevelValue } from '@/lib/levels'
import { parseScoreTxt } from '@/lib/scoreFormat'
import { isScoreEntries } from '@/lib/practiceChart.mjs'
import { SONGS_PAGE_SIZE, SONGS_PAGE_SIZE_MAX, type SongSummary, type SongSortKey, type SongSortDirection, type SongsResponse } from '@/types/songs'

type Filters = { search: string; levelMin?: number | null; levelMax?: number | null }
type PageOptions = Filters & { page: number; pageSize?: number; sortKey: SongSortKey; sortDirection: SongSortDirection }

const searchText = (text: string) => text.normalize('NFKC').toLocaleLowerCase('ja').replace(/[\u30a1-\u30f6]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))

export function filterSongs(songs: SongSummary[], filters: Filters): SongSummary[] {
  const search = searchText(filters.search.trim())
  const id = /^\d+$/.test(search) ? Number(search) : null
  const range = displayRangeToValueRange(filters.levelMin, filters.levelMax)
  return songs.filter(song => {
    const level = parseLevelValue(song.level)
    return (!search || id === song.id || searchText(song.title).includes(search) || searchText(song.artist ?? '').includes(search))
      && (!range || (level !== null && level >= range.minValue && level <= range.maxValue))
  })
}

export function sortSongs(songs: SongSummary[], key: SongSortKey, direction: SongSortDirection): SongSummary[] {
  const sign = direction === 'asc' ? 1 : -1
  return [...songs].sort((a, b) => {
    let comparison: number
    if (key === 'id') comparison = a.id - b.id
    else if (key === 'level') {
      const av = parseLevelValue(a.level)
      const bv = parseLevelValue(b.level)
      comparison = av === bv ? 0 : av === null ? 1 : bv === null ? -1 : av - bv
    } else comparison = (a[key] ?? '').localeCompare(b[key] ?? '', 'ja')
    return (comparison || a.id - b.id) * sign
  })
}

export function getSongsPage(songs: SongSummary[], options: PageOptions): SongsResponse {
  const page = Math.max(1, options.page)
  const pageSize = Math.max(1, Math.min(SONGS_PAGE_SIZE_MAX, options.pageSize ?? SONGS_PAGE_SIZE))
  const filtered = sortSongs(filterSongs(songs, options), options.sortKey, options.sortDirection)
  const offset = (page - 1) * pageSize
  return { data: filtered.slice(offset, offset + pageSize), page, pageSize, hasNext: offset + pageSize < filtered.length }
}

export function getRandomSongs(songs: SongSummary[], options: Filters & { limit: number }, random = Math.random): SongsResponse {
  const filtered = filterSongs(songs, options)
  const pageSize = Math.max(1, Math.min(SONGS_PAGE_SIZE_MAX, options.limit))
  for (let i = filtered.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[filtered[i], filtered[j]] = [filtered[j], filtered[i]]
  }
  return { data: filtered.slice(0, pageSize), page: 1, pageSize, hasNext: false }
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`曲データの読み込みに失敗しました (${response.status})`)
  return response.json() as Promise<T>
}

let catalogPromise: Promise<SongSummary[]> | undefined

export function loadSongs(): Promise<SongSummary[]> {
  if (!catalogPromise) {
    catalogPromise = readJson<SongSummary[]>('/charts/songs.json').catch(error => {
      catalogPromise = undefined
      throw error
    })
  }
  return catalogPromise
}

export async function loadSong(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('曲番号が不正です')
  const chart = await readJson<SongSummary & { txtContent?: string; scoreEntries?: unknown }>(`/charts/songs/${id}.json`)
  if (chart.id !== id) throw new Error('譜面データが不正です')
  const { scoreEntries, duration } = isScoreEntries(chart.scoreEntries)
    ? { scoreEntries: chart.scoreEntries, duration: undefined }
    : typeof chart.txtContent === 'string' && chart.scoreEntries === undefined
      ? parseScoreTxt(chart.txtContent)
      : (() => { throw new Error('譜面データが不正です') })()
  if (!scoreEntries.length) throw new Error('譜面が空です')
  return { id, title: chart.title, artist: chart.artist, youtubeUrl: chart.youtubeUrl, level: chart.level, scoreEntries, duration }
}
