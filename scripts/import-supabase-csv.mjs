import { readFile, mkdir, writeFile, stat, rename, rm } from 'node:fs/promises'
import { resolve, join, sep } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { isScoreEntries } from '../lib/practiceChart.mjs'

// Handles quoted JSON, embedded newlines, doubled quotes, CRLF and UTF-8 BOM.
export function parseCsv(source) {
  const text = source.replace(/^\uFEFF/, '')
  const rows = []
  let row = [], field = '', quoted = false, closed = false
  function finishField() { row.push(field); field = ''; closed = false }
  function finishRow() { finishField(); rows.push(row); row = [] }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') { quoted = false; closed = true }
      else field += ch
    } else if (ch === ',') finishField()
    else if (ch === '\n' || ch === '\r') {
      finishRow()
      if (ch === '\r' && text[i + 1] === '\n') i++
    } else if (ch === '"' && !field && !closed) quoted = true
    else {
      if (closed || ch === '"') throw new Error('Malformed CSV quoting')
      field += ch
    }
  }
  if (quoted) throw new Error('Unclosed CSV quote')
  if (row.length || field || closed) finishRow()
  return rows
}

export function normalizeProtectedIds(value) {
  if (!Array.isArray(value)) throw new Error('protected-song-ids.json must be a JSON array')
  const ids = new Set()
  for (const raw of value) {
    const id = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw
    if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) throw new Error('Invalid or duplicate protected ID')
    ids.add(id)
  }
  return [...ids].sort((a, b) => a - b)
}

export function convertSupabaseCsv(csv, protectedIds) {
  const rows = parseCsv(csv)
  const headers = rows.shift()
  if (!headers || new Set(headers).size !== headers.length) throw new Error('Invalid CSV headers')
  const cols = ['id', 'title', 'artist', 'youtubeUrl', 'level', 'scoreEntries'].map(name => {
    const index = headers.indexOf(name)
    if (index < 0) throw new Error('Missing CSV column: ' + name)
    return index
  })
  const charts = []
  const ids = new Set()
  for (const [index, row] of rows.entries()) {
    if (row.length === 1 && row[0] === '') continue
    if (row.length !== headers.length) throw new Error('Invalid CSV row: ' + (index + 2))
    const [rawId, title, artist, youtubeUrl, level, rawEntries] = cols.map(col => row[col])
    const id = Number(rawId)
    if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id <= 0 || ids.has(id) || !title.trim() || !youtubeUrl.trim()) {
      throw new Error('Invalid CSV metadata: row ' + (index + 2))
    }
    let scoreEntries
    try { scoreEntries = JSON.parse(rawEntries) } catch { throw new Error('Invalid scoreEntries: ID ' + id) }
    if (!isScoreEntries(scoreEntries)) throw new Error('Invalid scoreEntries: ID ' + id)
    ids.add(id)
    charts.push({ id, title, artist: artist || null, youtubeUrl, level: level || null, scoreEntries })
  }
  if (!charts.length) throw new Error('Empty CSV')
  for (const id of protectedIds) {
    if (!ids.has(id)) throw new Error('Protected ID missing in CSV: ' + id)
  }
  return charts.sort((a, b) => a.id - b.id)
}

async function main() {
  const [csvPath, idsPath, targetPath] = process.argv.slice(2)
  if (!csvPath || !idsPath || !targetPath) throw new Error('Usage: node scripts/import-supabase-csv.mjs song.csv protected-song-ids.json ../songtypingtheater-charts')
  const target = resolve(targetPath)
  const sourceRepo = resolve(fileURLToPath(new URL('..', import.meta.url)))
  if (target === sourceRepo || target.startsWith(sourceRepo + sep)) throw new Error('Use a separate PRIVATE repository, not the public application repository')
  if (!(await stat(join(target, '.git'))).isDirectory()) throw new Error('Clone the private Git repository first')
  const protectedIds = normalizeProtectedIds(JSON.parse(await readFile(idsPath, 'utf8')))
  const charts = convertSupabaseCsv(await readFile(csvPath, 'utf8'), protectedIds)
  const root = join(target, 'charts')
  const protection = join(target, 'protected-song-ids.json')
  for (const path of [root, protection]) {
    try { await stat(path); throw new Error('Output already exists: ' + path) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  const staging = join(target, '.charts-csv-import')
  await mkdir(staging)
  let protectionWritten = false
  try {
    await mkdir(join(staging, 'songs'))
    const summaries = charts.map(({ scoreEntries: _scoreEntries, ...summary }) => {
      // scoreEntries is written separately without conversion.
      return summary
    })
    for (const chart of charts) await writeFile(join(staging, 'songs', chart.id + '.json'), JSON.stringify(chart) + '\n')
    await writeFile(join(staging, 'songs.json'), JSON.stringify(summaries) + '\n')
    await writeFile(protection, JSON.stringify(protectedIds) + '\n', { flag: 'wx' })
    protectionWritten = true
    await rename(staging, root)
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    if (protectionWritten) await rm(protection, { force: true })
    throw error
  }
  console.log('Imported ' + charts.length + ' songs; protected ' + protectedIds.length + '. Review and commit in the private repository.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}
