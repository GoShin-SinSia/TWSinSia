# 共用聊天室

## 新增一關

1. 在 `stories/新神社/` 放劇本、文章、圖片、個人頁JSON與 `scenario.js`。
2. 在 `scenario.js` 呼叫 `Chat.register(config)`；在 `card.html` 的共用腳本之後、`app.js` 之前載入該檔案。這是一次登錄，不需要改播放器或主程式的神社判斷。
3. `id` 為唯一英數小寫或連字號，`spotId` 對應地圖神社；各聊天室的訊息、任務、計時器與DOM互不共用。聊天列表共用。

最小範例：

```js
Chat.register({
  id: 'example', spotId: 999, title: '範例神社', initialProfile: 'initial',
  stages: [
    { label: '第一章', file: 'stories/範例/1.csv',
      task: { id: 'example-task', name: '目標', lat: 25, lng: 121, radius: 50 } },
    { label: '第二章', file: 'stories/範例/2.csv', onEnd: api => api.finish() },
  ],
});
```

`tests/chat/fixtures/scenario.js` 是可執行的第二關範例，正式頁面不會載入。

## CSV類型

欄位：`編號,類型,訊息A,訊息B,秒數,紅字`。同檔ID必須唯一。不要重排已發布劇本，現有存檔以列索引接續。事件則使用列ID定位。

| 類型 | 行為 |
|---|---|
| npc | 自動送出A，B為可切換翻譯；先等3秒，再輸入指定秒數。空白預設7秒，0為不顯示輸入動畫。新聊天室首則只等3秒。 |
| player | 點擊送出A，不自動送出。 |
| os | 點擊繼續的旁白，不加入訊息紀錄。 |
| hint | 本階段停止，顯示A，啟用本階段task，完成後顯示下一階段入口。 |
| hint_read | 在輸入區顯示A並停止。目前只提供提示展示，閱讀完成條件尚未接入，不啟用GPS任務。 |
| end | 本階段停止，不增加可見文字，呼叫本階段onEnd。不以EOF自動破關。 |
| blank | 無輸出，秒數必填。需在可見對話內等完整時間，離開重算。 |
| think | 只顯示輸入中而不送訊息；秒數必填，仍先等3秒。 |
| click_delete | 點擊後逐字刪除A，不送出。 |
| type | 等1秒後逐字輸入A並自動送出，B可翻譯。 |

每份劇本必須以唯一的hint、hint_read或end收尾；其後不得再有資料。hint必須有task，end必須有onEnd。缺檔、缺結束指令、錯誤事件ID會顯示錯誤，不默默完成或發獎勵。

## 階段與事件

各階段在 `stages` 陣列中分開：`file`、`label`、`task`、`onStart`、`onHint`、`onEnd`、`enter`、`after`、`edits`。

- `enter: { '列ID': api => ... }`：進入該列時執行。
- `after: { '列ID': api => ... }`：該列送出或點擊完成後執行。
- `edits: { '列ID': { blackoutMs: 1000 } }`：點擊刪字時先黑屏；離開回來可重播，不視為一次性資料事件。
- `onHint`：已讀完、正式啟用該任務時執行。
- `onEnd`：執行end時處理完結；延遲發放獎勵的毫秒數由這裡指定。

回呼為同步、可重建的狀態操作。共用API：`setName(name)`、`setProfile(profileId)`、`removeConversation()`、`finish({rewardDelayMs})`。一次性資料事件的完成記號存於 `player.effects`，重登不重複執行。測試跳章使用相同回呼，以重建模式計算結果，不顯示動畫或提前發獎勵。不要在回呼內直接操作DOM或另開計時器；新演出應接到共用能力或專屬模組，並提供可恢復的狀態。

`removeConversation`與`finish`不同：移除後仍可在聊天列表底部接續OS；finish才標記已完成。只有設定reward的關卡才會發放回憶型物件。

`reward: { name, image, caption }`為物件展示設定。等待只算目前可見頁面的一次完整倒數，背景或重整重新計時；已獲得的物件與已確認通知不會重複發放。

## 個人頁與文章

設定 `profileFile` 與 `initialProfile`。JSON結構：`{ profiles: {版本ID: {about, photo, following, posts}}, articles: [...] }`。

