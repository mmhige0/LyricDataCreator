import { readFile, readdir, mkdir, rm, cp, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { isScoreEntries } from '../lib/practiceChart.mjs'

const output = resolve('public/charts')
const source = process.argv[2]
if (!source) {
  // CI and local development can build without access to production lyrics.
  await mkdir(output, { recursive: true })
  try { await readFile(join(output, 'songs.json')) }
  catch (error) {
    if (error.code !== 'ENOENT') throw error
    await writeFile(join(output, 'songs.json'), '[]\n')
  }
} else {
  const input = resolve(source)
  if (input === output || input.startsWith(output + '/')) throw new Error('Use a separate source directory')
  const songs = JSON.parse(await readFile(join(input, 'songs.json'), 'utf8'))
  if (!Array.isArray(songs) || !songs.length) throw new Error('Production song list must not be empty')
  const ids = new Set()
  for (const song of songs) {
    if (!Number.isSafeInteger(song.id) || song.id <= 0 || ids.has(song.id)
      || typeof song.title !== 'string' || !song.title.trim()
      || typeof song.youtubeUrl !== 'string' || !song.youtubeUrl.trim()
      || (song.artist !== null && typeof song.artist !== 'string')
      || (song.level !== null && typeof song.level !== 'string')) throw new Error('Invalid song metadata or duplicate ID')
    ids.add(song.id)
    const chart = JSON.parse(await readFile(join(input, 'songs', song.id + '.json'), 'utf8'))
    for (const key of ['id', 'title', 'artist', 'youtubeUrl', 'level']) {
      if (song[key] !== chart[key]) throw new Error('Metadata mismatch: ' + song.id)
    }
    const hasTxt = typeof chart.txtContent === 'string' && Boolean(chart.txtContent.trim())
    const hasEntries = isScoreEntries(chart.scoreEntries)
    if ((hasTxt && chart.scoreEntries !== undefined) || (hasEntries && chart.txtContent !== undefined) || (!hasTxt && !hasEntries)) {
      throw new Error('Invalid chart: ' + song.id)
    }
  }
  const files = await readdir(join(input, 'songs'))
  if (files.length !== ids.size || files.some(name => !/^\d+\.json$/.test(name) || !ids.has(Number(name.slice(0, -5))))) {
    throw new Error('Unexpected chart files')
  }
  await rm(output, { recursive: true, force: true })
  await mkdir(output, { recursive: true })
  // Copy only public data files, never repository configuration or credentials.
  await cp(join(input, 'songs'), join(output, 'songs'), { recursive: true })
  await cp(join(input, 'songs.json'), join(output, 'songs.json'))
  console.log('Staged ' + ids.size + ' songs')
}
