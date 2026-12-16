# 共用對話播放器

`player.js`、`player.css` 必須搭配 `csv.js` 使用。播放器不讀寫任何神社進度或道具紀錄。

CSV 必要欄位：`編號,說話者,類型,訊息A`。目前僅支援 `talk`，編號不得重複，訊息不得空白。空白說話者不顯示名牌。支援 UTF-8／Big5。

選填 `紅字A`：同一列「訊息A」中每一處完全相同的字串皆標紅；留空則正常顯示。逐字播放與點擊展開整句都保留標色，不將 CSV 文字當作 HTML。

```js
const controller = new AbortController();
const result = await DialoguePlayer.play({
  container: document.querySelector('.dialogue-host'), // 已掛載，作為生命週期與焦點歸屬
  file: 'stories/岡山神社/岡山雷達1.csv',
  portrait: { enabled: false }, // 必填；false 不建立圖片或讀取立繪
  signal: controller.signal,
});
if (result.status === 'completed') {
  // 呼叫端自行儲存與推進劇情；也應處理存檔失敗。
}
```

使用立繪時傳入 `portrait: { enabled: true, src: '圖片路徑' }`。圖片會顯示在對話框上方，載入失敗時隱藏並繼續文字。

介面使用瀏覽器 Popover top layer，固定在 viewport 下緣，獨立於呼叫端容器的寬度、捲動與裁切。桌面最大寬度 900px，手機保留左右邊距與底部安全區；不佔用呼叫端版面。容器若位於 modal dialog 內，保留其焦點歸屬以確保按鈕可操作，但不受 dialog 的外框尺寸限制。

逐字顯示中點擊會顯示整句，下一次點擊才進入下一句。最後一句顯示完仍須再點一次才回報 `completed`。尊重系統減少動態效果設定。

`cancelled` 表示中途停止；`error` 帶有 error 物件，表示設定或劇本錯誤。結果只回傳一次。關閉父層 dialog、移除容器或 signal abort 都會取消。呼叫端關閉畫面時應同步呼叫 `controller.abort()`，以處理快速關閉再開啟；同一容器的新播放也會取消前一次。

岡山使用方式由 `stories/岡山神社/scenario.js` 的 radar 與 checklist 設定指定；觀看完成與三點打卡紀錄儲存在該聊天室 player.deviceProgress，重置劇情時一起清除。第一章 readRequirements 同時需要雷達與清單教學完整播放並成功儲存，順序不限；中途關閉或存檔失敗都不算完成，兩者完成後聊天室才顯示「繼續劇情」。三點打卡與此閱讀條件分開。
