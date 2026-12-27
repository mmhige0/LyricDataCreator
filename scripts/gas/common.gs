// Google Drive / スプレッドシートを公開済み譜面の管理元とする。
const CONFIG = {
  spreadsheetId: 'replace-with-spreadsheet-id',
  sheetName: '',
  folderId: 'replace-with-folder-id',
  repository: 'mmhige0/songtypingtheater-charts',
  branch: 'main',
  rankingSongsUrl: 'https://ranking.kayomodoki.com/api/v1/songs', // 空文字でシートの曲情報を使用
}

function githubRequest_(method, path, body) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_CHARTS_TOKEN')
  if (!token) throw new Error('GITHUB_CHARTS_TOKEN が未設定です')
  const options = {
    method: method,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    muteHttpExceptions: true,
    followRedirects: false,
  }
  if (body !== undefined) {
    options.contentType = 'application/json'
    options.payload = JSON.stringify(body)
  }
  const response = UrlFetchApp.fetch('https://api.github.com/repos/' + CONFIG.repository + path, options)
  const status = response.getResponseCode()
  if (status < 200 || status >= 300) throw new Error('GitHub API failed: ' + method + ' ' + path + ' (' + status + ')')
  return JSON.parse(response.getContentText())
}
