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
| npc | 自動送出A，B為可切換翻譯；先等3秒，再輸入指定秒數。空白預設7秒，0為不顯示輸入動畫。按開始解謎只建立紀錄；開啟共用聊天室時才啟動首訊計時，首則只等3秒，不必先點進該角色對話。 |
| player | 點擊送出A，不自動送出。 |
| choose | 顯示 A／B 兩個玩家選項，選定後只送出該句，再接下一列；B 不作翻譯，暫無分支。 |
| os | 點擊繼續的旁白，不加入訊息紀錄。 |
| hint | 本階段停止，顯示A，啟用本階段task，完成後顯示下一階段入口。 |
| button_block | 操作區顯示訊息A事件按鈕，等待事件明確回報完成後才繼續下一列。 |
| button_nonblock | 操作區顯示訊息A事件按鈕，立即繼續下一列；按鈕保留至本章結束，不送出玩家訊息。 |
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

測試選單可透過 `testCheckpoints: [{ label: '第一章（剛獲得道具）', stage: 1, at: 'hint' }]` 新增章內節點。此選項重建該章提示之前的對話、停在 hint／hint_read，並執行 onHint 發放缺少的道具。觀看與任務紀錄從空白重建，既有道具、集章與聊天室建立時間保留；狀態與道具一併儲存，失敗則回復原紀錄。不需要建立下一章劇本。

## 事件按鈕

`button_block`、`button_nonblock` 共用操作區的按鈕外觀，依 CSV 順序排列；後接 `hint` 時按鈕在上、提示在下。`button_unblock` 相容為 `button_nonblock`。NPC 段落後仍先確認已讀，才顯示事件按鈕。按鈕不加入對話泡泡，也不代表玩家發言。

每章以 `buttons: { '列ID': async (api, { rowId, stage }) => ... }` 綁定可重複呼叫的事件。未綁定時按鈕停用；事件進行中鎖定事件按鈕以避免重複觸發。阻擋型必須回傳 `true` 或 `{status: 'completed'}` 才會前進，取消或拋錯留在原列；非阻擋型不改變主劇本位置。重置、重新載入或切換帳號後，舊事件的完成結果不再推進劇情。事件自有的視窗及非同步副作用仍須由事件實作處理取消與生命週期。

## Molly 小遊戲

`molly-handsome.js` / `.css` 是獨立視窗。`await MollyHandsome.open()` 回傳 `{status: 'completed'}` 或 `{status: 'cancelled'}`；重複開啟沿用目前 Promise，`MollyHandsome.close()` 取消並清除動畫。它不讀寫神社進度，也不發放提示。岡山第二章以第 7 列事件呼叫，停止該關 runtime 時關閉遊戲。

每次成功點擊後重新隨機位置與方向；第 1–7 顆靜止，第 8–12／13–16／17–20 顆依序以活動區短邊每秒 0.18／0.42／0.82 倍移動，邊界反彈。移動按鈕只接受滑鼠／觸控 pointerdown 計次，不接受 Enter／空白鍵或 click 啟動，並排除 Tab 聚焦；返回按鈕保留鍵盤操作。中途退出不存次數。

測試 checkpoint 可選配 `prepare(api)`，在同一次跳章儲存交易內設定道具與狀態；`api.setDeviceProgress(key, value)` 設定裝置進度。岡山「第二章（開始解謎）」給齊道具並標記兩份教學已讀，停在第二章 hint；不保留後續打卡或答案送出紀錄。

岡山提示選擇器在 `stories/岡山神社/hint-choice.js` / `.css`，只回傳選擇或取消；`onSelect(name)` 必須保存成功回傳 true，否則留在視窗重試。神社流程以 `okayama-hint-earned-N` 保存已取得資格，`okayama-hint-遺構名稱` 保存已領提示，兩者數量差代表尚未領取的資格。關閉或重登後仍可續領；領取後下一次需重玩，全部領完則只顯示已停用選項，不再要求重玩。成功通知使用 `notifications/notice.js`。雷達讀取神社 `radar.hints` 及 `hintKeyPrefix`，右上選單只列已解鎖遺構，一次顯示一類黃點；每點表示搜尋位置，不代表遺構件數。`note` 可附單點備註。

## 岡山第三章與完成

清單答對時，同一次保存寫入 `okayama-checklist-submitted` 並移除清單；失敗回復道具及完成狀態，成功才關閉清單並顯示核對通知。第二章 hint 的「繼續劇情」接第三章 CSV。

測試跳章的 `config.rebuild(api, player)` 在保存交易內重建道具與進度。重置及第一章開頭沒有 player，rebuild 仍會執行以回收清單，雷達保留；第一章取得道具節點兩項教學未讀；第二章起兩項已讀且補齊道具；第三章起清單移除，答案及三處打卡已完成。新 `api.removeItem(name)` 可移除物件，失敗由跳章交易回復。

`completionNotice: { message, delayMs }` 配合 `api.finish()`：end 後前景等待指定時間，透過共用 notifications 顯示一次通知；確認後保存不再出現，未確認重登可再顯示，重置／切帳號取消舊通知及倒數。岡山為 3000ms；完成時解鎖五種雷達提示，雷達底部顯示完成文字，A／B／C 改用 `radar.completedLabels` 地名。

已開始但尚未建立 player 的存檔，登入及模式切換時不提前播放；開啟共用聊天室才一起啟動所有已建立角色，避免列表因另一位角色先開啟而不顯示新對話。

岡山神社已開放一般模式，列入解謎完成總數；未打卡仍須先到神社打卡。測試模式的重置／跳章、作弊打卡與雷達拖曳模擬維持測試者限定。`tests/chat/okayama-public.cjs` 使用一般帳號及模擬 GPS 訊號，經正常打卡按鈕驗證三章完整流程，Firebase 為測試替身、不寫入雲端資料。

測試／一般模式共用同一份進度及行囊。`itemRequirements` 宣告關卡道具合法持有的狀態；登入載入或模式切換時會透過可回復的儲存交易清除不合時點的舊道具。岡山清單只在第一章正式發道具後至第二章核對前保留，雷達不受此回收規則影響。
