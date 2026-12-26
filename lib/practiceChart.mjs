// Supabase's existing scoreEntries must not be serialized back to TXT:
// doing so can change timestamps, text and decorations.
/** @param {unknown} value
 * @returns {value is import('./types').ScoreEntry[]}
 */
export function isScoreEntries(value) {
  return Array.isArray(value) && value.length > 0 && value.every(entry =>
    entry !== null && typeof entry === 'object'
    && typeof entry.id === 'string' && entry.id.length > 0
    && Number.isFinite(entry.timestamp) && entry.timestamp >= 0
    && Array.isArray(entry.lyrics) && entry.lyrics.length === 4 && entry.lyrics.every(line => typeof line === 'string')
    && (entry.decorations === undefined || (Array.isArray(entry.decorations) && entry.decorations.length === 4 && entry.decorations.every(item => typeof item === 'boolean')))
    && (entry.decorationAligns === undefined || (Array.isArray(entry.decorationAligns) && entry.decorationAligns.length === 4 && entry.decorationAligns.every(item => ['l', 'c', 'r'].includes(item))))
  )
}
