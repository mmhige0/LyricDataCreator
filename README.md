# Lyric Data Creator

YouTube 動画に合わせて歌詞のタイミングデータを作成・練習する Web アプリケーションです。

Next.js の静的エクスポートを Cloudflare Workers Static Assets で配信し、ひらがな変換と曲名抽出のみ Worker で処理します。練習機能は公開済みの JSON を使用し、PostgreSQL は不要です。

## 開発

`npm ci` の後、`npm run dev` で画面開発、`npm run test` で検証できます。APIを含むローカル確認は `.env.example` を `.dev.vars` にコピーして値を設定し、`npm run preview` を実行します。譜面なしでもビルド可能です。

## 初回データ移行

1. Private リポジトリ `mmhige0/songtypingtheater-charts` をクローンし、初期ブランチを main にする。
2. Supabase の `song` テーブルを全件CSV出力する。必須列は `id,title,artist,youtubeUrl,level,scoreEntries`（その他の列は無視）。CSVはローカルに保存し、公開リポジトリに置かない。
3. 保護する曲のCSV上のID（シートの曲番号と一致させる）をJSON配列で用意する。例: `[1, "002", 50]`。保護が不要な場合だけ `[]` とする。
4. LyricDataCreator のリポジトリで以下を実行し、生成されたファイルを確認する。CSVの `scoreEntries` は時刻・歌詞を変更せず保存する。既存の出力は上書きしない。

```powershell
node scripts/import-supabase-csv.mjs C:/work/song.csv C:/work/protected-song-ids.json ../songtypingtheater-charts
```

5. **Private** リポジトリで、生成された `charts/` と `protected-song-ids.json` をコミットして push する。CSVそのものはコミット不要。
6. 旧DBのIDとシートの曲番、保護曲の動画URLが一致していることを確認する。旧DBのIDは自動採番だったため、番号が違う場合は日次同期を有効にする前に対応関係を修正する。

## 本番デプロイ

1. Private リポジトリの `.github/workflows/deploy.yml` に `scripts/deployment/deploy.yml` を配置する。Private リポジトリの Actions Secrets に `CLOUDFLARE_API_TOKEN`（Workers Scripts: Edit など必要な最小権限）と `CLOUDFLARE_ACCOUNT_ID` を設定する。
2. 初回は LDC の移行ブランチ名を `source_ref` に指定して Private 側のワークフローを手動実行する。main への反映前に検証できる。自動デプロイは初期状態で無効。
3. 新規 Worker `lyric-data-creator` に `YAHOO_APP_ID` と `GEMINI_API_KEY` を Workers Secrets として設定する。必要に応じて `GEMINI_MODEL` も設定する。まず workers.dev のURLでエディタ・練習・APIを確認してから `ldc.kayomodoki.com` のカスタムドメインを Vercel から付け替える。
4. ドメイン切替と動作確認後に移行PRを main にマージする。Private リポジトリに Actions Variable `AUTO_DEPLOY_ENABLED=true` を設定すると、譜面更新時に自動デプロイされる。
5. LDC リポジトリに Actions Variable `CHARTS_REPOSITORY`（Private リポジトリ名）と Actions Secret `CHARTS_DEPLOY_TOKEN`（同リポジトリのみ Actions: Write の fine-grained PAT）を設定すると、LDC の main 更新時にも Private 側のデプロイが起動する。
6. Vercel と Supabase は切替確認・バックアップ後に廃止する。

## 日次同期（GAS）

1. Google Apps Script に `scripts/gas/common.gs` と `scripts/gas/importSongs.gs` を登録し、CONFIG のスプレッドシート、Drive フォルダ、リポジトリ名を設定する。GAS の「サービス」から Drive API（v3、識別子 `Drive`）を追加し、`scripts/gas/appsscript.json` の OAuth スコープをマニフェストに反映する（他の用途と共用しているプロジェクトでは既存設定・スコープと統合）。デフォルト以外の Google Cloud プロジェクトを使用する場合は Drive API を有効化する。GAS のスクリプトプロパティに Private リポジトリのみを対象とした Contents: Read and write の fine-grained PAT を `GITHUB_CHARTS_TOKEN` として保存する。
2. 初回CSV取り込みと保護リストの確認後、GAS の `main` を手動実行して同期結果を確認する。最初の同期では非保護曲のDrive譜面を確認して公開データに反映する。以降はDrive APIでファイルID・更新日時を一括取得（最大1,000件/ページ）し、変更曲のみ25件ずつ並行ダウンロードする。
3. `installDailyTrigger` を一度実行すると、毎日日本時間3時台に `main` が実行される（既存の同名トリガーを置換）。従来のインポート・難易度更新用トリガーは削除する。

- 曲番とYouTube URLはシート、譜面はDriveから取得する。曲名・アーティスト・難易度はランキングAPI `GET /api/v1/songs` を日次でページング取得し、曲番で照合する。未登録曲はシートの曲情報を使用する。曲名は空欄でも許容する。API取得が失敗・不完全な場合は同期全体を中止する。CONFIG の `rankingSongsUrl` を空文字にすればシートのみを使用する。
- 保護リストの曲についてはDriveのTXTを読み込まない。初回CSV由来の `scoreEntries` を保持し、曲名・アーティスト・難易度のみ更新する。曲URLが空欄の場合は既存の動画URL・譜面を保持する。空欄以外の動画IDが変わった場合、保護曲がシートや既存データから消えた場合、保護リストが欠損した場合は同期を中止する。
- 非保護曲はシートに掲載されているものを公開し、削除された行は次回公開から除外される。TXTがない、またはシートの曲URLが空欄の新規曲はスキップし、登録済み曲は譜面・動画URLを維持する（曲名等は更新可）。該当曲番号を原因別にログに出す。TXTが再出現した場合や曲URLが復元された場合はDriveファイルを読み直す。空ファイル・権限エラー・一時的な通信失敗などの場合は同期を中止する。
- `drive-sync-state.json` はGASがPrivateリポジトリに記録する管理情報であり、公開しない。譜面・曲情報に変更がなければデプロイしない。

## データ構成

Private リポジトリの `charts/songs.json` は曲一覧（ID、曲名、アーティスト、YouTube URL、難易度）、`charts/songs/{id}.json` は曲情報と元の譜面TXT（`txtContent`）またはSupabaseから移行した `scoreEntries` です。

本番ビルド時に `node scripts/stage-charts.mjs <private-repository>/charts` で検証・配置します。譜面は公開ソースリポジトリにはコミットしないでください。ただし練習利用者が読み取る静的データなので、配信先のJSONは公開されます。保護リストやDrive同期管理情報は配信されません。

曲一覧の検索・ソート・ランダム選曲はブラウザで処理します。曲別の従来URL `/songs/123/` は `/songs/play/?id=123` に転送されます。

将来投稿・承認を追加する場合は、未承認データを別保存先に保持し、承認された譜面のみ Private リポジトリに反映する方式を検討してください。GAS と承認処理で公開済みデータの正本を二重管理しないようにしてください。
