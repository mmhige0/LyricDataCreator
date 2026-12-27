import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { parseScoreTxt } from '@/lib/scoreFormat'
import { isScoreEntries } from '@/lib/practiceChart.mjs'

it('validates staged practice charts with the editor parser', () => {
  const root = resolve('public/charts')
  if (!existsSync(resolve(root, 'songs.json'))) return
  const songs = JSON.parse(readFileSync(resolve(root, 'songs.json'), 'utf8')) as { id: number }[]
  for (const { id } of songs) {
    const chart = JSON.parse(readFileSync(resolve(root, 'songs', id + '.json'), 'utf8'))
    try {
      if (chart.scoreEntries !== undefined) expect(isScoreEntries(chart.scoreEntries)).toBe(true)
      else expect(parseScoreTxt(chart.txtContent).scoreEntries.length).toBeGreaterThan(0)
    } catch {
      // Do not print private source contents in CI logs.
      throw new Error('Invalid staged chart: ' + id)
    }
  }
})
