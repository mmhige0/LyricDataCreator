// 週1回の完全スナップショット。曲の追加・修正・難易度更新を一括反映する。
function main() {
  const lock = LockService.getScriptLock()
  lock.waitLock(30000)
  try {
    publishCharts_()
  } finally {
    lock.releaseLock()
  }
}

function publishCharts_() {
  const spreadsheet = SpreadsheetApp.openById(CONFIG.spreadsheetId)
  const sheet = CONFIG.sheetName ? spreadsheet.getSheetByName(CONFIG.sheetName) : spreadsheet.getSheets()[0]
  if (!sheet) throw new Error('曲一覧シートがありません')
  const [headers, ...rows] = sheet.getDataRange().getDisplayValues()
  const column = name => {
    const index = headers.map(value => value.trim()).indexOf(name)
    if (index < 0) throw new Error('列がありません: ' + name)
    return index
  }
  const cols = ['曲番', '曲名', 'アーティスト名', '曲URL', '難易度'].map(column)
  const folder = DriveApp.getFolderById(CONFIG.folderId)
  const files = folder.getFiles()
  const byName = new Map()
  while (files.hasNext()) {
    const file = files.next()
    const name = file.getName()
    if (!name.toLowerCase().endsWith('.txt')) continue
    if (byName.has(name)) throw new Error('ファイル名が重複しています: ' + name)
    byName.set(name, file)
  }
  const ids = new Set()
  const songs = []
  const entries = []
  rows.forEach((row, index) => {
    const [number, title, artist, youtubeUrl, level] = cols.map(col => row[col].trim())
    if (!number) return
    const rawId = number.replace(/\.txt$/i, '')
    const id = Number(rawId)
    if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id <= 0 || ids.has(id) || !title || !youtubeUrl) {
      throw new Error('曲情報が不正です: ' + (index + 2) + '行目')
    }
    const file = byName.get(rawId + '.txt') || byName.get(String(id).padStart(3, '0') + '.txt') || byName.get(id + '.txt')
    if (!file) throw new Error('譜面ファイルがありません: ' + number)
    const txtContent = file.getBlob().getDataAsString('UTF-8')
    if (!txtContent.trim()) throw new Error('譜面ファイルが空です: ' + number)
    ids.add(id)
    const song = { id, title, artist: artist || null, youtubeUrl, level: level || null }
    songs.push(song)
    entries.push({ path: 'songs/' + id + '.json', mode: '100644', type: 'blob', content: JSON.stringify({ ...song, txtContent }) + '\n' })
  })
  if (!songs.length) throw new Error('空の曲一覧は公開しません')
  songs.sort((a, b) => a.id - b.id)
  entries.push({ path: 'songs.json', mode: '100644', type: 'blob', content: JSON.stringify(songs) + '\n' })

  // 1つのスナップショットとしてコミット。既存のワークフロー等は保持する。
  const refPath = '/git/refs/heads/' + encodeURIComponent(CONFIG.branch)
  const head = githubRequest_('get', refPath).object.sha
  const base = githubRequest_('get', '/git/commits/' + head).tree.sha
  const root = githubRequest_('get', '/git/trees/' + base)
  const newCharts = githubRequest_('post', '/git/trees', { tree: entries }).sha
  const previous = root.tree.find(entry => entry.path === 'charts')
  if (previous && previous.sha === newCharts) {
    Logger.log('変更なし: ' + songs.length + '曲')
    return
  }
  const newRoot = githubRequest_('post', '/git/trees', {
    base_tree: base,
    tree: [{ path: 'charts', mode: '040000', type: 'tree', sha: newCharts }],
  }).sha
  const commit = githubRequest_('post', '/git/commits', {
    message: 'Update practice charts',
    tree: newRoot,
    parents: [head],
  }).sha
  // force:false により、並行更新を上書きしない。
  githubRequest_('patch', refPath, { sha: commit, force: false })
  Logger.log('更新完了: ' + songs.length + '曲')
}
