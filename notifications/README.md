# 共用通知

載入 `notice.css` 與 `notice.js` 後，可在聊天室或其他畫面使用同款單按鈕通知。元件不讀取神社、道具或存檔；呼叫端管理條件與確認後的行為。

```js
const dialog = GoShinNotice.show({
  id: 'example-notice',
  message: '通知內容',
  buttonText: '知道了', // 可省略
  ariaLabel: '通知', // 可省略
  onClose() { /* 呼叫端自行處理 */ },
});
// 畫面離開、重置或登出時由呼叫端關閉。
dialog.close();
```

按鈕、Esc 與程式關閉皆只觸發一次 onClose，關閉後移除 DOM。相同 id 已開啟時回傳該視窗，避免重複堆疊。message 使用純文字。可選填 data 物件作為 dataset 標記，不影響外觀。

沿用原本收到物品與開啟聊天室通知的外觀：最大寬500px、小螢幕左右各24px，上下內距40px、左右24px，段落下方28px，按鈕內距6px／12px。
