/* 臺灣神宮專屬流程。共用播放器不辨認章節編號、角色名或素材路徑。 */
Chat.register({
  id: 'taiwan', spotId: 301, title: '臺灣神宮', legacyKey: 'taiwanChat',
  maintenance: true,
  profileFile: 'chat/characters/kaito/profiles.json', initialProfile: 'initial',
  reward: { name: '回憶', image: 'stories/台灣神宮/memory.png', caption: '你拯救了一個彌留中的靈魂' },
  stages: [
    { // 第一階段：尋找狛犬。
      label: '第一章', file: 'stories/台灣神宮/台灣神宮1.csv',
      task: { id: 'taiwan-stage1-underground', name: '台灣神宮的柏犬', spotId: 301 },
    },
    { // 第二階段：先改名，抵達 hint 才公開關注文章。
      label: '第二章', file: 'stories/台灣神宮/台灣神宮2.csv',
      after: { '39': api => api.setName('加藤') },
      onHint: api => api.setProfile('relics'),
      task: { id: 'taiwan-stage2-other-place', name: '加藤口中的其他地方', lat: 25.042754, lng: 121.51503, radius: 50 },
    },
    { // 第三階段：對話期間保留文章；hint 後切換燒毀照片。
      label: '第三章', file: 'stories/台灣神宮/台灣神宮3.csv',
      onHint: api => api.setProfile('burnt'),
      task: { id: 'taiwan-stage3-memory', name: '回憶', lat: 24.93402367031506, lng: 121.37030686705481, radius: 50 },
    },
    { // 第四階段：黑屏／刪字、代打、移除對話，end 後等待十秒。
      label: '第四章', file: 'stories/台灣神宮/台灣神宮4.csv',
      edits: { '13': { blackoutMs: 1000 } },
      enter: { '41': api => api.removeConversation() },
      onEnd: api => api.finish({ rewardDelayMs: 10000 }),
    },
  ],
  // 僅用於舊 taiwanChat 存檔；原索引保持不變，end 新增於第四章末尾。
  migrate(player) {
    player.profile ||= player.tasks?.['taiwan-stage3-memory'] ? 'burnt'
      : player.tasks?.['taiwan-stage2-other-place'] ? 'relics' : 'initial';
    if (player.completed) player.rewardDelayMs ??= 10000;
  },
});
