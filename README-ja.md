***静的な、美しさ***

[English](README.md) | [日本語]

# MaterialBlue

[Hugo](https://gohugo.io/) と [Material Web](https://github.com/material-components/material-web) で構築された静的 Bluesky クライアントです。

## 機能

- **ログイン** — ハンドル・アプリパスワード・PDS でサインイン
- **タイムライン** — ホームタイムラインおよび会話スレッドの表示
- **投稿** — テキスト投稿と画像添付
- **通知** — 通知一覧の確認と既読管理
- **レスポンシブ UI** — Material Design 3 コンポーネントによるデスクトップ・モバイル対応

## 使用技術

| 役割 | 技術 |
|---|---|
| 静的サイトジェネレーター | [Hugo](https://gohugo.io/) v0.140.0 以上（extended） |
| UI コンポーネント | [@material/web](https://github.com/material-components/material-web)（`esm.sh` 経由） |
| Bluesky / AT Protocol | 公式・関連 SDK（`esm.sh` 経由） |
| フォント・アイコン | Google Fonts（Roboto / Google Sans, Material Symbols Outlined） |

> 実際の依存パッケージと固定バージョンは `layouts/_default/baseof.html` の `importmap` を参照してください。

## はじめかた

### 必要なもの

- Hugo extended v0.140.0 以上

### ローカル開発

```bash
git clone https://github.com/kons10/materialblue.git
cd materialblue
hugo server
```

ブラウザで `http://localhost:1313` を開きます。

### ビルド

```bash
hugo
```

`public/` ディレクトリに静的ファイルが出力されます。

## デプロイ

GitHub Pages・Cloudflare Pages・Netlify などの静的ホスティングに対応しています。

デプロイ前に `hugo.yaml` の `baseURL` を実際の URL に変更してください。

```yaml
baseURL: 'https://hogehoge.jp/'
```

このアプリケーションはドメイン直下の `/` に配置する必要があります。

## 使いかた

1. ブラウザでアプリを開きます
2. **ハンドル**（例：`user.bsky.social`）・**アプリパスワード**・**PDS** を入力します
   - アプリパスワードの発行：**Bluesky 設定 → プライバシーとセキュリティ → アプリパスワード**
3. サインインするとタイムラインが読み込まれます

> **プライバシー：** 認証情報は指定した PDS 以外には送信されません。セッション状態はブラウザ内にのみ保存されます。

## 構成

- `content/` — ページ定義
- `layouts/` — テンプレートおよび `importmap`
- `static/` — スタイル・スクリプト・翻訳リソース
- `hugo.yaml` — Hugo 設定ファイル

## 関連文書

- 設計方針・規約：[AGENTS.md](AGENTS.md)
- 仕様書・ロードマップ：`.docs/`

## ライセンス

[Apache License 2.0](LICENSE) のもとで公開されています。
