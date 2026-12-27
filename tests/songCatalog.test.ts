import { describe, expect, it } from 'vitest'
import { filterSongs, getSongsPage, getRandomSongs } from '@/lib/songCatalog'
import type { SongSummary } from '@/types/songs'

const songs: SongSummary[] = [
  { id: 1, title: 'カタカナ', artist: 'ABC', youtubeUrl: 'https://youtu.be/a', level: '2-' },
  { id: 2, title: 'ひらがな', artist: null, youtubeUrl: 'https://youtu.be/b', level: '3+' },
  { id: 3, title: 'Other', artist: 'DEF', youtubeUrl: 'https://youtu.be/c', level: null },
]

describe('static song catalog', () => {
  it('matches song number, full-width digits, kana and case-insensitive artist', () => {
    for (const search of ['001', '００１', 'かたかな', 'abc']) {
      expect(filterSongs(songs, { search }).map(song => song.id)).toEqual([1])
    }
  })
  it('filters by display level and excludes unknown levels', () => {
    expect(filterSongs(songs, { search: '', levelMin: 2, levelMax: 2 })).toEqual([songs[0]])
  })
  it('sorts and paginates without mutating the catalog', () => {
    const options = { search: '', sortKey: 'id', sortDirection: 'desc', pageSize: 2 } as const
    expect(getSongsPage(songs, { ...options, page: 1 })).toEqual({ data: [songs[2], songs[1]], page: 1, pageSize: 2, hasNext: true })
    expect(getSongsPage(songs, { ...options, page: 2 }).data).toEqual([songs[0]])
    expect(songs.map(song => song.id)).toEqual([1, 2, 3])
  })
  it('selects unique random songs from the filtered catalog', () => {
    const result = getRandomSongs(songs, { search: '', levelMin: 2, levelMax: 3, limit: 10 }, () => 0)
    expect(result.data.map(song => song.id).sort()).toEqual([1, 2])
    expect(result.hasNext).toBe(false)
  })
})
