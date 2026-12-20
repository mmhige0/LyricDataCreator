// 毎日チェックし、変更がある場合にだけスナップショットをコミットする。
function main() {
  const lock = LockService.getScriptLock()
  lock.waitLock(30000)
  try {
    publishCharts_()
  } finally {
    lock.releaseLock()
  }
}

// 初回設定時に手動実行する。同じmainトリガーは置き換える。
function installDailyTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(trigger => trigger.getHandlerFunction() === 'main')
    .forEach(trigger => ScriptApp.deleteTrigger(trigger))
  ScriptApp.newTrigger('main').timeBased().everyDays(1).atHour(3).inTimezone('Asia/Tokyo').create()
}

function readJsonBlob_(sha) {
  const blob = githubRequest_('get', '/git/blobs/' + sha)
  if (blob.encoding !== 'base64') throw new Error('Unsupported GitHub blob encoding')
  return JSON.parse(Utilities.newBlob(Utilities.base64Decode(blob.content.replace(/\s/g, ''))).getDataAsString('UTF-8'))
}

function normalizeId_(raw) {
  const text = String(raw)
  const id = Number(text)
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid song ID: ' + text)
  return id
}

function readRankingMetadata_() {
  const result = new Map()
  if (!CONFIG.rankingSongsUrl) return result
  const limit = 100
  let total = null
  for (let page = 1; ; page++) {
    const response = UrlFetchApp.fetch(CONFIG.rankingSongsUrl + '?page=' + page + '&limit=' + limit + '&sort=id&dir=asc', { muteHttpExceptions: true })
    if (response.getResponseCode() !== 200) throw new Error('Ranking API failed: ' + response.getResponseCode())
    const body = JSON.parse(response.getContentText())
    if (!Array.isArray(body.songs) || !Number.isSafeInteger(body.total) || body.total < 0 || (total !== null && total !== body.total)) {
      throw new Error('Invalid ranking catalog')
    }
    total = body.total
    if (body.songs.length !== Math.min(limit, Math.max(0, total - (page - 1) * limit))) throw new Error('Incomplete ranking catalog')
    body.songs.forEach(song => {
      const id = normalizeId_(song.gameSongId)
      if (result.has(id) || typeof song.title !== 'string' || !song.title.trim()
        || (song.artist !== null && typeof song.artist !== 'string')
        || (song.level !== null && typeof song.level !== 'string')) throw new Error('Invalid ranking song: ' + id)
      result.set(id, { title: song.title, artist: song.artist, level: song.level })
    })
    if (result.size >= total) return result
  }
}

function getVideoId_(url) {
  // GAS does not provide browser URL APIs in every runtime.
  const match = String(url).match(/(?:youtu\.be\/|[?&]v=|youtube\.com\/(?:embed|shorts|live)\/)([A-Za-z0-9_-]{11})(?:[^A-Za-z0-9_-]|$)/)
  return match ? match[1] : String(url)
}

