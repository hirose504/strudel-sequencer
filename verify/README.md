# 検証（rebuild/strudel-native）

作り直しの土台になる検証。実バンドル `@strudel/web@1.4.0` をヘッドレスChromeで動かし、
波形（destinationへのタップでキャプチャしたRMS／ピーク）で合否を測る。
結果の要約と仕様への反映は `../SPEC-rebuild.md` 第9節。

## 実行

```sh
cd verify
npm i puppeteer-core   # 初回のみ
node run.mjs           # 全ケース
node run.mjs a-keysaw-hold-choke   # 個別
```

- Chromeは環境変数 `CHROME` で指定。未指定なら custom.chrome-devtools コネクタの
  Chrome for Testing を探す。
- バンドル・サンプルマップ・サンプル実ファイルは初回に `.cache/` へダウンロードする
  （git管理外）。サンプルマップは実物で、ケースが使う音だけ `_base` を
  ローカルコピーに向けた縮小版を別に生成する（ヘッドレスChromeから公開Webに
  出られないVM事情と、再現性のため）。

## ケース

- `c-injected-ctx` / `c-noinject-closes`：AudioContext注入で自己close回避／無注入だと閉じる（1.4.0不具合の再現）
- `c-maps-resolve`：マップ3種で oh/rim/piano が解決するか（dirt単体には無い）
- `c-hush-and-marker`：グローバルhush差し替わり、名前空間hushで停止、無音マーカーのサイクル頭時刻
- `a-synth-cut-fails`：シンセ音はcutでチョークできない（仕様の前提を固定するケース）
- `a-piano-cut-chokes`：サンプル音はcutでチョークできる
- `a-keysaw-hold-choke`：波形をサンプル化＋`loop:1` で長押し、cutで離す。無音までの時間とクリック量
- `a-keysaw-multikey`：鍵ごとにcutグループを分ければ同時押しで互いに切らない
- `b-generated-sample`：生成した機械音をWAV化→Blob URL→`samples()` 登録。プレビューとパターンで同じ音
- `d-song-to-program`：単一曲モデル（レイヤー／16ステップ／和音／クォンタイズOFFの `.late()`）→プログラム生成→evaluate、配置は `queryArc` で厳密確認
