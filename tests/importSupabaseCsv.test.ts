import { describe, expect, it } from 'vitest'
import { convertSupabaseCsv, normalizeProtectedIds, parseCsv } from '../scripts/import-supabase-csv.mjs'

const scoreEntries = [{ id: 'original', timestamp: 0.043217, lyrics: ['あ,い', 'う"え', '', 'お\nか'] }]
const headers = 'id,title,artist,youtubeUrl,level,scoreEntries'
const csvCell = (value: string) => '"' + value.replaceAll('"', '""') + '"'
const row = ['001', '曲,名', '', 'https://youtu.be/abcdefghijk', '2+', JSON.stringify(scoreEntries)].map(csvCell).join(',')
const csv = '\uFEFF' + headers + '\r\n' + row + '\r\n'

describe('Supabase export', () => {
  it('retains scoreEntries exactly without TXT conversion or timestamp correction', () => {
    expect(convertSupabaseCsv(csv, [1])).toEqual([{
      id: 1, title: '曲,名', artist: null, youtubeUrl: 'https://youtu.be/abcdefghijk', level: '2+', scoreEntries,
    }])
  })
  it('accepts a blank song title', () => {
    const blank = ['001', '', '', 'https://youtu.be/abcdefghijk', '2+', JSON.stringify(scoreEntries)].map(csvCell).join(',')
    expect(convertSupabaseCsv(headers + '\n' + blank, [1])[0].title).toBe('')
  })
  it('handles quoted multiline cells', () => {
    expect(parseCsv('a,b\r\n"x\r\ny","z""z"\r\n')).toEqual([['a','b'], ['x\r\ny','z"z']])
  })
  it('rejects missing protected songs and duplicate IDs', () => {
    expect(() => convertSupabaseCsv(csv, [2])).toThrow('Protected ID missing')
    expect(() => convertSupabaseCsv(csv + row, [])).toThrow('Invalid CSV metadata')
    expect(() => normalizeProtectedIds([1, '001'])).toThrow()
    expect(normalizeProtectedIds(['002', 1])).toEqual([1, 2])
  })
})
