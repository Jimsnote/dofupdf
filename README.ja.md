# DofuPDF — サーバーへ1バイトも送らない、ブラウザ完結のPDFツール

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![Website](https://img.shields.io/badge/Website-dofupdf.com-2ea44f)](https://dofupdf.com/)

**[DofuPDF](https://dofupdf.com/)** は、ファイルを外部サーバーにアップロードせず、ブラウザ内（WebAssembly）だけで完結する日本市場向けのPDFツール集です。パスワード保護・解除、完全黒塗り（墨消し＋メタデータ消去）、電子印鑑生成と契印・割り印、電帳法リネーム、提出前チェック、領収書A4まとめ印刷、圧縮・結合・分割・変換など **14ツール** を提供します。

## 🔗 オンラインツール（インストール・登録不要）

* 🏠 [DofuPDF ホーム](https://dofupdf.com/) / [ツール一覧](https://dofupdf.com/tools/)
* 🔒 **保護・墨消し**: [PDF保護](https://dofupdf.com/protect-pdf/) · [ロック解除](https://dofupdf.com/unlock-pdf/) · [PDF黒塗り・完全墨消し](https://dofupdf.com/redact-pdf/)
* 🧾 **経理・提出書類**: [電帳法リネーム](https://dofupdf.com/invoice-rename/) · [提出前PDFチェック](https://dofupdf.com/pdf-check/) · [領収書まとめ印刷](https://dofupdf.com/receipt-sheet/) · [PDF圧縮](https://dofupdf.com/compress-pdf/)
* 💮 **押印・署名**: [契印・割り印（電子印鑑生成対応）](https://dofupdf.com/hanko-pdf/) · [PDFに署名](https://dofupdf.com/sign-pdf/)
* 📂 **整理・変換**: [PDF結合](https://dofupdf.com/merge-pdf/) · [PDF分割](https://dofupdf.com/split-pdf/) · [ページ整理](https://dofupdf.com/organize-pdf/) · [JPGをPDFに](https://dofupdf.com/jpg-to-pdf/) · [HEICをPDFに](https://dofupdf.com/heic-to-pdf/)
* 📚 [PDFパスワードのまとめ（ハブ）](https://dofupdf.com/pdf-password/)
* 💳 [料金（単一ファイル・3件以内無料 / Pro買い切り ¥4,980 税込）](https://dofupdf.com/pricing/)

## DofuPDF Pro（買い切り ¥4,980・税込）

全14ツールの単一ファイル処理と、まとめて処理3ファイルまでは無料です。4〜50ファイルの一括処理と設定プリセット保存は、Dodo Payments 経由の買い切りライセンス **Pro（¥4,980・税込、3台まで）** で解放されます。

* 一括保護・解除・パスワード変更（4〜50件/回＋名前ルール・ログCSV）
* 一括PDF圧縮（4〜50件/回＋削減率・ログCSV）
* 電帳法リネーム Pro（4〜50件/回のZIP書き出し、抽出プレビューは無料）
* 一括メタデータ消去・全ページ画像化（4〜50件/回＋ログCSV）
* ブラウザ内（`localStorage`）プリセット保存（電子印鑑5件・取引先10件・保護権限5件）

別タブでライセンスを有効化すると、開いているツール画面も再読み込みなしで自動的に解放されます。PDFファイルとパスワードがネットワークへ送信されることはありません。

## 仕組み：なぜアップロードが不要なのか

一般的なオンラインPDFツールはファイルをサーバーへ送信して処理します。DofuPDFは逆で、**qpdf / Ghostscript / pdf-lib / pdf.js / Tesseract / libheif をブラウザ内で直接実行し、ファイルは端末内（RAM上）だけで処理**します。

確認方法は簡単です。

1. 任意のツールページを開く（例：[PDF黒塗り・完全墨消し](https://dofupdf.com/redact-pdf/)）
2. Wi-Fiをオフにする
3. そのままPDFを選択して処理 → オフラインでも動作します

DevTools（F12 → Network）で観察しても、ファイル送信は0件です。

## 🛠️ 技術スタック

* **Framework:** Next.js 15（App Router / 静的エクスポート）+ TypeScript
* **PDFエンジン:** qpdf / Ghostscript（WebAssembly）、pdf-lib、pdfjs-dist v6、tesseract.js（eng+jpn）、heic-to/csp（LGPL-3.0）
* **配信・認証:** Cloudflare Workers Static Assets + サイトWorker（23件の410応答＋Dodo Payments公開ライセンスAPIプロキシ）+ Workers KV（ハッシュ済み端末枠管理）

## 開発

```bash
npm install        # postinstall でWASM/言語パックを public/ に配置
npm run dev        # ローカル開発（http://localhost:3000）
npm run build      # 静的エクスポート（out/）
npm run check:lang # 日本語コピー混入チェック
npm run check:copy # コピーベースライン検査
```

テスト・デプロイ、コピーガードなどの運用ルールは [AGENTS.md](./AGENTS.md) を参照してください。

## 📖 ガイド（全25編・一部抜粋）

* [PDFを完全に黒塗り・墨消しする方法](https://dofupdf.com/guides/how-to-redact-pdf/)
* [請求書PDFを電帳法の形に一括リネームする方法](https://dofupdf.com/guides/how-to-rename-invoice-pdfs/)
* [PDFを提出する前に条件に合うか確かめる方法](https://dofupdf.com/guides/how-to-check-pdf-before-submitting/)
* [PDFに契印・割り印を押す方法](https://dofupdf.com/guides/how-to-add-hanko-seal-to-pdf/)
* [領収書をA4用紙1枚にまとめて印刷する方法](https://dofupdf.com/guides/how-to-print-receipts-on-one-a4/)
* [PDFにパスワードをかける方法（Windows / Mac / スマホ）](https://dofupdf.com/guides/pdf-password-kake-windows/)
* [脱PPAP：パスワード付きPDFで送る方法](https://dofupdf.com/guides/ppap-pdf-password/)

## ライセンス

GNU Affero General Public License v3.0（AGPL-3.0）。Ghostscript WASM を含むため。