function publishCharts_() {
  // Pin all reads to one commit. Missing protection configuration is a hard error.
  const refPath = '/git/refs/heads/' + encodeURIComponent(CONFIG.branch)
  const head = githubRequest_('get', refPath).object.sha
  const base = githubRequest_('get', '/git/commits/' + head).tree.sha
  const root = githubRequest_('get', '/git/trees/' + base)
  const protection = root.tree.find(entry => entry.path === 'protected-song-ids.json' && entry.type === 'blob')
  const previous = root.tree.find(entry => entry.path === 'charts' && entry.type === 'tree')
  if (!protection || !previous) throw new Error('Supabase CSV と protected-song-ids.json を先に登録してください')
  const rawProtected = readJsonBlob_(protection.sha)
  if (!Array.isArray(rawProtected)) throw new Error('protected-song-ids.json must be an array')
  const protectedIds = new Set(rawProtected.map(normalizeId_))
  if (protectedIds.size !== rawProtected.length) throw new Error('Duplicate protected ID')
  const oldTree = githubRequest_('get', '/git/trees/' + previous.sha + '?recursive=1')
  if (oldTree.truncated) throw new Error('Incomplete chart tree')
  const oldFiles = new Map(oldTree.tree.filter(entry => entry.type === 'blob').map(entry => [entry.path, entry.sha]))
  if (!oldFiles.has('songs.json')) throw new Error('Existing song list is missing')
  const oldList = readJsonBlob_(oldFiles.get('songs.json'))
  if (!Array.isArray(oldList)) throw new Error('Invalid existing song list')
  const oldSongs = new Map(oldList.map(song => [normalizeId_(song.id), song]))
  if (oldSongs.size !== oldList.length) throw new Error('Duplicate song ID in existing list')
  for (const id of protectedIds) {
    if (!oldSongs.has(id) || !oldFiles.has('songs/' + id + '.json')) throw new Error('Protected chart missing: ' + id)
  }

  const stateFile = root.tree.find(entry => entry.path === 'drive-sync-state.json' && entry.type === 'blob')
  const oldState = stateFile ? readJsonBlob_(stateFile.sha) : {}
  if (!oldState || typeof oldState !== 'object' || Array.isArray(oldState)) throw new Error('Invalid Drive sync state')
  const state = {}

  const ranking = readRankingMetadata_()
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
    const id = normalizeId_(rawId)
    const ranked = ranking.get(id)
    const meta = ranked || { title, artist: artist || null, level: level || null }
    if (ids.has(id) || !meta.title || !youtubeUrl) throw new Error('曲情報が不正です: ' + (index + 2) + '行目')
    ids.add(id)
    const path = 'songs/' + id + '.json'
    const song = { id, title: meta.title, artist: meta.artist, youtubeUrl, level: meta.level }

    const old = oldSongs.get(id)
    const sha = oldFiles.get(path)
    let usePrevious = protectedIds.has(id)
    let file = null
    if (usePrevious) {
      // A different video may invalidate the saved timings. Require manual review.
      if (getVideoId_(old.youtubeUrl) !== getVideoId_(youtubeUrl)) throw new Error('Protected chart video changed: ' + id)
      song.youtubeUrl = old.youtubeUrl
    } else {
      file = byName.get(rawId + '.txt') || byName.get(String(id).padStart(3, '0') + '.txt') || byName.get(id + '.txt')
      if (!file) throw new Error('譜面ファイルがありません: ' + number)
      state[id] = { fileId: file.getId(), modifiedAt: file.getLastUpdated().getTime() }
      const last = oldState[id]
      // Only read TXT content when the Drive file changes or the song is new.
      usePrevious = Boolean(old && sha && last && last.fileId === state[id].fileId && last.modifiedAt === state[id].modifiedAt)
    }
    if (usePrevious) {
      if (['id', 'title', 'artist', 'youtubeUrl', 'level'].every(key => old[key] === song[key])) {
        entries.push({ path, mode: '100644', type: 'blob', sha })
      } else {
        const oldChart = readJsonBlob_(sha)
        if (oldChart.id !== id || (!Array.isArray(oldChart.scoreEntries) && typeof oldChart.txtContent !== 'string')) {
          throw new Error('Invalid existing chart: ' + id)
        }
        entries.push({ path, mode: '100644', type: 'blob', content: JSON.stringify({ ...oldChart, ...song }) + '\n' })
      }
    } else {
      const txtContent = file.getBlob().getDataAsString('UTF-8')
      if (!txtContent.trim()) throw new Error('譜面ファイルが空です: ' + number)
      entries.push({ path, mode: '100644', type: 'blob', content: JSON.stringify({ ...song, txtContent }) + '\n' })
    }
    songs.push(song)
  })
  if (!songs.length) throw new Error('空の曲一覧は公開しません')
  for (const id of protectedIds) {
    if (!ids.has(id)) throw new Error('Protected chart absent from spreadsheet: ' + id)
  }
  songs.sort((a, b) => a.id - b.id)
  entries.push({ path: 'songs.json', mode: '100644', type: 'blob', content: JSON.stringify(songs) + '\n' })

  const newCharts = githubRequest_('post', '/git/trees', { tree: entries }).sha
  const stateContent = JSON.stringify(state) + '\n'
  const stateUnchanged = stateFile && JSON.stringify(oldState) + '\n' === stateContent
  if (previous.sha === newCharts && stateUnchanged) {
    Logger.log('変更なし: ' + songs.length + '曲')
    return
  }
  const newRoot = githubRequest_('post', '/git/trees', {
    base_tree: base,
    tree: [
      { path: 'charts', mode: '040000', type: 'tree', sha: newCharts },
      { path: 'drive-sync-state.json', mode: '100644', type: 'blob', content: stateContent },
    ],
  }).sha
  const commit = githubRequest_('post', '/git/commits', {
    message: 'Update practice charts',
    tree: newRoot,
    parents: [head],
  }).sha
  githubRequest_('patch', refPath, { sha: commit, force: false })
  Logger.log('更新完了: ' + songs.length + '曲（保護: ' + protectedIds.size + '曲）')
}
