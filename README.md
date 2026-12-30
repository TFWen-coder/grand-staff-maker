# 大譜表五線譜產生器

用滑鼠在大譜表上點一下就能放音符，也可以聽一首鋼琴曲自動寫成樂譜的網頁。不需要安裝或建置，下載整個資料夾後用瀏覽器打開 `index.html` 就能用。

## 功能

- A4 直式（每頁 1 到 10 行）或橫式（每頁 1 到 7 行），可增加頁數
- 每行 1 到 6 小節，或不分小節（空白五線譜紙）
- 調號、拍號、速度、曲名、作曲者
- 全音符到十六分音符、附點、休止符、升降還原記號、和弦、自動連桿
- 聽鋼琴曲生成樂譜：選音檔、拖放檔案或用麥克風錄音，最長 10 分鐘
- 播放、復原、重做
- 存成 PDF、PNG、SVG

## 操作

- 點五線譜放音符；同一位置點不同高度變成和弦；點現有的音符會刪除
- 快速鍵：`1` 到 `5` 選時值、`.` 附點、`R` 休止符、`E` 橡皮擦、`Ctrl+Z` 復原、`Ctrl+Y` 重做

內容自動存在瀏覽器的 localStorage，換瀏覽器或清除資料就看不到，重要的譜請先存檔。

## 目前的限制

- 每個譜表同一時間只有一個聲部
- 聽寫會產生連結線，但不能手動加；沒有三連音
- 聽寫只適合鋼琴獨奏；有人聲、鼓或其他樂器時會寫錯很多音
- 聽寫的節奏對齊到十六分音符，速度很自由的演奏需要手動修改

## 聽寫怎麼運作

1. `listen.js` 在瀏覽器裡執行 Magenta 的 Onsets and Frames 鋼琴模型，找出每個音的音高和時間。聲音不會上傳。
2. `score.js` 找拍點、拍號、調號，分左右手，再把時間對齊成音符。

`model/` 是模型權重（約 41 MB，第一次聽寫時才載入），以 base64 存成 `.js`，這樣不架伺服器也能載入。

測試：`node tests/score.test.js`

## 授權

聽寫模型和 `vendor/` 裡的 [Magenta.js](https://github.com/magenta/magenta-js)、[TensorFlow.js](https://github.com/tensorflow/tfjs) 採 Apache License 2.0，見 `vendor/APACHE-2.0.txt`。

樂譜符號的外框取自 [Bravura](https://github.com/steinbergmedia/bravura) 字型，採 SIL Open Font License 1.1，見 `BRAVURA-LICENSE.txt`。
介面文字使用 Google Fonts 的 Noto Sans TC 與 Noto Serif TC，離線時改用系統字型。
