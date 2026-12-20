# Lyric Data Creator

YouTube 動画に合わせて歌詞のタイミングデータを作成・練習する Web アプリケーションです。

Next.js の静的エクスポートを Cloudflare Workers Static Assets で配信し、ひらがな変換と曲名抽出のみ Worker で処理します。練習機能は公開済みの JSON を使用し、PostgreSQL は不要です。

## 開発

`npm ci` の後、`npm run dev` で画面開発、`npm run test` で検証できます。APIを含むローカル確認は `.env.example` を `.dev.vars` にコピーして値を設定し、`npm run preview` を実行します。譜面なしでもビルド可能です。

## 本番デプロイ

1. Private リポジトリ（例: `mmhige0/songtypingtheater-charts`）を作成し、main を初期化する。
2. Google Apps Script に `scripts/gas/common.gs` と `scripts/gas/importSongs.gs` を登録し、CONFIG のスプレッドシート、Drive フォルダ、リポジトリ名を設定する。GAS のスクリプトプロパティに Private リポジトリのみを対象とした Contents: Read and write の fine-grained PAT を `GITHUB_CHARTS_TOKEN` として保存する。
3. GAS の `main` を実行し、譜面を初回登録する。曲番号はシートの数値として扱う（例: 001 → 1）。既存の練習 URL が旧DBのIDと異なる場合は切り替え前に対応関係を確認する。シートに載っている全曲が公開対象になり、削除された行は次回公開から除外される。欠損ファイルなどのエラー時は既存データを更新しない。
4. Private リポジトリの `.github/workflows/deploy.yml` に `scripts/deployment/deploy.yml` をコピーする。Private リポジトリの Actions Secrets に `CLOUDFLARE_API_TOKEN`（Workers Scripts: Edit など必要な最小権限）と `CLOUDFLARE_ACCOUNT_ID` を設定する。初回は LDC の移行ブランチ名を `source_ref` に指定して手動実行する。main への反映前に検証できる。
5. LDC リポジトリに Actions Variable `CHARTS_REPOSITORY`（Private リポジトリ名）と Actions Secret `CHARTS_DEPLOY_TOKEN`（同リポジトリのみ Actions: Write の fine-grained PAT）を設定すると、LDC の main 更新時にも Private 側のデプロイが起動する。
6. 新規 Worker `lyric-data-creator` に `YAHOO_APP_ID` と `GEMINI_API_KEY` を Workers Secrets として設定する。必要に応じて `GEMINI_MODEL` も設定する。まず workers.dev のURLでエディタ・練習・APIを確認してから `ldc.kayomodoki.com` のカスタムドメインを Vercel から付け替える。ドメイン切替と動作確認後に移行PRを main にマージし、Vercel と Supabase を廃止する（事前にバックアップを取得）。
7. GAS の時間主導トリガーを週1回に設定する。従来のインポートや難易度更新のトリガーは削除する。

### データ構成

Private リポジトリの `charts/songs.json` は曲一覧（ID、曲名、アーティスト、YouTube URL、難易度）、`charts/songs/{id}.json` は曲情報と元の譜面TXT（`txtContent`）です。エディタと同じパーサーを練習時に使用します。

本番ビルド時に `node scripts/stage-charts.mjs <private-repository>/charts` で検証・配置します。譜面は公開ソースリポジトリにはコミットしないでください。ただし練習利用者が読み取る静的データなので、配信先のJSONは公開されます。

曲一覧の検索・ソート・ランダム選曲はブラウザで処理します。曲別の従来URL `/songs/123/` は `/songs/play/?id=123` に転送されます。

将来投稿・承認を追加する場合は、未承認データを別保存先に保持し、承認された譜面のみ Private リポジトリに反映する方式を検討してください。GAS と承認処理で公開済みデータの正本を二重管理しないようにしてください。