- following、posts是文章ID陣列，順序就是顯示順序。
- articles每筆包含id、title、author、handle、avatar、color（選填blue）、toolbar、eyebrow、file。
- photo包含label、src、width、height；backgroundColor可選填照片檢視區與控制列的底色，未指定使用白底，不影響標題列；bounds為去除透明留白後的 `[x,y,w,h]`；closeUp為初始放大區域（選填）；fillCharacter與fillPrefix控制入口填滿一行。
- 文章HTML只放正文，共用介面負責返回、作者與點讚。內容為專案內受信任檔案；載入時仍剔除腳本、事件屬性與外部嵌入。載入失敗可重試。
- profile切換後，舊文章入口與直接瀏覽都會失效。不需要個人頁素材的關卡可不提供profileFile。

## 存檔、接線與驗證

`Chat`負責關卡登錄、`chats.<id>`獨立存檔、共用聊天列表、行囊、GPS任務清單與測試模式。`legacyKey`與`migrate(player)`僅用於轉換先前關卡存檔。

目前保留 `shrine-chat.css` 作為共用樣式；已移除舊的三個專用JS，不保留兩套播放器。

測試指令（需Node、Playwright與Chrome；可用環境變數PLAYWRIGHT_MODULE、CHROME_PATH指定位置）：

```sh
node tests/chat/run.cjs
```

verify核對四章演出與重構前的185個基準點；lifecycle驗證第二關共用、舊存檔、GPS、存檔失敗、跳章與獎勵；integration載入真實card.html與firebase.js，但用本機Firebase替身，不讀寫雲端。所有截圖與較大的逐列紀錄輸出到暫存目錄，不加入正式網站。

## 解謎頁與集章門檻

聊天室關卡設定可使用 `maintenance: true`（維修）或 `development: true`（開發中）。一般模式均顯示灰色卡片及停用的狀態按鈕，不能進入；測試模式照常使用。維修保留完成統計，開發中則在兩種模式都排除於完成分子、分母與行囊完成數量之外，存檔不刪除。兩者同時設定時以開發中為準；重新開放時移除或關閉設定。

`quest-page.js` 將已登錄聊天室與有正文的既有劇情彙整為神社卡片，依神社編號排序，每座只計一次；暫不提供分類按鈕。未來新增內容不用手填另一份卡片名單。稻荷神社以101:reisai-15、101:senza-25、101:kowa-25三個既有解鎖紀錄全數存在作為完成條件，不更動原本日期或解鎖操作；其他普通短篇不自動算整座破關。聊天室以completed判定，既有問答／現場解謎以該神社的解謎完成狀態判定。集章與解謎進度分開。

新玩家需有該神社累積集章紀錄才能開始，既有started聊天室與已存在的解謎進度保留接續。一般打卡先顯示成功通知，確認後才播放非解謎短篇；聊天室任務打卡仍維持原流程，不發神社章。UID查詢仍在頁面底部正常捲動。

照片可選填 `firstOpen: { id, delayMs, backgroundColor }`。首次成功解碼、等滿delayMs且檢視器仍可見時，顯示closeUp及指定底色，記錄在 `player.photoViews[id]` 並儲存。後續直接全圖與預設白底；中途離開、切到背景或圖片失敗不消耗首次演出。重置劇情清除此記號。臺灣神宮燒毀照片使用3000ms與#d12b32；正常照片不設firstOpen。

聊天室可設定 `name` 與 `avatar`（頭貼路徑），頭貼共用於聊天列表、對話標題及個人頁。尚無結尾處理的章節列表只顯示重置與已提供章節，不顯示完結。

若代理執行環境啟動 Chrome 時中止，可在 Finder 雙擊 `tests/chat/run-local.command`，從一般 Terminal 執行相同測試。腳本優先使用 PATH 中的 Node 與專案 Playwright，找不到時嘗試 ChatGPT 隨附版本；亦可使用 NODE_BINARY、PLAYWRIGHT_MODULE、CHROME_PATH 指定位置。隨附版本路徑可能隨 ChatGPT 更新改變。

已從 Terminal 啟動獨立 CDP 測試 Chrome 時，設定 `CHROME_CDP_URL=http://127.0.0.1:9222` 再執行 `node tests/chat/run.cjs`，可連接既有瀏覽器執行測試與截圖。此選項只更改測試的瀏覽器連接方式。請使用獨立測試設定檔。
