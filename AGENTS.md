# AGENTS.md — HYPER PARRY BOMB 開発ガイド

## 1. プロジェクト概要
- **タイトル**: HYPER PARRY BOMB（超加速ラリーアクション / 現行 `v5.2.26`）
- **ジャンル**: PC・スマホ両対応の2D見下ろし型・高速パリィ対戦アクションゲーム
- **構成**: ビルド不要の単一HTML構成（HTML / CSS / JS のすべてを `index.html` に集約）＋ PWA 対応
- **公開環境**: Vercel（本番 URL: `https://bom-ten-chi.vercel.app/`）
- **使用技術**: HTML5 Canvas 2D、Web Audio API、Firebase Realtime Database (SDK v10.12.2 compat)、WebRTC P2P (`RTCPeerConnection`)、Service Worker、IndexedDB / localStorage

## 2. ファイル構成と役割
- `index.html`: ゲーム本体（UI・スタイル・全クラス・オンライン同期・ゲームループを内包、約22,500行）
- `sw.js`: PWA 用 Service Worker（Network-first / 静的アセットキャッシュ `hyper-parry-bomb-v2.0.6`、ナビゲーション時は `./index.html` へフォールバック）
- `manifest.json`: PWA マニフェスト（フルスクリーン表示、アイコン・テーマカラー定義）
- `bgm.mp3`: デフォルト自動再生用 BGM ファイル（`BGM_FILE_PATH = 'bgm.mp3'`）
- `icon-192.png` / `icon-512.png`: PWA アプリアイコン
- `assets/img/ogp.png`: OGP / X（Twitter）カード用プレビュー画像（1200×630）
- `README.md`: リポジトリ名のみ記載

## 3. 実装済みの主な機能・ゲームモード
- **基本アクション**: 追尾ボムを範囲内で弾くパリィ（直前ジャストで超加速＆カーブ弾道）、空振り時 0.6 秒クールダウン、緊急ダッシュ、味方へのパス・ボススキル、連携コール
- **ソロモード**:
  - `1v1 DUEL`（CPU とのエンドレス1対1）
  - `ARENA SURVIVAL`（プレイヤー＋CPU3人の4人乱闘）
  - `VS MY GHOST`（自分のプレイスタイルを学習した分身 AI `GhostAIManager` との1対1）
  - `TUTORIAL`（コース選択式の実戦チュートリアル）
- **オンライン対戦（`ONLINE VERSUS` / `VersusManager`）**:
  - 最大10人、ホスト権威方式（WebRTC P2P 優先＋Firebase RTDB 自動フォールバック）、4桁コード / 招待リンク `?room=` / クイックマッチ / 公開ルーム一覧 / BOT埋め対応
  - 対戦形式: 通常 / トーナメント / グランプリ、チーム戦（VIP防衛・ハイリスク蘇生・共有残機）、ボスレイド（1 vs 全員）、感染モード、ホットポテト、ミステリー・ミューテーター、縮小アリーナ、サドンデス増殖、物理カスタム、マイプリセット（3枠）
  - 全20種ギミックステージ（ランダム含む）、全11種対戦アイテム、観戦モード（リアクション＆アイテム投下）、スキン＆パリィFX選択、ロビーチャット＆ルーム通算戦績
- **ランキング**: `duel` / `survival` の TOP 20（Firebase オンライン＋未接続時は `localStorage` の `LOCAL MODE` へ自動フォールバック）
- **音声・リプレイ・共有・設定**:
  - BGM（`bgm.mp3` / 内蔵シンセ / ローカル音声ファイルのカスタム読込＆IndexedDB保存）、Web Audio 効果音
  - 決着時スローリプレイ（KILLCAM）、最大12件のリプレイ保存（IndexedDB）＆ `MediaRecorder` による `.mp4` 動画書き出し、X共有＆リザルト画像生成
  - 音ゲー風の判定タイミング調整（5回タップ自動計測・`-150ms`〜`+150ms`）、画質プリセット、キーバインド変更、スマホ縦画面時の横向き回転ガイド（`OrientationManager`）

## 4. 外部連携・重要仕様（破壊厳禁）
- **Firebase 設定（`index.html` の `firebaseConfig`）**:
  - プロジェクト `hyper-parry-bomb` / RTDB `asia-southeast1` に接続。接続情報は変更・削除しないこと。
  - オンライン同期は `NetworkManager`（`.info/connected`, `.info/serverTimeOffset`）で管理。未接続時は `LOCAL MODE` へフォールバック。
- **Firebase RTDB データ構造**:
  - `rooms/{4桁コード}/`: `meta`（ルール・状態・`matchId`・`seriesInfo`・`activeArenaStage` 等）, `players/{uid}`, `inputs/{uid}`, `state`, `items`, `results`, `stats`, `rtc/{clientId}`（WebRTC シグナリング）, `specAction`, `chat`
  - `rooms/_public/{4桁コード}`: 公開ルーム一覧（ホスト切断時は `onDisconnect().remove()`）
  - `rooms/_ghosts/{key}`: ゴースト AI 学習データ共有プール
  - `rankings/{duel|survival}/{playerKey}`: オンラインランキング（`mirror` は対象外）
- **ブラウザ保存データ（互換性維持必須）**:
  - `localStorage`: `hyper_parry_bomb_client_uid`, `hyper_parry_bomb_player_name`, `hyper_parry_bomb_skin`, `hyper_parry_bomb_fx`, `hyper_parry_bomb_rank_v1_*`, `hyper_parry_bomb_pb_v1_*`, `hyper_parry_bomb_bgm_vol`, `hyper_parry_bomb_gfx_v1`, `hyper_parry_bomb_keys_v1`, `hyper_parry_bomb_ghost_v1`, `hyper_parry_bomb_timing_done_v1`, `hyper_parry_bomb_my_presets_v1`
  - `IndexedDB`: `HyperParryBombBGMDB`（store: `tracks`）、`HyperParryBombReplaysDB`（store: `replays`）
- **バージョン管理**:
  - アプリバージョンは `index.html` の `#appVersionBadge` と `APP_VERSION` の2箇所を同期更新し、アセット更新時は `sw.js` の `CACHE_NAME` も繰り上げること。

## 5. 開発・編集時のルール
- **事前の計画承認**: 大規模な変更や仕様変更を行う前には、必ず実装計画をユーザーに提示し承認を得てから着手すること。
- **既存互換性の厳守**: Firebase の接続設定・RTDB スキーマ、`localStorage` / `IndexedDB` の既存キー構造、モバイル表示（タッチ操作・横画面ガイド・`100dvh` / `safe-area`）・PWA 対応（`sw.js`, `manifest.json`）を勝手に壊さないこと。
- **変更範囲の最小化**: 指示された箇所に関係のない既存機能・UI・ゲームバランス設定（速度、判定幅、クールダウン等）を無断で変更しないこと。
- **検証の実施**: `index.html` 編集後は `<script>` 部分を抽出して `node --check` で構文エラーがないことを確認し、DOM ID の重複・欠落がないことも検証すること。
- **ドキュメント更新**: 機能追加や仕様変更が完了したタイミングで、ユーザーから依頼されたら本ファイル（`AGENTS.md`）も最新化すること。
